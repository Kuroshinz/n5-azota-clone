'use client';

import React, { createContext, useContext, useEffect, useRef, useState } from 'react';

export interface UserProfile {
  id: string;
  fullName: string;
  phone: string;
  email: string | null;
  role: string;
  createdAt: string;
}

interface AuthContextType {
  user: UserProfile | null;
  loading: boolean;
  sessionUnavailable: boolean;
  classroomRole: 'teacher'|'student'|null|undefined;
  classroomRoleUnavailable: boolean;
  refreshClassroomRole: () => Promise<void>;
  login: (identifier: string, password: string) => Promise<{ success: boolean; error?: string }>;
  register: (data: { fullName: string; phone: string; email?: string; password: string; classroomRole?:'teacher'|'student' }) => Promise<{ success: boolean; error?: string }>;
  logout: () => Promise<boolean>;
  refreshUser: () => Promise<void>;
  updateProfile: (data: { fullName?: string; email?: string }) => Promise<{ success: boolean; error?: string; user?: UserProfile }>;
  changePassword: (data: { oldPassword: string; newPassword: string }) => Promise<{ success: boolean; error?: string }>;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [user, setUser] = useState<UserProfile | null>(null);
  const [loading, setLoading] = useState(true);
  const [sessionUnavailable,setSessionUnavailable]=useState(false);

  const generation=useRef(0);
  const [classroomProfile,setClassroomProfile]=useState<{actor:string;role:'teacher'|'student'|null|undefined;failed:boolean}|null>(null);
  const roleGeneration=useRef(0);
  const refreshClassroomRole=async()=>{
    const actor=user?.id,request=++roleGeneration.current;
    if(!actor)return;
    try{
      const response=await fetch('/api/classroom?roleOnly=1',{cache:'no-store'});
      const body=await response.json();
      if(!response.ok||body.success!==true||body.actorId!==actor||![null,'teacher','student'].includes(body.role))throw Error();
      if(roleGeneration.current===request)setClassroomProfile({actor,role:body.role,failed:false});
    }catch{
      if(roleGeneration.current===request)setClassroomProfile({actor,role:undefined,failed:true});
    }
  };
  useEffect(()=>{
    if(!user){roleGeneration.current++;setClassroomProfile(null);return;}
    if(classroomProfile?.actor!==user.id||classroomProfile.role===undefined)void refreshClassroomRole();
    const refresh=()=>void refreshClassroomRole();
    window.addEventListener('zenox:classroom-role-changed',refresh);
    window.addEventListener('focus',refresh);
    return ()=>{roleGeneration.current++;window.removeEventListener('zenox:classroom-role-changed',refresh);window.removeEventListener('focus',refresh);};
  },[user?.id]);
  const classroomRole=classroomProfile?.actor===user?.id?classroomProfile?.role:undefined;
  const classroomRoleUnavailable=classroomProfile?.actor===user?.id&&classroomProfile?.failed===true;
  // Do not write or read credentials in browser storage. Remove only the
  // legacy Zenox token key; exam drafts and unrelated preferences stay intact.
  const purgeLegacyCredential=()=>{
    try{localStorage.removeItem('azota_token');}catch{}
  };
  const cookieHeaders={'Content-Type':'application/json','x-zenox-cookie-session':'1'};

  const refreshUser = async () => {
    const requestGeneration=++generation.current;
    if(!user)setLoading(true);
    try {
      const res = await fetch('/api/auth/me',{cache:'no-store',headers:window.location.pathname.startsWith('/exam/')?undefined:{'x-zenox-workspace-profile':'1'}});
      const data = await res.json();
      if(requestGeneration!==generation.current)return;
      if (res.ok && data.success === true && (data.user === null ||
          (typeof data.user?.id === 'string' && data.user.id))) {
        if(data.user&&[null,'teacher','student'].includes(data.classroomRole)){
          roleGeneration.current++;
          setClassroomProfile({actor:data.user.id,role:data.classroomRole,failed:false});
        }
        setUser(data.user);
        setSessionUnavailable(false);
      } else if(res.status===401) {
        // A definite unauthorized response is not a transient outage.
        setUser(null);
        setSessionUnavailable(false);
      } else {
        // Do not mistake a temporarily unavailable identity service for a
        // confirmed guest, or replace an already known actor on network error.
        setSessionUnavailable(true);
      }
    } catch {
      if(requestGeneration===generation.current)setSessionUnavailable(true);
    } finally {
      if(requestGeneration===generation.current)setLoading(false);
    }
  };

  useEffect(() => {
    purgeLegacyCredential();
    refreshUser();
  }, []);

