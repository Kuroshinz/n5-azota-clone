import {accountIdentityConflict} from '@/server/accountIdentity';
import {withAdminRead,adminReadFailure,privateReadHeaders} from '@/server/adminReadAuthority';
import {AccountMutationError,createManagedAccount,mutateAccounts,singleAccountRevision,validateAccountChanges,validAccountId} from '@/server/accountMutation';
import { AccountDeletionConflict, deleteUnusedAccounts } from '@/server/accountDeletion';
import {accountEditRevision,parseAccountRevisions,validAccountRevision} from '@/server/accountRevision';
import { authErrorResponse } from '@/server/authErrors';
import { NextRequest, NextResponse } from 'next/server';
import { prisma, isDatabaseConfigured } from '@/server/prisma';
import { passwordIsSupported } from '@/server/recoveryCodes';
import { getAuthUser, getLocalUsers, updateLocalUserRole, isAdminOrOwner, isOwner, isSovereignOwnerPhone, authService, SUPER_ADMIN_CONFIG, resolveEffectiveRole } from '@/server/authService';

async function verifiedActor(req: NextRequest) {
  return getAuthUser(req);
}

function accountMutationFailure(error:unknown){
  if(error instanceof AccountMutationError)return NextResponse.json({success:false,code:error.code,error:error.message},{status:error.status});
  const authFailure=authErrorResponse(error);
  return authFailure||NextResponse.json({success:false,error:'Chưa xác nhận được thay đổi tài khoản.'},{status:503});
}

function accountDeleteFailure(error: unknown) {
  const authFailure=authErrorResponse(error);if(authFailure)return authFailure;
  if (error instanceof AccountDeletionConflict) {
    return NextResponse.json({success:false,code:error.code,error:error.message},{status:error.status});
  }
  return NextResponse.json({success:false,error:'Chưa xác nhận được thao tác xóa tài khoản. Tải lại danh sách để kiểm tra.'},{status:503});
}

function normalizeAdminUser<T extends { phone: string; role: string }>(user: T) {
  const role = resolveEffectiveRole(user.phone, user.role);
  return { ...user, role: role === 'ADMIN' || role === 'OWNER' ? role : 'USER' };
}

/**
 * GET /api/admin/users
 * Returns list of users with search, role filter, and pagination
 */
export async function GET(req: NextRequest) {
  try {
    const auth = await verifiedActor(req);
    const actorConflict=auth&&accountIdentityConflict(req,auth.userId);
    if(actorConflict)return actorConflict;
    if (!auth || !isAdminOrOwner(auth)) {
      return NextResponse.json(
        { success: false, error: 'Bạn không có quyền truy cập' },
        { status: 403,headers:privateReadHeaders }
      );
    }

    const { searchParams } = new URL(req.url);
    const query = (searchParams.get('q') || '').toLowerCase().trim();
    const role = searchParams.get('role');

    if (!isDatabaseConfigured) {
      if(process.env.NODE_ENV==='production')return NextResponse.json({success:false,error:'Không tải được dữ liệu tài khoản.'},{status:503,headers:privateReadHeaders});
      let localUsers = getLocalUsers().map(normalizeAdminUser);
      if (role) {
        localUsers = localUsers.filter(u => u.role === role);
      }
      if (query) {
        localUsers = localUsers.filter(u =>
          (u.fullName && u.fullName.toLowerCase().includes(query)) ||
          (u.phone && u.phone.includes(query)) ||
          (u.email && u.email.toLowerCase().includes(query))
        );
      }
      return NextResponse.json({ success: true, users: localUsers },{headers:privateReadHeaders});
    }

    try {
      const users = await withAdminRead(auth,tx=>tx.user.findMany({
        where: {
          AND: [
            query ? {
              OR: [
                { fullName: { contains: query } },
                { phone: { contains: query } },
                { email: { contains: query } }
              ]
            } : {}
          ]
        },
        orderBy: { createdAt: 'desc' },
        select: {
          id: true,
          fullName: true,
          phone: true,
          email: true,
          role: true,
          createdAt: true,
          updatedAt: true,
          _count: {
            select: {
              exams: true,
              submissions: true,
            }
          }
        }
      }));

      const normalizedUsers = users.map(row=>{const editRevision=accountEditRevision(row);const {updatedAt,...user}=row;return {...normalizeAdminUser(user),editRevision};});
      return NextResponse.json({ success: true, users: role ? normalizedUsers.filter(user => user.role === role) : normalizedUsers },{headers:privateReadHeaders});
    } catch(error) {
      const failure=adminReadFailure(error);if(failure)return failure;
      return NextResponse.json({ success: false, error: 'Không tải được dữ liệu tài khoản.' }, { status: 503,headers:privateReadHeaders });
    }
  } catch (err: any) {
    const authFailure = adminReadFailure(err);
    if (authFailure) return authFailure;
    return NextResponse.json({ success: false, error: 'Không thể xử lý yêu cầu quản trị.' }, { status: 503,headers:privateReadHeaders });
  }
}