  useEffect(()=>{
    if(!user?.id)return;
    let live=true;
    async function verify(){
      if(document.hidden)return;
      const stamp=generation.current;
      try{
        const res=await fetch('/api/auth/me',{cache:'no-store'});
        const data=await res.json();
        if(live && stamp===generation.current && (res.status===401 || (res.ok&&data.success&&data.user===null))){
          generation.current++;
          setUser(null);
          window.location.replace('/login?redirect='+encodeURIComponent(location.pathname+location.search));
        }
      }catch{/* Preserve work during network failures. */}
    }
    const timer=window.setInterval(verify,60000);
    document.addEventListener('visibilitychange',verify);
    return ()=>{live=false;window.clearInterval(timer);document.removeEventListener('visibilitychange',verify)};
  },[user?.id]);

  const login = async (identifier: string, password: string) => {
    try {
      const res = await fetch('/api/auth/login', {
        method: 'POST',
        headers: cookieHeaders,
        body: JSON.stringify({ identifier, password })
      });
      const data = await res.json();
      if (res.ok && data.success && data.user) {
        generation.current++;purgeLegacyCredential();
        setUser(data.user);setSessionUnavailable(false);setLoading(false);
        return { success: true };
      }
      return { success: false, error: data.error || 'Đăng nhập thất bại' };
    } catch (err: any) {
      return { success: false, error: err.message || 'Lỗi mạng khi đăng nhập' };
    }
  };

  const register = async (input: { fullName: string; phone: string; email?: string; password: string; classroomRole?:'teacher'|'student' }) => {
    try {
      const res = await fetch('/api/auth/register', {
        method: 'POST',
        headers: cookieHeaders,
        body: JSON.stringify(input)
      });
      const data = await res.json();
      if (res.ok && data.success && data.user) {
        generation.current++;purgeLegacyCredential();
        setUser(data.user);setSessionUnavailable(false);setLoading(false);
        return { success: true };
      }
      return { success: false, error: data.error || 'Đăng ký thất bại' };
    } catch (err: any) {
      return { success: false, error: err.message || 'Lỗi mạng khi đăng ký' };
    }
  };

  const logout = async () => {
    try {
      const actor=user?.id;
      const res=await fetch('/api/auth/logout',{method:'POST',cache:'no-store',
        headers:actor?{'x-zenox-expected-user':actor}:undefined});
      const data=await res.json();
      if(res.status===409&&data.code==='ACCOUNT_IDENTITY_CHANGED'){
        window.alert('Phiên đăng nhập đã thay đổi. Hãy tải lại trang trước khi đăng xuất.');
        return false;
      }
      if(!res.ok||!data.success)throw new Error();
      generation.current++;purgeLegacyCredential();setUser(null);setSessionUnavailable(false);setLoading(false);
      window.location.href='/login';
      return true;
    }catch{
      // A server-set HttpOnly cookie cannot be deleted from JavaScript.
      // Never pretend a failed logout has revoked the current session.
      window.alert('Chưa thể đăng xuất. Hãy kiểm tra kết nối và thử lại.');
      return false;
    }
  };

  const updateProfile = async (data: { fullName?: string; email?: string }) => {
    if(!user)return {success:false,error:'Vui lòng đăng nhập lại.'};
    const actor=user.id,requestGeneration=generation.current;
    try {
      const res = await fetch('/api/auth/me', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json','x-zenox-expected-user':actor },
        body: JSON.stringify(data),
      });
      const result = await res.json();
      if(requestGeneration!==generation.current)return {success:false,error:'Phiên đăng nhập đã thay đổi. Hãy tải lại.'};
      if (res.ok && result.success && result.user?.id===actor) {
        setUser(result.user);
        return { success: true, user: result.user };
      }
      return { success: false, error: result.error || 'Cập nhật hồ sơ thất bại' };
    } catch (err: any) {
      return { success: false, error: err.message || 'Lỗi mạng khi cập nhật' };
    }
  };

  const changePassword = async (data: { oldPassword: string; newPassword: string }) => {
    if(!user)return {success:false,error:'Vui lòng đăng nhập lại.'};
    const actor=user.id,requestGeneration=generation.current;
    try {
      const res = await fetch('/api/auth/change-password', {
        method: 'POST',
        headers: {...cookieHeaders,'x-zenox-expected-user':actor},
        body: JSON.stringify(data),
      });
      const result = await res.json();
      if(requestGeneration!==generation.current)return {success:false,error:'Phiên đăng nhập đã thay đổi. Hãy tải lại.'};
      if (res.ok && result.success) {
        purgeLegacyCredential();
        return { success: true };
      }
      return { success: false, error: result.error || 'Đổi mật khẩu thất bại' };
    } catch (err: any) {
      return { success: false, error: err.message || 'Lỗi mạng khi đổi mật khẩu' };
    }
  };

  return (
    <AuthContext.Provider value={{ user, loading, sessionUnavailable, classroomRole,classroomRoleUnavailable,refreshClassroomRole, login, register, logout, refreshUser, updateProfile, changePassword }}>
      {children}
    </AuthContext.Provider>
  );
};

export const useAuth = () => {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return context;
};