/**
 * PATCH /api/admin/users
 * Updates a user's role (e.g. USER <-> ADMIN)
 */
export async function PATCH(req: NextRequest) {
  try {
    const auth = await verifiedActor(req);
    const actorConflict=auth&&accountIdentityConflict(req,auth.userId);
    if(actorConflict)return actorConflict;
    if (!isAdminOrOwner(auth)) {
      return NextResponse.json(
        { success: false, error: 'Bạn không có quyền thực hiện' },
        { status: 403 }
      );
    }

    const body = await req.json();
    const { userId, newRole } = body;

    if (!validAccountId(userId) || !['USER', 'ADMIN'].includes(newRole)) {
      return NextResponse.json(
        { success: false, error: 'Dữ liệu không hợp lệ' },
        { status: 400 }
      );
    }

    if(isDatabaseConfigured){
      try{
        const result=await mutateAccounts(auth!.userId,[userId],{role:newRole},singleAccountRevision(userId,body.editRevision),{roleOnly:true,session:auth!});
        return NextResponse.json({success:true,user:result.user});
      }catch(error){return accountMutationFailure(error);}
    }

    // Sovereign Protection: Non-OWNER admin cannot promote or demote someone to/from ADMIN, and cannot touch OWNERs
    const targetUser = await authService.getUserById(userId);
    if (userId === SUPER_ADMIN_CONFIG.id || (targetUser && isOwner(targetUser))) {
      return NextResponse.json(
        { success: false, error: 'Không thể thay đổi quyền hạn của Chủ sở hữu (OWNER)' },
        { status: 403 }
      );
    }

    if ((newRole === 'ADMIN' || newRole === 'OWNER') && !isOwner(auth)) {
      return NextResponse.json(
        { success: false, error: 'Chỉ duy nhất Chủ sở hữu (OWNER) mới có quyền phân quyền Quản trị viên' },
        { status: 403 }
      );
    }

    if (targetUser && (targetUser.role === 'ADMIN' || targetUser.role === 'OWNER') && !isOwner(auth)) {
      return NextResponse.json(
        { success: false, error: 'Chỉ duy nhất Chủ sở hữu (OWNER) mới có quyền thay đổi vai trò của Quản trị viên' },
        { status: 403 }
      );
    }

    if (userId === auth?.userId && newRole !== 'ADMIN' && newRole !== 'OWNER') {
      return NextResponse.json(
        { success: false, error: 'Không thể tự hạ quyền của chính bạn' },
        { status: 400 }
      );
    }

    const updated = updateLocalUserRole(userId, newRole);
    return updated ? NextResponse.json({ success: true, user: updated })
      : NextResponse.json({ success: false, error: 'Không tìm thấy tài khoản' }, { status: 404 });
  } catch (err: any) {
    const authFailure = authErrorResponse(err);
    if (authFailure) return authFailure;
    return NextResponse.json({ success: false, error: 'Không thể xử lý yêu cầu quản trị.' }, { status: 500 });
  }
}

/**
 * DELETE /api/admin/users
 * Deletes a user account
 */
export async function DELETE(req: NextRequest) {
  try {
    const auth = await verifiedActor(req);
    const actorConflict=auth&&accountIdentityConflict(req,auth.userId);
    if(actorConflict)return actorConflict;
    if (!isAdminOrOwner(auth)) {
      return NextResponse.json(
        { success: false, error: 'Bạn không có quyền thực hiện' },
        { status: 403 }
      );
    }

    const { searchParams } = new URL(req.url);
    const userId = searchParams.get('userId');

    if (!userId) {
      return NextResponse.json(
        { success: false, error: 'Thiếu userId' },
        { status: 400 }
      );
    }

    if (!isDatabaseConfigured) {
      return NextResponse.json({ success: false, error: 'Cần kết nối PostgreSQL để kiểm tra liên kết dữ liệu trước khi xóa.' }, { status: 503 });
    }

    const revision=req.headers.get('x-account-edit-revision');
    if(revision!==null&&!validAccountRevision(revision))return NextResponse.json({success:false,error:'Phiên bản tài khoản không hợp lệ.'},{status:400});
    try {
      const count = await deleteUnusedAccounts(auth!.userId, [userId],revision===null?undefined:[{id:userId,revision}],auth!);
      return NextResponse.json({ success: true, count, message: 'Đã xóa người dùng thành công' });
    } catch (error) {
      return accountDeleteFailure(error);
    }
  } catch (err: any) {
    const authFailure = authErrorResponse(err);
    if (authFailure) return authFailure;
    return NextResponse.json({ success: false, error: 'Không thể xử lý yêu cầu quản trị.' }, { status: 500 });
  }
}

/**
 * POST /api/admin/users
 * Admin creates a new user directly
 */
export async function POST(req: NextRequest) {
  try {
    const auth = await verifiedActor(req);
    const actorConflict=auth&&accountIdentityConflict(req,auth.userId);
    if(actorConflict)return actorConflict;
    if (!isAdminOrOwner(auth)) {
      return NextResponse.json({ success: false, error: 'Bạn không có quyền thực hiện' }, { status: 403 });
    }

    const body = await req.json();
    // Emergency Password Override by OWNER
    if (body.action === 'owner_reset_password') {
      if (!isOwner(auth)) {
        return NextResponse.json({
          success: false,
          error: 'Chỉ duy nhất Chủ sở hữu (OWNER) mới có quyền đặt lại mật khẩu khẩn cấp'
        }, { status: 403 });
      }
      const { targetUserId, newPassword } = body;
      if (!validAccountId(targetUserId) || !passwordIsSupported(newPassword)) {
        return NextResponse.json({
          success: false,
          error: 'Mật khẩu mới phải có tối thiểu 8 ký tự và tối đa 72 byte'
        }, { status: 400 });
      }
      if(isDatabaseConfigured){
        try{await mutateAccounts(auth!.userId,[targetUserId],{newPassword},singleAccountRevision(targetUserId,body.editRevision),{ownerOnly:true,session:auth!});}
        catch(error){return accountMutationFailure(error);}
      }else{
        const target=await authService.getUserById(targetUserId);
        if(!target||isOwner(target))return NextResponse.json({success:false,error:'Không thể thay đổi tài khoản này.'},{status:403});
        await authService.adminResetPassword(targetUserId,newPassword);
      }
      return NextResponse.json({
        success: true,
        message: 'Đã đặt lại mật khẩu khẩn cấp thành công'
      });
    }

    if (body.action === 'bulk_delete') {
      const { userIds } = body;
      if (!Array.isArray(userIds) || userIds.length === 0 || userIds.length > 500 ||
          userIds.some(id => typeof id !== 'string' || !id.trim() || id.length > 128)) {
        return NextResponse.json({ success: false, error: 'Danh sách tài khoản không hợp lệ (tối đa 500 tài khoản).' }, { status: 400 });
      }
      if (!isDatabaseConfigured) {
        return NextResponse.json({ success: false, error: 'Cần kết nối PostgreSQL để kiểm tra liên kết dữ liệu trước khi xóa.' }, { status: 503 });
      }
      const revisions=body.editRevisions===undefined?undefined:parseAccountRevisions(body.editRevisions,userIds);
      if(revisions===null)return NextResponse.json({success:false,error:'Phiên bản danh sách tài khoản không hợp lệ.'},{status:400});
      try {
        const count = await deleteUnusedAccounts(auth!.userId, userIds,revisions,auth!);
        return NextResponse.json({ success: true, count, message: `Đã xóa thành công ${count} người dùng` });
      } catch (error) {
        return accountDeleteFailure(error);
      }
    }

    if (body.action === 'bulk_role') {
      const { userIds, newRole } = body;
      if(!Array.isArray(userIds)||!userIds.length||userIds.length>500||!userIds.every(validAccountId)||!['USER','ADMIN'].includes(newRole))return NextResponse.json({success:false,error:'Danh sách tài khoản không hợp lệ (tối đa 500).'}, {status:400});
      if(!isOwner(auth))return NextResponse.json({success:false,error:'Chỉ Chủ sở hữu (OWNER) được đổi quyền hàng loạt'},{status:403});
      if(isDatabaseConfigured){
        const revisions=body.editRevisions===undefined?undefined:parseAccountRevisions(body.editRevisions,userIds);
        if(revisions===null)return NextResponse.json({success:false,error:'Phiên bản danh sách không hợp lệ.'},{status:400});
        try{
          const result=await mutateAccounts(auth!.userId,userIds,{role:newRole},revisions,{ownerOnly:true,bulk:true,session:auth!});
          return NextResponse.json({success:true,count:result.count,message:`Đã cập nhật vai trò cho ${result.count} người dùng`});
        }catch(error){return accountMutationFailure(error);}
      }

      let count = 0;
      for (const uid of new Set(userIds)) {
        if (typeof uid !== 'string' || uid === auth?.userId) continue;
        const target = await authService.getUserById(uid);
        if (target && !isOwner(target)) {
          try {
            updateLocalUserRole(uid, newRole);
            count++;
          } catch {}
        }
      }
      return NextResponse.json({ success: true, message: `Đã cập nhật vai trò cho ${count} người dùng` });
    }

    const { fullName, phone, email, password, role } = body;
    if (role !== undefined && !['USER', 'ADMIN'].includes(role)) {
      return NextResponse.json({ success: false, error: 'Vai trò không hợp lệ' }, { status: 400 });
    }
    if (role === 'ADMIN' && !isOwner(auth)) {
      return NextResponse.json({ success: false, error: 'Chỉ Chủ sở hữu (OWNER) được cấp quyền quản trị' }, { status: 403 });
    }
    if (!passwordIsSupported(password)) {
      return NextResponse.json({ success: false, error: 'Mật khẩu ban đầu cần tối thiểu 8 ký tự và tối đa 72 byte' }, { status: 400 });
    }

    if (!fullName || typeof fullName !== 'string' || fullName.trim().length < 2) {
      return NextResponse.json({ success: false, error: 'Họ và tên tối thiểu 2 ký tự' }, { status: 400 });
    }
    if (!phone || typeof phone !== 'string' || phone.trim().length < 9) {
      return NextResponse.json({ success: false, error: 'Số điện thoại không hợp lệ' }, { status: 400 });
    }
    if (isSovereignOwnerPhone(phone)) {
      return NextResponse.json({ success: false, error: 'Không thể tạo tài khoản với thông tin này' }, { status: 400 });
    }

    if(isDatabaseConfigured){
      try{
        const newUser=await createManagedAccount(auth!.userId,{fullName,phone,email,password,role:role||'USER'},auth!);
        return NextResponse.json({success:true,user:newUser});
      }catch(error){return accountMutationFailure(error);}
    }
    const newUser = await authService.adminCreateUser({
      fullName,
      phone,
      email,
      password,
      role: role || 'USER',
    });

    return NextResponse.json({ success: true, user: newUser });
  } catch (err: any) {
    const authFailure = authErrorResponse(err);
    if (authFailure) return authFailure;
    return NextResponse.json({ success: false, error: 'Tạo người dùng thất bại' }, { status: 400 });
  }
}

/**
 * PUT /api/admin/users
 * Admin updates a user or resets their password
 */
export async function PUT(req: NextRequest) {
  try {
    const auth = await verifiedActor(req);
    const actorConflict=auth&&accountIdentityConflict(req,auth.userId);
    if(actorConflict)return actorConflict;
    if (!isAdminOrOwner(auth)) {
      return NextResponse.json({ success: false, error: 'Bạn không có quyền thực hiện' }, { status: 403 });
    }

    const body = await req.json();
    const { userId, newPassword, fullName, email, phone, role } = body;

    if (!validAccountId(userId)) {
      return NextResponse.json({ success: false, error: 'Thiếu userId' }, { status: 400 });
    }

    let changes;
    try{
      changes=validateAccountChanges(body);
      if(isDatabaseConfigured){
        const result=await mutateAccounts(auth!.userId,[userId],changes,singleAccountRevision(userId,body.editRevision),{session:auth!});
        return NextResponse.json({success:true,message:'Cập nhật tài khoản thành công',user:result.user});
      }
    }catch(error){return accountMutationFailure(error);}

    if (userId === SUPER_ADMIN_CONFIG.id) {
      return NextResponse.json(
        { success: false, error: 'Không thể xóa tài khoản của Chủ sở hữu (OWNER)' },
        { status: 403 }
      );
    }


    // 1. Reset password if provided
    const target = await authService.getUserById(userId);
    if (!target) return NextResponse.json({ success: false, error: 'Không tìm thấy tài khoản' }, { status: 404 });
    if (isOwner(target) || (isAdminOrOwner(target) && !isOwner(auth)) ||
        (typeof phone === 'string' && isSovereignOwnerPhone(phone)) ||
        (role !== undefined && (!isOwner(auth) || !['USER', 'ADMIN'].includes(role)))) {
      return NextResponse.json({ success: false, error: 'Bạn không có quyền thay đổi tài khoản này' }, { status: 403 });
    }
    if (newPassword) {
      if (!passwordIsSupported(newPassword)) {
        return NextResponse.json({ success: false, error: 'Mật khẩu mới tối thiểu 8 ký tự và tối đa 72 byte' }, { status: 400 });
      }
      await authService.adminResetPassword(userId, newPassword);
    }

    // 2. Update user info if provided
    let updatedUser = null;
    if (fullName || email !== undefined || phone || role) {
      updatedUser = await authService.adminUpdateUser(userId, { fullName:changes.fullName, email:changes.email??(changes.email===null?'':undefined), phone:changes.phone, role:changes.role });
    }

    return NextResponse.json({
      success: true,
      message: 'Cập nhật tài khoản thành công',
      user: updatedUser,
    });
  } catch (err: any) {
    const authFailure = authErrorResponse(err);
    if (authFailure) return authFailure;
    return NextResponse.json({ success: false, error: 'Cập nhật thất bại' }, { status: 400 });
  }
}
