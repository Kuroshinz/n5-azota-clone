'use client';
import {GuideNotice} from '@/components/GuideNotice';
import {BanHistory,BanButton} from '@/components/AdminBans';
import {AdminExamIp} from '@/components/AdminExamIp';
import {activityView} from '@/utils/activityView';
import {SessionRetryNotice} from '@/components/SessionRetryNotice';
import {adminExamCsv,adminUserCsv,adminSubmissionCsv} from '@/utils/adminCsv';
import { examCode, examSharePath, examEntryPath, normalizeExamCode } from '@/utils/examCode';
import { submissionCode } from '@/utils/submissionCode';

import React, { useState, useEffect, useMemo } from 'react';
import { searchOmnibar } from '@/utils/adminSearch';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Navbar } from '@/components/Navbar';
import { OwnerRecoveryDialog } from '@/components/OwnerRecoveryDialog';
import { useAuth } from '@/context/AuthContext';
import {
  Printer,
  Users,
  FileText,
  CheckSquare,
  ShieldAlert,
  Search,
  Trash2,
  Lock,
  Globe,
  UserCheck,
  UserPlus,
  KeyRound,
  Edit3,
  AlertCircle,
  RefreshCw,
  ExternalLink,
  Calendar,
  Clock,
  Shield,
  Award,
  ChevronRight,
  TrendingUp,
  Download,
  Eye,
  Server,
  Activity,
  CheckCircle2,
  X,
  ListOrdered,
  AlertTriangle,
  HardDrive,
  BarChart3,
  Copy,
  Sliders,
  Sparkles,
  Crown
} from 'lucide-react';

type TabType = 'overview' | 'users' | 'exams' | 'submissions' | 'system';

export default function AdminDashboardPage() {
  const {user,loading,sessionUnavailable,refreshUser}=useAuth();
  if(!loading&&sessionUnavailable&&!user)return <SessionRetryNotice onRetry={()=>void refreshUser()}/>;
  return <AdminForAccount key={user?.id??'guest'} />;
}

function AdminForAccount() {
  const router = useRouter();
  const { user, loading: authLoading } = useAuth();

  const [activeTab, setActiveTab] = useState<TabType>('overview');
  const [loading, setLoading] = useState(false);
  const [statsError, setStatsError] = useState<string | null>(null);
  const [statsReady, setStatsReady] = useState(false);

  // Overview Stats State
  const [stats, setStats] = useState({
    totalUsers: 0,
    totalExams: 0,
    totalSubmissions: 0,
    violationCount: 0,
  });
  const [recentData, setRecentData] = useState<{
    users: any[];
    exams: any[];
    submissions: any[];
  }>({ users: [], exams: [], submissions: [] });

  // Users Management State
  const [loadedUsers, setUsersList] = useState<any[]>([]);
  const [userActivity,setUserActivity]=useState('');
  const [userOrder,setUserOrder]=useState('newest');
  const usersList = useMemo(()=>activityView(loadedUsers,userActivity,userOrder),[loadedUsers,userActivity,userOrder]);
  const [userSearch, setUserSearch] = useState('');
  const [userRoleFilter, setUserRoleFilter] = useState('');

  // Exams Management State
  const [loadedExams, setExamsList] = useState<any[]>([]);
  const [examActivity,setExamActivity]=useState('');
  const [examOrder,setExamOrder]=useState('newest');
  const examsList = useMemo(()=>activityView(loadedExams,examActivity,examOrder),[loadedExams,examActivity,examOrder]);
  const [examSearch, setExamSearch] = useState('');
  const [examVisibilityFilter, setExamVisibilityFilter] = useState('');

  // Submissions Management State
  const [submissionsList, setSubmissionsList] = useState<any[]>([]);
  const [submissionSearch, setSubmissionSearch] = useState('');
  const [violationsOnly, setViolationsOnly] = useState(false);

  // System & Health State
  const [systemInfo, setSystemInfo] = useState<any>(null);
  const [systemState,setSystemState]=useState<'loading'|'ready'|'failed'>('loading');
  const systemRequest=React.useRef(0);

  // Modals state
  const [addUserModalOpen, setAddUserModalOpen] = useState(false);
  const [createUserBusy,setCreateUserBusy]=useState(false);
  const createUserRequest=React.useRef(false);
  const [createUserError,setCreateUserError]=useState('');
  const [newUserData, setNewUserData] = useState({ fullName: '', phone: '', email: '', password: '', role: 'USER' });

  const [resetPassModalOpen, setResetPassModalOpen] = useState(false);
  const [targetUserForPass, setTargetUserForPass] = useState<any>(null);
  const [recoveryTarget, setRecoveryTarget] = useState<{ id: string; fullName: string; phone: string } | null>(null);
  const [newPasswordInput, setNewPasswordInput] = useState('');

  const [editUserModalOpen, setEditUserModalOpen] = useState(false);
  const [targetUserForEdit, setTargetUserForEdit] = useState<any>(null);
  const [userEditError,setUserEditError]=useState('');
  const [userResetError,setUserResetError]=useState('');
  const [userMutationBusy,setUserMutationBusy]=useState(false);
  const validUserRevision=(value:unknown):value is string=>typeof value==='string'&&/^[a-f0-9]{64}$/.test(value);

  const [examDetailModalOpen, setExamDetailModalOpen] = useState(false);
  const [selectedExamDetail, setSelectedExamDetail] = useState<any>(null);
  const [loadingExamDetail, setLoadingExamDetail] = useState(false);

  const [subDetailModalOpen, setSubDetailModalOpen] = useState(false);

  // Quick Edit Exam State
  const [quickEditModalOpen, setQuickEditModalOpen] = useState(false);
  const [targetExamForEdit, setTargetExamForEdit] = useState<any>(null);
  const [quickEditError,setQuickEditError]=useState('');
  const [quickTitle, setQuickTitle] = useState('');
  const [quickDuration, setQuickDuration] = useState(45);
  const [quickIsPublic, setQuickIsPublic] = useState(true);
  const [quickAuthorId, setQuickAuthorId] = useState('');
  const [removePin,setRemovePin] = useState(false);
  const [hasPin,setHasPin] = useState(false);
  const [quickPassword, setQuickPassword] = useState('');
  const [quickMaxViolations, setQuickMaxViolations] = useState(3);
  const [isSavingQuickEdit, setIsSavingQuickEdit] = useState(false);

  // Exam Analytics State
  const [analyticsModalOpen, setAnalyticsModalOpen] = useState(false);
  // Global Omnibar Search (Ctrl + K) State
  const [omnibarOpen, setOmnibarOpen] = useState(false);
  const [omnibarQuery, setOmnibarQuery] = useState('');

  const omnibarResults = useMemo(() => {
    return searchOmnibar(omnibarQuery, loadedUsers, loadedExams, submissionsList);
  }, [omnibarQuery, loadedUsers, loadedExams, submissionsList]);

  // Global Keydown Listener for Ctrl + K / Cmd + K and Escape
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setOmnibarOpen(prev => !prev);
      } else if (e.key === 'Escape') {
        setOmnibarOpen(false);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, []);

  // Bulk selection states
  const [selectedUserIds, setSelectedUserIds] = useState<Set<string>>(new Set());
  const [selectedExamIds, setSelectedExamIds] = useState<Set<string>>(new Set());

  const [targetExamForAnalytics, setTargetExamForAnalytics] = useState<any>(null);
  const [analyticsData, setAnalyticsData] = useState<any>(null);
  const [loadingAnalytics, setLoadingAnalytics] = useState(false);
  const [selectedSubDetail, setSelectedSubDetail] = useState<any>(null);
  const [loadingSubDetail, setLoadingSubDetail] = useState(false);

  // Toast feedback
  const [feedback, setFeedback] = useState<{ text: string; type: 'success' | 'error' } | null>(null);

  const showToast = (text: string, type: 'success' | 'error' = 'success') => {
    setFeedback({ text, type });
    setTimeout(() => setFeedback(null), 3500);
  };

  const actorBlocked=React.useRef(false);
  const actorLive=React.useRef(true);
  useEffect(()=>{actorLive.current=true;return()=>{actorLive.current=false;};},[]);
  const [identityBlocked,setIdentityBlocked]=useState(false);
  const actorMessage='Phiên đăng nhập đã thay đổi. Hãy tải lại trang quản trị với đúng tài khoản.';
  const blockActor=()=>{actorBlocked.current=true;if(actorLive.current)setIdentityBlocked(true);};
  const blockedResponse=()=>new Response(JSON.stringify({success:false,code:'ACCOUNT_IDENTITY_CHANGED',error:actorMessage}),{status:409,headers:{'Content-Type':'application/json'}});
  async function adminFetch(url:string,init:RequestInit={}){
    if(actorBlocked.current||!actorLive.current||!user)return blockedResponse();
    const headers=new Headers(init.headers);
    headers.set('x-zenox-expected-user',user.id);
    const response=await fetch(url,{...init,cache:'no-store',headers});
    if(response.status===409){
      const data=await response.clone().json().catch(()=>null);
      if(data?.code==='ACCOUNT_IDENTITY_CHANGED')blockActor();
    }
    // Another request may have confirmed a switched session while this one
    // was in flight. Do not render data or start downloads after that point.
    return actorBlocked.current||!actorLive.current?blockedResponse():response;
  }
  async function confirmExportActor(ownerOnly=false){
    if(actorBlocked.current||!actorLive.current||!user)return false;
    try{
      const res=await fetch('/api/auth/me',{cache:'no-store'});
      const data=await res.json();
      if(!res.ok||!data.success){showToast('Chưa xác minh được quyền xuất dữ liệu.','error');return false;}
      if(data.user?.id!==user.id||!['ADMIN','OWNER'].includes(data.user?.role)||ownerOnly&&data.user?.role!=='OWNER'){
        blockActor();return false;
      }
      return !actorBlocked.current&&actorLive.current;
    }catch{showToast('Chưa xác minh được quyền xuất dữ liệu.','error');return false;}
  }

  // Redirect non-admin users
  useEffect(() => {
    if (!authLoading && (!user || (user.role !== 'ADMIN' && user.role !== 'OWNER'))) {
      router.push('/');
    }
  }, [user, authLoading, router]);

  const statsRequest = React.useRef(0);
  const examRequest = React.useRef(0);
  const submissionRequest = React.useRef(0);
  const [examState, setExamState] = useState<'loading'|'failed'|'ready'>('loading');
  const [submissionState, setSubmissionState] = useState<'loading'|'failed'|'ready'>('loading');

  // Load Overview Data
  const loadStats = async () => {
    const request = ++statsRequest.current;
    setLoading(true);
    try {
      const res = await adminFetch('/api/admin/stats', {cache:'no-store'});
      const data = await res.json();
      if (request !== statsRequest.current) return;
      if (res.ok && data.success && data.stats && data.recent) {
        setStats(data.stats);
        setRecentData(data.recent);
        setStatsError(null);
        setStatsReady(true);
      } else {
        setStatsError(data.error || 'Không tải được thống kê.');
        setStatsReady(false);
      }
    } catch {
      if (request !== statsRequest.current) return;
      setStatsError('Không kết nối được máy chủ để tải thống kê.');
      setStatsReady(false);
    } finally {
      if (request === statsRequest.current) setLoading(false);
    }
  };

  // Load Users Data
  const userRequest = React.useRef(0);
  const [usersFailed, setUsersFailed] = useState(false);
  const loadUsers = async (role = userRoleFilter) => {
    const request = ++userRequest.current;
    setSelectedUserIds(new Set());
    setUsersList([]);
    setUsersFailed(false);
    setLoading(true);
    try {
      const params = new URLSearchParams();
      if (userSearch) params.set('q', userSearch);
      if (role) params.set('role', role);

      const res = await adminFetch(`/api/admin/users?${params.toString()}`,{cache:'no-store'});
      const data = await res.json();
      if (request !== userRequest.current) return;
      if (!res.ok || !data.success || !Array.isArray(data.users)) throw new Error();
      setUsersList(data.users);
    } catch {
      if (request !== userRequest.current) return;
      setUsersList([]);
      setUsersFailed(true);
      showToast('Không tải được danh sách tài khoản', 'error');
    } finally {
      if (request === userRequest.current) setLoading(false);
    }
  };

  const loadExams = async (filter = examVisibilityFilter) => {
    const request = ++examRequest.current;
    setExamState('loading');
    setExamsList([]);
    setSelectedExamIds(new Set());
    try {
      const params = new URLSearchParams();
      if (examSearch.trim()) params.set('q', examSearch.trim());
      if (filter) params.set('visibility', filter);
      const res = await adminFetch('/api/admin/exams?' + params, {cache:'no-store'});
      const data = await res.json();
      if (request !== examRequest.current) return;
      if (!res.ok || !data.success || !Array.isArray(data.exams)) throw new Error();
      setExamsList(data.exams);
      setExamState('ready');
    } catch {
      if (request === examRequest.current) setExamState('failed');
    }
  };

  const loadSubmissions = async (filter = violationsOnly) => {
    const request = ++submissionRequest.current;
    setSubmissionState('loading');
    setSubmissionsList([]);
    try {
      const params = new URLSearchParams();
      if (submissionSearch.trim()) params.set('q', submissionSearch.trim());
      if (filter) params.set('violations', 'true');
      const res = await adminFetch('/api/admin/submissions?' + params, {cache:'no-store'});
      const data = await res.json();
      if (request !== submissionRequest.current) return;
      if (!res.ok || !data.success || !Array.isArray(data.submissions)) throw new Error();
      setSubmissionsList(data.submissions);
      setSubmissionState('ready');
    } catch {
      if (request === submissionRequest.current) setSubmissionState('failed');
    }
  };

  // Load a current snapshot; never display stale health after a failed refresh.
  const loadSystemInfo = async () => {
    const request=++systemRequest.current;
    setSystemState('loading');
    setSystemInfo(null);
    try {
      const res = await adminFetch('/api/admin/system',{cache:'no-store'});
      const data = await res.json();
      if(!res.ok||!data.success||!['confirmed','local-demo'].includes(data.system?.databaseStatus))throw new Error();
      if(request!==systemRequest.current)return;
      setSystemInfo(data);
      setSystemState('ready');
    } catch {
      if(request===systemRequest.current)setSystemState('failed');
    }
  };

  // Switch tabs
  useEffect(() => {
    if (!user || (user.role !== 'ADMIN' && user.role !== 'OWNER')) return;
    if (activeTab === 'overview') loadStats();
    else if (activeTab === 'users') loadUsers();
    else if (activeTab === 'exams') loadExams();
    else if (activeTab === 'submissions') loadSubmissions();
    else if (activeTab === 'system') loadSystemInfo();
  }, [activeTab, user]);

  // Create User Handler
  const closeCreateUser=()=>{
    if(createUserRequest.current)return;
    setAddUserModalOpen(false);setCreateUserError('');
    setNewUserData(data=>({...data,password:''}));
  };
  const handleCreateUser = async (e: React.FormEvent) => {
    e.preventDefault();
    if(createUserRequest.current)return;
    createUserRequest.current=true;setCreateUserBusy(true);setCreateUserError('');
    try {
      const res = await adminFetch('/api/admin/users', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(newUserData),
      });
      const data = await res.json();
      if (data.success) {
        showToast(`Đã tạo thành công tài khoản "${data.user.fullName}"`);
        setAddUserModalOpen(false);
        setNewUserData({ fullName: '', phone: '', email: '', password: '', role: 'USER' });
        loadUsers();
      } else {
        setCreateUserError(data.error || 'Tạo người dùng thất bại');
        if(res.status===403||res.status===503){setNewUserData(data=>({...data,password:''}));void loadUsers();}
      }
    } catch {
      setCreateUserError('Chưa xác nhận được việc tạo tài khoản. Tải lại danh sách trước khi thử lại.');
      setNewUserData(data=>({...data,password:''}));void loadUsers();
    } finally {createUserRequest.current=false;setCreateUserBusy(false);}
  };

  // Reset Password Handler
  const handleResetPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!targetUserForPass || !newPasswordInput || userMutationBusy) return;
    if(!validUserRevision(targetUserForPass.editRevision)){setUserResetError('Chưa xác nhận phiên bản tài khoản. Hãy tải lại danh sách.');return;}
    setUserResetError('');setUserMutationBusy(true);
    try {
      const res = await adminFetch('/api/admin/users', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ userId: targetUserForPass.id, newPassword: newPasswordInput,editRevision:targetUserForPass.editRevision }),
      });
      const data = await res.json();
      if (data.success) {
        showToast(`Đã đặt lại mật khẩu cho "${targetUserForPass.fullName}"`);
        setResetPassModalOpen(false);
        setNewPasswordInput('');
        setTargetUserForPass(null);
        loadUsers();
      } else {
        setUserResetError(data.error||'Đặt lại mật khẩu thất bại.');
        if(data.code==='USER_EDIT_CONFLICT'){setNewPasswordInput('');loadUsers();}
      }
    } catch {
      setUserResetError('Chưa xác nhận được kết quả đặt lại. Tải lại danh sách trước khi thử lại.');
    } finally {
      setUserMutationBusy(false);
    }
  };

  // Edit User Handler
  const handleEditUser = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!targetUserForEdit||userMutationBusy) return;
    if(!validUserRevision(targetUserForEdit.editRevision)){setUserEditError('Chưa xác nhận phiên bản tài khoản. Hãy tải lại danh sách.');return;}
    setUserEditError('');setUserMutationBusy(true);
    try {
      const res = await adminFetch('/api/admin/users', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          userId: targetUserForEdit.id,
          editRevision:targetUserForEdit.editRevision,
          fullName: targetUserForEdit.fullName,
          phone: targetUserForEdit.phone,
          email: targetUserForEdit.email,
          role: user?.role === 'OWNER' ? targetUserForEdit.role : undefined,
        }),
      });
      const data = await res.json();
      if (data.success) {
        showToast('Cập nhật thông tin người dùng thành công');
        setEditUserModalOpen(false);
        setTargetUserForEdit(null);
        loadUsers();
      } else {
        setUserEditError((data.error||'Cập nhật thất bại.')+(data.code==='USER_EDIT_CONFLICT'?' Thay đổi chưa lưu vẫn ở đây; đóng và mở lại tài khoản để đối chiếu.':''));
        if(data.code==='USER_EDIT_CONFLICT')loadUsers();
      }
    } catch {
      setUserEditError('Chưa xác nhận được kết quả lưu. Tải lại danh sách trước khi thử lại.');
    } finally {
      setUserMutationBusy(false);
    }
  };

  // User Actions: Update Role
  const handleUpdateRole = async (userId: string, newRole: string, revision:unknown,name:string) => {
    if(!validUserRevision(revision)){showToast('Chưa xác nhận phiên bản tài khoản. Hãy tải lại danh sách.','error');return;}
    if(!window.confirm(`Đổi vai trò của ${name} thành ${newRole}?`))return;
    try {
      const res = await adminFetch('/api/admin/users', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ userId, newRole,editRevision:revision }),
      });
      const data = await res.json();
      if (data.success) {
        showToast(`Đã chuyển vai trò sang ${newRole}`);
        loadUsers();
      } else {
        showToast(data.error || 'Cập nhật thất bại', 'error');
        if(data.code==='USER_EDIT_CONFLICT')loadUsers();
      }
    } catch {
      showToast('Lỗi máy chủ', 'error');
    }
  };

  // User Actions: Delete User
  const handleDeleteUser = async (userId: string, name: string, revision:unknown) => {
    if(typeof revision!=='string'||!/^[a-f0-9]{64}$/.test(revision)){showToast('Chưa xác nhận phiên bản tài khoản. Hãy tải lại danh sách.','error');return;}
    if (!window.confirm(`Bạn có chắc chắn muốn xóa tài khoản "${name}"? Chỉ xóa nếu tài khoản chưa có đề hoặc bài nộp. Thao tác không thể hoàn tác!`)) return;
    try {
      const res = await adminFetch(`/api/admin/users?userId=${encodeURIComponent(userId)}`, { method: 'DELETE',headers:{'x-account-edit-revision':revision} });
      const data = await res.json();
      if (data.success) {
        showToast('Đã xóa người dùng thành công');
        loadUsers();
      } else {
        showToast(data.error || 'Xóa thất bại', 'error');
        if(data.code==='USER_EDIT_CONFLICT')loadUsers();
      }
    } catch {
      showToast('Lỗi máy chủ', 'error');
    }
  };

  // Exam Actions: View Detail
  const handleOpenExamDetail = async (examId: string) => {
    setLoadingExamDetail(true);
    setExamDetailModalOpen(true);
    try {
      const res = await adminFetch(`/api/admin/exams?id=${examId}`);
      const data = await res.json();
      if (data.success && data.exam) {
        setSelectedExamDetail(data.exam);
      } else {
        showToast('Không thể tải chi tiết đề thi', 'error');
        setExamDetailModalOpen(false);
      }
    } catch {
      showToast('Lỗi kết nối khi tải đề thi', 'error');
      setExamDetailModalOpen(false);
    } finally {
      setLoadingExamDetail(false);
    }
  };

  // Exam Actions: Toggle Public/Private
  const handleToggleVisibility = async (examId: string, currentPublic: boolean) => {
    const exam=loadedExams.find(e=>e.id===examId);
    const editRevision=exam?.editRevision;
    if(typeof editRevision!=='string'||!/^[a-f0-9]{64}$/.test(editRevision)){showToast('Chưa xác nhận phiên bản đề. Hãy tải lại danh sách.','error');return;}
    if(!currentPublic&&!window.confirm(`Công khai đề thi \"${exam.title}\" để học sinh có thể truy cập theo cấu hình hiện tại?`))return;
    try {
      const res = await adminFetch('/api/admin/exams', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ examId, isPublic: !currentPublic, editRevision }),
      });
      const data = await res.json();
      if (data.success) {
        showToast(`Đã đổi trạng thái sang ${!currentPublic ? 'Công khai' : 'Riêng tư'}`);
        loadExams();
      } else {
        showToast(data.error || 'Cập nhật thất bại', 'error');
        if(data.code==='EXAM_EDIT_CONFLICT')loadExams();
      }
    } catch {
      showToast('Lỗi máy chủ', 'error');
    }
  };

  // Exam Actions: Delete Exam
  const handleDeleteExam = async (examId: string, title: string) => {
    const revision=loadedExams.find(e=>e.id===examId)?.editRevision;
    if(typeof revision!=='string'||!/^[a-f0-9]{64}$/.test(revision)){showToast('Chưa xác nhận được phiên bản đề. Hãy tải lại danh sách trước khi xóa.', 'error');return;}
    if (!window.confirm(`Bạn có chắc muốn xóa đề thi "${title}"? Chỉ đề chưa có bài nộp mới được xóa.`)) return;
    try {
      const res = await adminFetch(`/api/admin/exams?examId=${encodeURIComponent(examId)}`, { method: 'DELETE', headers:{'x-exam-edit-revision':revision} });
      const data = await res.json();
      if (data.success) {
        showToast('Đã xóa đề thi thành công');
        loadExams();
      } else {
        showToast(data.error || 'Xóa đề thi thất bại', 'error');
        if(data.code==='EXAM_EDIT_CONFLICT')loadExams();
      }
    } catch {
      showToast('Lỗi máy chủ', 'error');
    }
  };

  // Submission Actions: View Detail
  const handleOpenSubDetail = async (subId: string) => {
    setLoadingSubDetail(true);
    setSubDetailModalOpen(true);
    try {
      const res = await adminFetch(`/api/admin/submissions?id=${subId}`);
      const data = await res.json();
      if (data.success && data.submission) {
        setSelectedSubDetail(data);
      } else {
        showToast('Không thể tải chi tiết bài làm', 'error');
        setSubDetailModalOpen(false);
      }
    } catch {
      showToast('Lỗi kết nối khi tải bài làm', 'error');
      setSubDetailModalOpen(false);
    } finally {
      setLoadingSubDetail(false);
    }
  };

  // Submission Actions: Delete Submission
  const handleDeleteSubmission = async (s: {id:string;studentName:string;examTitle:string;score:number;totalScore:number;editRevision?:string}) => {
    if (!s.editRevision) {
      showToast('Hãy tải lại danh sách để xác nhận phiên bản bài nộp.', 'error');
      void loadSubmissions();
      return;
    }
    if (!window.confirm(`Xóa vĩnh viễn bài nộp ${submissionCode(s.id)} của "${s.studentName}"?\nĐề: ${s.examTitle} — Điểm: ${s.score}/${s.totalScore}. Hành động này sẽ xóa kết quả đã lưu.`)) return;
    try {
      const res = await adminFetch(`/api/admin/submissions?id=${encodeURIComponent(s.id)}`, { method: 'DELETE', headers: {'x-submission-edit-revision':s.editRevision} });
      const data = await res.json();
      if (data.success) {
        showToast('Đã xóa bài làm thành công');
        loadSubmissions();
      } else {
        showToast(data.error || 'Xóa bài làm thất bại', 'error');
        if (res.status === 409 || res.status === 503) void loadSubmissions();
      }
    } catch {
      showToast('Lỗi máy chủ', 'error');
    }
  };

  // Exam Actions: Clone / Duplicate Exam
  const handleCloneExam = async (examId: string, title: string) => {
    try {
      const res = await adminFetch('/api/admin/exams', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'clone', examId }),
      });
      const data = await res.json();
      if (data.success) {
        showToast(`Đã tạo bản sao riêng tư của "${title}". Cần đặt lịch trước khi công khai.`);
        loadExams();
      } else {
        showToast(data.error || 'Nhân bản thất bại', 'error');
      }
    } catch {
      showToast('Chưa xác nhận bản sao. Kiểm tra danh sách đề trước khi thử lại.', 'error');
    }
  };

  // Quick edits must use one confirmed detail snapshot, not a stale list row.
  const quickEditRequest=React.useRef(0);
  const handleOpenQuickEdit = async (exam: any) => {
    const request=++quickEditRequest.current;
    try{
      const res=await adminFetch('/api/admin/exams?id='+encodeURIComponent(exam.id),{cache:'no-store'});
      const data=await res.json();
      if(request!==quickEditRequest.current)return;
      if(!res.ok||!data.success||typeof data.exam?.editRevision!=='string')throw new Error();
      const fresh=data.exam;
      setTargetExamForEdit(fresh);
      setQuickEditError('');
      setQuickTitle(fresh.title||'');
      setQuickDuration(fresh.durationMinutes??45);
      setQuickIsPublic(fresh.isPublic!==false);
      setQuickAuthorId(fresh.author?.id||fresh.authorId||'');
      const settings=fresh.settings||{};
      setHasPin(!!settings.password);
      setRemovePin(false);
      setQuickPassword('');
      setQuickMaxViolations(settings.maxViolations??3);
      setQuickEditModalOpen(true);
    }catch{
      if(request===quickEditRequest.current)showToast('Chưa tải được phiên bản mới nhất của đề thi. Vui lòng thử lại.','error');
    }
  };

  // Exam Actions: Save Quick Edit
  const handleSaveQuickEdit = async () => {
    if (!targetExamForEdit) return;
    if (!quickTitle.trim()) {
      setQuickEditError('Tiêu đề không được để trống.');
      return;
    }
    if(!Number.isInteger(quickDuration)||quickDuration<1||quickDuration>300){
      setQuickEditError('Thời gian làm bài phải là số nguyên từ 1–300 phút.');
      return;
    }
    setIsSavingQuickEdit(true);
    setQuickEditError('');
    try {
      const res = await adminFetch('/api/admin/exams', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          examId: targetExamForEdit.id,
          editRevision:targetExamForEdit.editRevision,
          title: quickTitle.trim(),
          durationMinutes: quickDuration,
          isPublic: quickIsPublic,
          authorId: quickAuthorId || undefined,
          settings: {
            password: quickPassword.trim() || undefined, removePin,
            maxViolations: Number(quickMaxViolations),
          }
        })
      });
      const data = await res.json();
      if (data.success) {
        showToast('Đã cập nhật thông tin đề thi thành công');
        setQuickEditModalOpen(false);
        loadExams();
      } else {
        setQuickEditError(res.status===409 ? (data.error||'Đề đã thay đổi.')+' Các thay đổi chưa lưu vẫn ở đây. Đóng và mở lại để đối chiếu phiên bản mới nhất.' : data.error||'Cập nhật thất bại.');
      }
    } catch {
      setQuickEditError('Chưa xác nhận được kết quả lưu. Hãy thử lại.');
    } finally {
      setIsSavingQuickEdit(false);
    }
  };

  // Exam Actions: Open Analytics
  const handleOpenAnalytics = async (examId: string) => {
    setLoadingAnalytics(true);
    setAnalyticsModalOpen(true);
    try {
      const res = await adminFetch(`/api/admin/exams?id=${examId}&analytics=true`);
      const data = await res.json();
      if (data.success) {
        setTargetExamForAnalytics(data.exam);
        setAnalyticsData(data.analytics);
      } else {
        showToast(data.error || 'Không thể tải thống kê đề thi', 'error');
        setAnalyticsModalOpen(false);
      }
    } catch {
      showToast('Lỗi kết nối khi tải phân tích', 'error');
      setAnalyticsModalOpen(false);
    } finally {
      setLoadingAnalytics(false);
    }
  };

  // Export Exams to CSV (UTF-8 BOM)
  const handleExportExamsCSV = async () => {
    if(!await confirmExportActor())return;
    if (examsList.length === 0) {
      showToast('Không có đề thi nào để xuất', 'error');
      return;
    }
    const csvContent = adminExamCsv(examsList);
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `Danh_Sach_De_Thi_Admin_${new Date().toISOString().slice(0, 10)}.csv`;
    link.click();
    URL.revokeObjectURL(url);
    showToast('Đã xuất danh sách đề thi ra file Excel (CSV)');
  };

  // Export Users to CSV (UTF-8 BOM)
  const handleExportUsersCSV = async () => {
    if(!await confirmExportActor())return;
    if (usersList.length === 0) {
      showToast('Không có người dùng nào để xuất', 'error');
      return;
    }
    const csvContent = adminUserCsv(usersList);
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `Danh_sach_Nguoi_dung_${new Date().toISOString().slice(0, 10)}.csv`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
    showToast('Đã xuất danh sách người dùng thành công!', 'success');
  };

  // Toggle selection for users
  const handleToggleSelectAllUsers = () => {
    if (selectedUserIds.size === usersList.length && usersList.length > 0) {
      setSelectedUserIds(new Set());
    } else {
      setSelectedUserIds(new Set(usersList.map(u => u.id)));
    }
  };

  const handleToggleSelectUser = (id: string) => {
    setSelectedUserIds(prev => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const handleBulkUserRole = async (newRole: string) => {
    if (selectedUserIds.size === 0) return;
    const userIds=Array.from(selectedUserIds);
    const editRevisions=userIds.map(id=>({id,revision:usersList.find(u=>u.id===id)?.editRevision}));
    if(editRevisions.some(e=>!validUserRevision(e.revision))){showToast('Chưa xác nhận phiên bản của tất cả tài khoản đã chọn. Hãy tải lại danh sách.','error');return;}
    if(!window.confirm(`Đổi vai trò ${userIds.length} tài khoản thành ${newRole}? Nếu một tài khoản thay đổi hoặc được bảo vệ, toàn bộ thao tác bị từ chối.`))return;
    try {
      const res = await adminFetch('/api/admin/users', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'bulk_role', userIds, newRole,editRevisions }),
      });
      const data = await res.json();
      if (data.success) {
        showToast(data.message || 'Cập nhật thành công');
        setSelectedUserIds(new Set());
        loadUsers();
      } else {
        showToast(data.error || 'Thao tác thất bại', 'error');
        if(data.code==='USER_EDIT_CONFLICT')loadUsers();
      }
    } catch {
      showToast('Lỗi kết nối máy chủ', 'error');
    }
  };

  const handleBulkUserDelete = async () => {
    if (selectedUserIds.size === 0) return;
    const userIds=Array.from(selectedUserIds);
    const editRevisions=userIds.map(id=>({id,revision:usersList.find(u=>u.id===id)?.editRevision}));
    if(editRevisions.some(entry=>typeof entry.revision!=='string'||!/^[a-f0-9]{64}$/.test(entry.revision))){showToast('Chưa xác nhận phiên bản của tất cả tài khoản đã chọn. Hãy tải lại danh sách.','error');return;}
    if (!confirm(`Chỉ xóa khi tất cả ${selectedUserIds.size} tài khoản đã chọn chưa có đề hoặc bài nộp. Bạn có chắc chắn?`)) return;
    try {
      const res = await adminFetch('/api/admin/users', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'bulk_delete', userIds,editRevisions }),
      });
      const data = await res.json();
      if (data.success) {
        showToast(data.message || 'Xóa thành công');
        setSelectedUserIds(new Set());
        loadUsers();
      } else {
        showToast(data.error || 'Thao tác thất bại', 'error');
        if(data.code==='USER_EDIT_CONFLICT')loadUsers();
      }
    } catch {
      showToast('Lỗi kết nối máy chủ', 'error');
    }
  };

  // Toggle selection for exams
  const handleToggleSelectAllExams = () => {
    if (selectedExamIds.size === examsList.length && examsList.length > 0) {
      setSelectedExamIds(new Set());
    } else {
      setSelectedExamIds(new Set(examsList.map(e => e.id)));
    }
  };

  const handleToggleSelectExam = (id: string) => {
    setSelectedExamIds(prev => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const handleBulkExamVisibility = async (isPublic: boolean) => {
    if (selectedExamIds.size === 0) return;
    const examIds=Array.from(selectedExamIds);
    const editRevisions=examIds.map(id=>({id,revision:examsList.find(e=>e.id===id)?.editRevision}));
    if(editRevisions.some(e=>typeof e.revision!=='string'||!/^[a-f0-9]{64}$/.test(e.revision))){showToast('Chưa xác nhận phiên bản của tất cả đề đã chọn. Hãy tải lại danh sách.','error');return;}
    if(isPublic&&!window.confirm(`Công khai ${examIds.length} đề đã chọn? Nếu một đề thay đổi hoặc chưa hợp lệ, toàn bộ thao tác bị từ chối.`))return;
    try {
      const res = await adminFetch('/api/admin/exams', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'bulk_visibility', examIds, isPublic, editRevisions }),
      });
      const data = await res.json();
      if (data.success) {
        showToast(data.message || 'Cập nhật thành công');
        setSelectedExamIds(new Set());
        loadExams();
      } else {
        showToast(data.error || 'Thao tác thất bại', 'error');
        if(data.code==='EXAM_EDIT_CONFLICT')loadExams();
      }
    } catch {
      showToast('Lỗi kết nối máy chủ', 'error');
    }
  };

  const handleBulkExamDelete = async () => {
    if (selectedExamIds.size === 0) return;
    const examIds=Array.from(selectedExamIds);
    const editRevisions=examIds.map(id=>({id,revision:examsList.find(e=>e.id===id)?.editRevision}));
    if(editRevisions.some(e=>typeof e.revision!=='string'||!/^[a-f0-9]{64}$/.test(e.revision))){showToast('Chưa xác nhận được phiên bản của tất cả đề đã chọn. Hãy tải lại danh sách.', 'error');return;}
    if (!confirm(`Bạn có chắc chắn muốn xóa ${examIds.length} đề thi đã chọn? Nếu có đề đã thay đổi hoặc có bài nộp, toàn bộ thao tác bị từ chối.`)) return;
    try {
      const res = await adminFetch('/api/admin/exams', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'bulk_delete', examIds, editRevisions }),
      });
      const data = await res.json();
      if (data.success) {
        showToast(data.message || 'Xóa thành công');
        setSelectedExamIds(new Set());
        loadExams();
      } else {
        showToast(data.error || 'Thao tác thất bại', 'error');
        if(data.code==='EXAM_EDIT_CONFLICT')loadExams();
      }
    } catch {
      showToast('Lỗi kết nối máy chủ', 'error');
    }
  };

  // Export Submissions to CSV (UTF-8 BOM)
  const handleExportSubmissionsCSV = async () => {
    if(!await confirmExportActor())return;
    if (submissionsList.length === 0) {
      showToast('Không có bài nộp nào để xuất', 'error');
      return;
    }
    const csvContent = adminSubmissionCsv(submissionsList);
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `Bang_Diem_Toan_He_Thong_${new Date().toISOString().slice(0, 10)}.csv`;
    link.click();
    URL.revokeObjectURL(url);
    showToast('Đã xuất bảng điểm toàn hệ thống ra file Excel (CSV)');
  };

  // Export a read-only data snapshot (not a restorable backup)
  const handleDownloadBackup = async () => {
    try {
      const res = await adminFetch('/api/admin/system', {method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({action:'export'})});
      const data = await res.json();
      if (res.ok && data.success && data.restorable === false && data.backup) {
        const jsonStr = JSON.stringify(data, null, 2);
        const blob = new Blob([jsonStr], { type: 'application/json' });
        const url = URL.createObjectURL(blob);
        const link = document.createElement('a');
        link.href = url;
        link.download = `Zenox_Exam_Data_Export_${new Date().toISOString().slice(0, 10)}.json`;
        link.click();
        URL.revokeObjectURL(url);
        showToast(data.source === 'local-demo' ? 'Đã tải dữ liệu giả lập (JSON)' : 'Đã tải tệp xuất dữ liệu (JSON)');
      } else {
        showToast(data.error || 'Xuất dữ liệu thất bại', 'error');
      }
    } catch {
      showToast('Lỗi kết nối khi xuất dữ liệu', 'error');
    }
  };

  if(identityBlocked)return <main className="flex min-h-screen items-center justify-center p-5">
    <section role="alert" className="max-w-md space-y-4 rounded-2xl border border-amber-200 bg-white p-6 text-center">
      <h2 className="text-lg font-bold text-slate-900">Phiên quản trị đã thay đổi</h2>
      <p className="text-sm text-slate-700">{actorMessage}</p>
      <button type="button" onClick={()=>window.location.reload()} className="zenox-primary rounded-xl px-4 py-2 font-semibold">Tải lại trang quản trị</button>
    </section>
  </main>;

  if (authLoading) {
    return (
      <div className="flex h-screen items-center justify-center bg-slate-50">
        <div className="flex flex-col items-center gap-3">
          <div className="h-10 w-10 animate-spin rounded-full border-4 border-indigo-600 border-t-transparent" />
          <p className="text-sm font-semibold text-gray-600">Đang xác thực quyền Admin...</p>
        </div>
      </div>
    );
  }

  if (!user || (user.role !== 'ADMIN' && user.role !== 'OWNER')) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center bg-slate-50 p-6 text-center">
        <div className="rounded-2xl border border-gray-200 bg-white p-8 shadow-sm max-w-md w-full">
          <AlertCircle className="mx-auto mb-3 h-12 w-12 text-rose-500" />
          <h2 className="text-lg font-bold text-gray-900 mb-1">Không có quyền truy cập</h2>
          <p className="text-xs text-gray-500 mb-6">
            Khu vực này chỉ dành riêng cho Quản trị viên và Chủ sở hữu (OWNER). Vui lòng đăng nhập với tài khoản có thẩm quyền.
          </p>
          <Link
            href="/"
            className="rounded-xl bg-indigo-600 px-4 py-2.5 text-xs font-bold text-white hover:bg-indigo-700 transition"
          >
            Quay về Trang chủ
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div className="zenox-workspace min-h-screen pb-28 sm:pb-20">
      <Navbar />

      {/* Admin Top Header Banner */}
      <div className="zenox-admin-header px-4 sm:px-6">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-4">
          <div className="flex items-start sm:items-center gap-3 min-w-0">
            <div className="zenox-brand-icon h-11 w-11 shrink-0 sm:h-14 sm:w-14">
              <ShieldAlert className="h-5 w-5 sm:h-6 sm:w-6" />
            </div>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
                <h1 className="zenox-admin-title">
                  Quản trị hệ thống
                </h1>
                {user?.role === 'OWNER' ? (
                  <span className="inline-flex items-center gap-1 rounded-full bg-gradient-to-r from-amber-100 to-yellow-100 px-3 py-0.5 text-[10px] font-black uppercase text-amber-900 border border-amber-300 shadow-xs ring-2 ring-amber-400/20">
                    <Crown className="w-3.5 h-3.5 text-amber-600 fill-amber-500" />
                    Chủ sở hữu
                  </span>
                ) : (
                  <span className="rounded-full bg-indigo-100 px-2.5 py-0.5 text-[10px] font-black uppercase text-indigo-700 border border-indigo-200">
                    Quản trị viên (Admin)
                  </span>
                )}
              </div>
              <p className="text-sm text-slate-600 mt-1.5">
                Quản lý người dùng, đề thi và bài nộp
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={() => setOmnibarOpen(true)}
              className="flex items-center gap-2 rounded-xl border border-indigo-200 bg-indigo-50/70 hover:bg-indigo-100/80 px-3.5 py-2 text-xs font-bold text-indigo-900 shadow-2xs transition active:scale-95 cursor-pointer"
              title="Tìm nhanh người dùng, đề thi, bài nộp (Ctrl + K)"
            >
              <Search className="h-3.5 w-3.5 text-indigo-600" />
              <span className="hidden sm:inline">Tìm kiếm nhanh...</span>
              <kbd className="inline-flex items-center gap-0.5 rounded-md bg-white px-1.5 py-0.5 text-[10px] font-black text-indigo-700 border border-indigo-200 shadow-2xs">
                Ctrl K
              </kbd>
            </button>
            <button
              type="button"
              onClick={() => {
                if (activeTab === 'overview') loadStats();
                else if (activeTab === 'users') loadUsers();
                else if (activeTab === 'exams') loadExams();
                else if (activeTab === 'submissions') loadSubmissions();
                else if (activeTab === 'system') loadSystemInfo();
              }}
              className="flex items-center gap-1.5 rounded-xl border border-gray-200 bg-white px-3.5 py-2 text-xs font-semibold text-gray-700 hover:bg-gray-50 shadow-xs transition active:scale-95 cursor-pointer"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin text-indigo-600' : 'text-gray-500'}`} />
              <span>Làm mới dữ liệu</span>
            </button>
          </div>
        </div>
      </div>

      {/* Toast Alert */}
      {feedback && (
        <div className="fixed top-20 left-3 right-3 sm:left-auto sm:right-6 sm:max-w-md z-50 animate-in fade-in slide-in-from-top-4">
          <div className={`rounded-xl px-4 py-2.5 text-xs font-bold text-white shadow-xl ${
            feedback.type === 'success' ? 'bg-emerald-600' : 'bg-rose-600'
          }`}>
            {feedback.text}
          </div>
        </div>
      )}

      {/* Main Admin Content */}
      <main className="mx-auto max-w-7xl px-3 sm:px-6 pt-6">
        <GuideNotice topic="moderation" className="mb-4"/>
        {statsError && (
          <div role="alert" className="mb-4 rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-950">
            <p className="font-semibold">Chưa xác minh được dữ liệu hệ thống</p>
            <p>{statsError} Trạng thái này chưa cho biết dữ liệu cũ đã bị xóa.</p>
          </div>
        )}
        {(activeTab === 'exams' || activeTab === 'submissions') && (() => {
          const exams = activeTab === 'exams';
          const state = exams ? examState : submissionState;
          const name = exams ? 'đề thi' : 'bài nộp';
          if (state === 'ready') return null;
          return state === 'loading' ? <p role="status" className="mb-3 text-sm text-indigo-700">Đang tải {name}…</p> :
            <div role="alert" className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-900">
              <span>Chưa tải được danh sách {name}. Chưa thể xác định số bản ghi.</span>
              <button type="button" onClick={() => exams ? loadExams() : loadSubmissions()}
                className="rounded-lg bg-white px-3 py-2 font-bold shadow-sm">Thử tải lại</button>
            </div>;
        })()}
        {/* Navigation Tabs (5 Tabs) */}
        <div className="zenox-admin-tabs mb-6 flex items-center gap-1 overflow-x-auto">
          <button
            type="button"
            aria-pressed={activeTab==='overview'}
            onClick={() => setActiveTab('overview')}
            className={`flex items-center gap-2 rounded-xl px-4 py-2 text-xs sm:text-sm font-bold transition whitespace-nowrap cursor-pointer ${
              activeTab === 'overview'
                ? 'zenox-primary'
                : 'bg-white text-gray-600 hover:bg-gray-100 border border-gray-200'
            }`}
          >
            <TrendingUp className="h-4 w-4" />
            <span>Tổng quan hệ thống</span>
          </button>

          <button
            type="button"
            aria-pressed={activeTab==='users'}
            onClick={() => setActiveTab('users')}
            className={`flex items-center gap-2 rounded-xl px-4 py-2 text-xs sm:text-sm font-bold transition whitespace-nowrap cursor-pointer ${
              activeTab === 'users'
                ? 'zenox-primary'
                : 'bg-white text-gray-600 hover:bg-gray-100 border border-gray-200'
            }`}
          >
            <Users className="h-4 w-4" />
            <span>Người dùng{statsReady && ` (${stats.totalUsers})`}</span>
          </button>

          <button
            type="button"
            aria-pressed={activeTab==='exams'}
            onClick={() => setActiveTab('exams')}
            className={`flex items-center gap-2 rounded-xl px-4 py-2 text-xs sm:text-sm font-bold transition whitespace-nowrap cursor-pointer ${
              activeTab === 'exams'
                ? 'zenox-primary'
                : 'bg-white text-gray-600 hover:bg-gray-100 border border-gray-200'
            }`}
          >
            <FileText className="h-4 w-4" />
            <span>Đề thi{statsReady && ` (${stats.totalExams})`}</span>
          </button>

          <button
            type="button"
            aria-pressed={activeTab==='submissions'}
            onClick={() => setActiveTab('submissions')}
            className={`flex items-center gap-2 rounded-xl px-4 py-2 text-xs sm:text-sm font-bold transition whitespace-nowrap cursor-pointer ${
              activeTab === 'submissions'
                ? 'zenox-primary'
                : 'bg-white text-gray-600 hover:bg-gray-100 border border-gray-200'
            }`}
          >
            <CheckSquare className="h-4 w-4" />
            <span>Bài nộp{statsReady && ` (${stats.totalSubmissions})`}</span>
            {statsReady && stats.violationCount > 0 && (
              <span className="rounded-full bg-rose-500 text-white px-1.5 py-0.2 text-[10px]">
                {stats.violationCount}
              </span>
            )}
          </button>

          {(
            <button
              type="button"
              aria-pressed={activeTab==='system'}
              onClick={() => setActiveTab('system')}
              className={`flex items-center gap-2 rounded-xl px-4 py-2 text-xs sm:text-sm font-bold transition whitespace-nowrap cursor-pointer ${
                activeTab === 'system'
                  ? 'bg-gradient-to-r from-amber-600 to-yellow-600 text-white shadow-md shadow-amber-200'
                  : 'bg-amber-50 text-amber-900 hover:bg-amber-100 border border-amber-200'
              }`}
            >
              <Crown className="h-4 w-4 text-amber-500 fill-amber-500" />
              <span>{user?.role==='OWNER'?'Khu vực chủ sở hữu':'Hệ thống'}</span>
            </button>
          )}
        </div>

        {/* TAB 1: OVERVIEW */}
        {activeTab === 'overview' && statsReady && (
          <div className="space-y-6">
            {/* Top 4 KPI Metrics */}
            <div className="zenox-admin-metrics grid grid-cols-2 gap-3 lg:grid-cols-4 lg:gap-4">
              <div className="rounded-2xl border border-gray-200 bg-white p-5 shadow-sm">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-gray-400 uppercase">Người dùng</span>
                  <div className="rounded-xl bg-blue-50 p-2 text-blue-600">
                    <Users className="h-5 w-5" />
                  </div>
                </div>
                <div className="zenox-metric-value mt-2 text-gray-900">{stats.totalUsers}</div>
                <div className="mt-1 text-[11px] text-gray-500">Giáo viên & Học sinh đã đăng ký</div>
              </div>

              <div className="rounded-2xl border border-gray-200 bg-white p-5 shadow-sm">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-gray-400 uppercase">Đề thi</span>
                  <div className="rounded-xl bg-indigo-50 p-2 text-indigo-600">
                    <FileText className="h-5 w-5" />
                  </div>
                </div>
                <div className="zenox-metric-value mt-2 text-gray-900">{stats.totalExams}</div>
                <div className="mt-1 text-[11px] text-gray-500">Đề trên hệ thống</div>
              </div>

              <div className="rounded-2xl border border-gray-200 bg-white p-5 shadow-sm">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-gray-400 uppercase">Lượt làm bài</span>
                  <div className="rounded-xl bg-emerald-50 p-2 text-emerald-600">
                    <CheckSquare className="h-5 w-5" />
                  </div>
                </div>
                <div className="zenox-metric-value mt-2 text-gray-900">{stats.totalSubmissions}</div>
                <div className="mt-1 text-[11px] text-gray-500">Bài thi được chấm tự động</div>
              </div>

              <div className="rounded-2xl border border-rose-200 bg-rose-50/60 p-5 shadow-sm">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-rose-700 uppercase">Cảnh báo vi phạm</span>
                  <div className="rounded-xl bg-rose-100 p-2 text-rose-600">
                    <ShieldAlert className="h-5 w-5" />
                  </div>
                </div>
                <div className="zenox-metric-value mt-2 text-rose-700">{stats.violationCount}</div>
                <div className="mt-1 text-[11px] text-rose-600">Bài làm có ghi nhận vi phạm</div>
              </div>
            </div>

            {/* Recent Activities Section */}
            <div className="zenox-admin-activity grid grid-cols-1 gap-4 lg:grid-cols-3">
              {/* Recent Users */}
              <div className="rounded-2xl border border-gray-200 bg-white p-5 shadow-sm">
                <div className="mb-4 flex items-center justify-between">
                  <h3 className="text-sm font-bold text-gray-900 flex items-center gap-2">
                    <Users className="h-4 w-4 text-blue-600" />
                    <span>Người dùng mới nhất</span>
                  </h3>
                  <button
                    onClick={() => setActiveTab('users')}
                    className="text-xs font-semibold text-indigo-600 hover:underline flex items-center gap-0.5 cursor-pointer"
                  >
                    <span>Xem tất cả</span>
                    <ChevronRight className="h-3 w-3" />
                  </button>
                </div>
                <div className="divide-y divide-gray-100">
                  {recentData.users.map(u => (
                    <div key={u.id} className="py-2.5 flex items-center justify-between">
                      <div>
                        <div className="text-xs font-bold text-gray-800">{u.fullName}</div>
                        <div className="text-[11px] text-gray-400">{u.phone}</div>
                      </div>
                      <span className={`rounded-md px-2 py-0.5 text-[10px] font-bold ${
                        u.role === 'ADMIN' ? 'bg-indigo-100 text-indigo-700' : 'bg-slate-100 text-slate-600'
                      }`}>
                        {u.role}
                      </span>
                    </div>
                  ))}
                  {recentData.users.length === 0 && (
                    <div className="text-center py-6 text-xs text-gray-400">Chưa có người dùng nào</div>
                  )}
                </div>
              </div>

              {/* Recent Exams */}
              <div className="rounded-2xl border border-gray-200 bg-white p-5 shadow-sm">
                <div className="mb-4 flex items-center justify-between">
                  <h3 className="text-sm font-bold text-gray-900 flex items-center gap-2">
                    <FileText className="h-4 w-4 text-indigo-600" />
                    <span>Đề thi mới tạo</span>
                  </h3>
                  <button
                    onClick={() => setActiveTab('exams')}
                    className="text-xs font-semibold text-indigo-600 hover:underline flex items-center gap-0.5 cursor-pointer"
                  >
                    <span>Xem tất cả</span>
                    <ChevronRight className="h-3 w-3" />
                  </button>
                </div>
                <div className="divide-y divide-gray-100">
                  {recentData.exams.map(e => (
                    <div key={e.id} className="py-2.5 flex items-center justify-between">
                      <div className="min-w-0 pr-2">
                        <div className="text-xs font-bold text-gray-800 truncate">{e.title}</div>
                        <div className="text-[11px] text-gray-400">
                          {e.totalQuestions} câu • {e.author?.fullName || 'Ẩn danh'}
                        </div>
                      </div>
                      <button
                        onClick={() => handleOpenExamDetail(e.id)}
                        className="rounded-lg bg-gray-50 p-1.5 text-gray-400 hover:text-indigo-600 transition cursor-pointer"
                        title="Xem chi tiết đề thi"
                      >
                        <Eye className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  ))}
                  {recentData.exams.length === 0 && (
                    <div className="text-center py-6 text-xs text-gray-400">Chưa có đề thi nào</div>
                  )}
                </div>
              </div>

              {/* Recent Submissions */}
              <div className="rounded-2xl border border-gray-200 bg-white p-5 shadow-sm">
                <div className="mb-4 flex items-center justify-between">
                  <h3 className="text-sm font-bold text-gray-900 flex items-center gap-2">
                    <CheckSquare className="h-4 w-4 text-emerald-600" />
                    <span>Bài thi vừa nộp</span>
                  </h3>
                  <button
                    onClick={() => setActiveTab('submissions')}
                    className="text-xs font-semibold text-indigo-600 hover:underline flex items-center gap-0.5 cursor-pointer"
                  >
                    <span>Xem tất cả</span>
                    <ChevronRight className="h-3 w-3" />
                  </button>
                </div>
                <div className="divide-y divide-gray-100">
                  {recentData.submissions.map(s => (
                    <div key={s.id} className="py-2.5 flex items-center justify-between">
                      <div>
                        <div className="text-xs font-bold text-gray-800">{s.studentName} <small className="font-mono text-indigo-700">{submissionCode(s.id)}</small></div>
                        <div className="text-[11px] text-gray-400">
                          {s.score} / {s.totalScore} đ • {new Date(s.submittedAt).toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' })}
                        </div>
                      </div>
                      <button
                        onClick={() => handleOpenSubDetail(s.id)}
                        className="rounded-lg bg-gray-50 p-1.5 text-gray-400 hover:text-emerald-600 transition cursor-pointer"
                        title="Xem chi tiết bài nộp"
                      >
                        <Eye className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  ))}
                  {recentData.submissions.length === 0 && (
                    <div className="text-center py-6 text-xs text-gray-400">Chưa có bài làm nào</div>
                  )}
                </div>
              </div>
            </div>
          </div>
        )}

        {/* TAB 2: USERS MANAGEMENT */}
        {activeTab === 'users' && (
          <div className="rounded-2xl border border-gray-200 bg-white p-5 shadow-sm space-y-4">
            <BanHistory request={adminFetch}/>
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
              <div>
                <h2 className="text-base font-bold text-gray-900 flex items-center gap-2">
                  <Users className="h-5 w-5 text-indigo-600" />
                  <span>Danh sách người dùng hệ thống</span>
                </h2>
                <p className="text-xs text-gray-500 mt-0.5">
                  Quản lý tài khoản, thêm người dùng mới, đặt lại mật khẩu và phân quyền
                </p>
              </div>

              <div className="flex items-center gap-2">
                <button
                  onClick={() => setAddUserModalOpen(true)}
                  className="flex items-center gap-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white px-3.5 py-2 text-xs font-bold shadow-sm shadow-purple-200 transition cursor-pointer"
                >
                  <UserPlus className="h-4 w-4" />
                  <span>+ Thêm người dùng mới</span>
                </button>
              </div>
            </div>

            {/* Filter & Search Bar */}
            <div className="flex flex-col sm:flex-row items-center gap-3 pt-2">
              <div className="relative flex-1 w-full">
                <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-gray-400" />
                <input
                  type="text"
                  placeholder="Tìm kiếm theo Tên, Số điện thoại hoặc Email..."
                  value={userSearch}
                  onChange={(e) => setUserSearch(e.target.value)}
                  onKeyDown={(e) => e.key === 'Enter' && loadUsers()}
                  className="w-full pl-10 pr-4 py-2 bg-slate-50 border border-gray-200 rounded-xl text-xs font-medium focus:bg-white focus:outline-none focus:ring-2 focus:ring-purple-500/20 focus:border-indigo-600 transition"
                />
              </div>

              {usersFailed && <p role="alert" className="text-sm text-rose-700">Tải dữ liệu thất bại. Hãy thử lại.</p>}
              <select aria-label="Vai trò tài khoản"
                value={userRoleFilter}
                onChange={(e) => {
                  setUserRoleFilter(e.target.value);
                  void loadUsers(e.target.value);
                }}
                className="w-full sm:w-48 py-2 px-3 bg-slate-50 border border-gray-200 rounded-xl text-xs font-semibold text-gray-700 focus:outline-none focus:ring-2 focus:ring-purple-500/20"
              >
                <option value="">Tất cả vai trò</option>
                <option value="USER">Tài khoản thường</option>
                <option value="ADMIN">Quản trị viên (Admin)</option>
                <option value="OWNER">Chủ Sở Hữu (OWNER)</option>
              </select>

              <button
                onClick={() => loadUsers()}
                className="w-full sm:w-auto px-4 py-2 rounded-xl bg-slate-800 text-white text-xs font-bold hover:bg-slate-900 transition cursor-pointer"
              >
                Tìm kiếm
              </button>
            </div>

            <div className="zx-activity" aria-label="Hoạt động tài khoản" role="group">
  <select aria-label="Lọc hoạt động tài khoản" value={userActivity}
    onChange={e=>{setSelectedUserIds(new Set());setUserActivity(e.target.value);}}>
    <option value="">Tất cả hoạt động</option>
    <option value="created">Đã tạo đề</option>
    <option value="submitted">Đã có bài nộp</option>
    <option value="unused">Chưa tạo đề và chưa nộp bài</option>
  </select>
  <select aria-label="Sắp xếp tài khoản" value={userOrder}
    onChange={e=>setUserOrder(e.target.value)}>
    <option value="newest">Mới nhất</option><option value="oldest">Cũ nhất</option>
    <option value="exams">Nhiều đề nhất</option>
    <option value="submissions">Nhiều bài nộp nhất</option>
  </select>
  <span role="status">{usersList.length}/{loadedUsers.length} tài khoản</span>
</div>
<p className="rounded-xl bg-amber-50 px-3 py-2 text-xs text-amber-900">
              Chỉ xóa tài khoản chưa tạo đề và chưa nộp bài. Nếu danh sách có tài khoản được bảo vệ, không tài khoản nào bị xóa.
            </p>

            {/* Bulk Actions Banner for Users */}
            {selectedUserIds.size > 0 && (
              <div className="flex flex-wrap items-center justify-between gap-3 bg-indigo-50 border border-indigo-200 rounded-xl px-4 py-2.5 text-xs text-indigo-900 animate-in fade-in">
                <div className="font-bold">
                  Đã chọn <span className="text-indigo-700">{selectedUserIds.size}</span> người dùng:
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  {user.role === 'OWNER' && (
                  <button
                    onClick={() => handleBulkUserRole('USER')}
                    className="px-2.5 py-1 bg-white hover:bg-indigo-100 text-indigo-700 border border-indigo-300 rounded-lg font-bold transition shadow-2xs cursor-pointer"
                  >
                    Chuyển thành tài khoản thường
                  </button>
                  )}
                  <button
                    onClick={handleBulkUserDelete}
                    className="px-2.5 py-1 bg-rose-600 hover:bg-rose-700 text-white rounded-lg font-bold transition shadow-2xs cursor-pointer"
                  >
                    Xóa đã chọn
                  </button>
                  <button
                    onClick={() => setSelectedUserIds(new Set())}
                    className="px-2 py-1 text-gray-500 hover:text-gray-700 font-semibold cursor-pointer"
                  >
                    Hủy chọn
                  </button>
                </div>
              </div>
            )}
            {/* Users Table */}
            <div className="hidden md:block overflow-x-auto rounded-xl border border-gray-200">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 text-gray-600 font-bold uppercase tracking-wider border-b border-gray-200">
                  <tr>
                    <th className="px-3 py-3 w-10 text-center">
                      <input
                        type="checkbox"
                        checked={usersList.length > 0 && selectedUserIds.size === usersList.length}
                        onChange={handleToggleSelectAllUsers}
                        className="rounded text-indigo-600 cursor-pointer"
                      />
                    </th>
                    <th className="px-4 py-3">Họ và tên</th>
                    <th className="px-4 py-3">Số điện thoại</th>
                    <th className="px-4 py-3">Email</th>
                    <th className="px-4 py-3">Vai trò</th>
                    <th className="px-4 py-3">Ngày tham gia</th>
                    <th className="px-4 py-3 text-right">Hành động</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-100 font-medium">
                  {usersList.map((u) => (
                    <tr key={u.id} className="hover:bg-slate-50/80 transition">
                      <td className="px-3 py-3 text-center">
                        <input
                          type="checkbox"
                          aria-label={`Chọn tài khoản ${u.fullName}`}
                          checked={selectedUserIds.has(u.id)}
                          onChange={() => handleToggleSelectUser(u.id)}
                          className="rounded text-indigo-600 cursor-pointer"
                        />
                      </td>
                      <td className="px-4 py-3">
                        <div className="flex items-center gap-2.5">
                          <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-indigo-100 text-indigo-700 font-bold text-xs uppercase">
                            {u.fullName?.charAt(0) || 'U'}
                          </div>
                          <div>
                            <span className="font-bold text-gray-900">{u.fullName}</span>{u.role!=='ADMIN'&&u.role!=='OWNER'&&<BanButton account={u} request={adminFetch}/>}{u._count && <small className="block text-xs text-slate-600">{u._count.exams} đề · {u._count.submissions} bài nộp</small>}
                            {u.id === 'admin-master-root' && (
                              <span className="ml-1.5 text-[9px] bg-amber-100 text-amber-800 font-bold px-1.5 py-0.2 rounded">Master</span>
                            )}
                          </div>
                        </div>
                      </td>
                      <td className="px-4 py-3 text-gray-700 font-mono">{u.phone}</td>
                      <td className="px-4 py-3 text-gray-500">{u.email || '—'}</td>
                      <td className="px-4 py-3">
                        <span className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-bold ${
                          u.role === 'ADMIN'
                            ? 'bg-indigo-100 text-indigo-800 border border-indigo-200'
                            : 'bg-slate-100 text-slate-700 border border-slate-200'
                        }`}>
                          {u.role === 'OWNER' ? 'OWNER' : u.role === 'ADMIN' ? 'Admin' : 'User'}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-gray-500">
                        {u.createdAt ? new Date(u.createdAt).toLocaleDateString('vi-VN') : '—'}
                      </td>
                      <td className="px-4 py-3 text-right">
                        <div className="flex items-center justify-end gap-1">
                          {user?.role === 'OWNER' && u.role !== 'OWNER' && u.id !== user.id && (
                            <button type="button" onClick={() => setRecoveryTarget(u)}
                              className="rounded-lg bg-emerald-50 px-2 py-1.5 text-xs font-semibold text-emerald-900 hover:bg-emerald-100">
                              Cấp mã dự phòng
                            </button>
                          )}
                          {/* Reset Password */}
                          <button
                            onClick={() => {
                              setUserResetError('');setNewPasswordInput('');setTargetUserForPass(u);
                              setNewPasswordInput('');
                              setResetPassModalOpen(true);
                            }}
                            title="Đặt lại mật khẩu"
                            className="p-1.5 rounded-lg text-slate-400 hover:text-indigo-600 hover:bg-indigo-50 transition cursor-pointer"
                          >
                            <KeyRound className="h-4 w-4" />
                          </button>

                          {/* Edit User Info */}
                          <button
                            onClick={() => {
                              setUserEditError('');setTargetUserForEdit({ ...u });
                              setEditUserModalOpen(true);
                            }}
                            title="Chỉnh sửa thông tin"
                            className="p-1.5 rounded-lg text-slate-400 hover:text-blue-600 hover:bg-blue-50 transition cursor-pointer"
                          >
                            <Edit3 className="h-4 w-4" />
                          </button>

                          {/* Toggle Admin Role */}
                          {user?.role==='OWNER' && u.role!=='OWNER' && u.id !== 'admin-master-root' && u.id !== user?.id && (
                            <button
                              onClick={() => handleUpdateRole(u.id, u.role === 'ADMIN' ? 'USER' : 'ADMIN',u.editRevision,u.fullName)}
                              title={u.role === 'ADMIN' ? 'Hạ quyền thành User' : 'Nâng cấp quyền Admin'}
                              className={`p-1.5 rounded-lg transition cursor-pointer ${
                                u.role === 'ADMIN'
                                  ? 'text-indigo-600 hover:bg-indigo-50'
                                  : 'text-slate-400 hover:text-indigo-600 hover:bg-indigo-50'
                              }`}
                            >
                              <Shield className="h-4 w-4" />
                            </button>
                          )}

                          {/* Delete User */}
                          {u.id !== 'admin-master-root' && u.id !== user?.id && (
                            <button
                              onClick={() => handleDeleteUser(u.id, u.fullName,u.editRevision)}
                              title="Xóa tài khoản"
                              className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 transition cursor-pointer"
                            >
                              <Trash2 className="h-4 w-4" />
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))}
                  {!usersFailed && usersList.length === 0 && (
                    <tr>
                      <td colSpan={6} className="text-center py-10 text-gray-400">
                        Không tìm thấy người dùng nào phù hợp
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
            {/* Mobile Cards View for Users */}
            <div className="block md:hidden space-y-3">
              {usersList.map((u) => (
                <div
                  key={u.id}
                  className={`rounded-2xl border p-4 transition bg-white shadow-xs space-y-3 ${
                    selectedUserIds.has(u.id) ? 'border-indigo-500 ring-1 ring-purple-400 bg-indigo-50/20' : 'border-gray-200'
                  }`}
                >
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="flex min-w-0 flex-1 items-center gap-2.5">
                      <input
                        type="checkbox"
                        aria-label={`Chọn tài khoản ${u.fullName}`}
                          checked={selectedUserIds.has(u.id)}
                        onChange={() => handleToggleSelectUser(u.id)}
                        className="rounded text-indigo-600 cursor-pointer h-4 w-4"
                      />
                      <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-indigo-100 text-indigo-700 font-bold text-sm uppercase shrink-0">
                        {u.fullName?.charAt(0) || 'U'}
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <span className="font-bold text-gray-900 text-sm break-words min-w-0">{u.fullName}</span>{u.role!=='ADMIN'&&u.role!=='OWNER'&&<BanButton account={u} request={adminFetch}/>}{u._count && <small className="block text-xs text-slate-600">{u._count.exams} đề · {u._count.submissions} bài nộp</small>}
                          {u.id === 'admin-master-root' && (
                            <span className="text-[9px] bg-amber-100 text-amber-800 font-bold px-1.5 py-0.2 rounded">Master</span>
                          )}
                        </div>
                        <div className="text-xs text-gray-500 font-mono mt-0.5 break-all">{u.phone}</div>
                      </div>
                    </div>

                    <span className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-bold shrink-0 ${
                      u.role === 'ADMIN'
                        ? 'bg-indigo-100 text-indigo-700 border border-indigo-200'
                        : u.role === 'OWNER'
                        ? 'bg-amber-100 text-amber-800 border border-amber-200'
                        : 'bg-slate-100 text-slate-700 border border-slate-200'
                    }`}>
                      <UserCheck className="h-3 w-3" />
                      {u.role === 'ADMIN' ? 'Quản trị' : u.role === 'OWNER' ? 'Chủ sở hữu' : 'Tài khoản thường'}
                    </span>
                  </div>

                  <div className="flex items-center justify-between text-xs text-gray-500 pt-2 border-t border-gray-100">
                    <span className="truncate">{u.email || 'Chưa cập nhật email'}</span>
                    <span className="text-[11px] text-gray-400 shrink-0">
                      {new Date(u.createdAt).toLocaleDateString('vi-VN')}
                    </span>
                  </div>

                  {/* Actions Row */}
                  <div className="flex items-center justify-end gap-1.5 pt-2 border-t border-gray-100 flex-wrap">
                    {user?.role === 'OWNER' && u.role !== 'OWNER' && u.id !== user.id && (
                      <button type="button" onClick={() => setRecoveryTarget(u)}
                        className="rounded-lg bg-emerald-50 px-2.5 py-1.5 text-xs font-semibold text-emerald-900 hover:bg-emerald-100">
                        Cấp mã dự phòng
                      </button>
                    )}
                    <button
                      onClick={() => {
                        setUserResetError('');setNewPasswordInput('');setTargetUserForPass(u);
                        setResetPassModalOpen(true);
                      }}
                      className="px-2.5 py-1.5 rounded-lg text-slate-600 bg-slate-100 hover:bg-indigo-50 hover:text-indigo-600 text-xs font-semibold flex items-center gap-1 transition"
                    >
                      <KeyRound className="h-3.5 w-3.5" />
                      <span>Đổi MK</span>
                    </button>

                    <button
                      onClick={() => {
                        setUserEditError('');setTargetUserForEdit({ ...u });
                        setEditUserModalOpen(true);
                      }}
                      className="px-2.5 py-1.5 rounded-lg text-blue-600 bg-blue-50 hover:bg-blue-100 text-xs font-semibold flex items-center gap-1 transition"
                    >
                      <Edit3 className="h-3.5 w-3.5" />
                      <span>Sửa</span>
                    </button>

                    {u.id !== 'admin-master-root' && u.id !== user?.id && (
                      <button
                        onClick={() => handleDeleteUser(u.id, u.fullName,u.editRevision)}
                        className="px-2.5 py-1.5 rounded-lg text-rose-600 bg-rose-50 hover:bg-rose-100 text-xs font-semibold flex items-center gap-1 transition"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                        <span>Xóa</span>
                      </button>
                    )}
                  </div>
                </div>
              ))}

              {!usersFailed && usersList.length === 0 && (
                <div className="text-center py-10 text-gray-400 text-xs bg-slate-50 rounded-2xl border border-gray-200">
                  Không tìm thấy người dùng nào phù hợp
                </div>
              )}
            </div>

          </div>
        )}

        {/* TAB 3: EXAMS MANAGEMENT */}
        {activeTab === 'exams' && (
          <div className="rounded-2xl border border-gray-200 bg-white p-5 shadow-sm space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
              <div>
                <h2 className="text-base font-bold text-gray-900 flex items-center gap-2">
                  <FileText className="h-5 w-5 text-indigo-600" />
                  <span>Danh sách đề thi toàn hệ thống</span>
                </h2>
                <p className="text-xs text-gray-500 mt-0.5">
                  Kiểm tra nội dung câu hỏi, đáp án, cấu hình chống gian lận và xuất báo cáo
                </p>
              </div>

              <div className="flex items-center gap-2">
                <button
                  onClick={handleExportExamsCSV}
                  className="flex items-center gap-1.5 rounded-xl bg-white border border-gray-200 text-gray-700 hover:bg-gray-50 px-3.5 py-2 text-xs font-bold shadow-xs transition cursor-pointer"
                >
                  <Download className="h-4 w-4 text-emerald-600" />
                  <span>Xuất danh sách (CSV)</span>
                </button>
              </div>
            </div>

            {/* Filter & Search */}
            <div className="flex flex-col sm:flex-row items-center gap-3 pt-2">
              <div className="relative flex-1 w-full">
                <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-gray-400" />
                <input
                  type="text"
                  placeholder="Tìm theo Tiêu đề, Mã đề thi hoặc Tên giáo viên..."
                  value={examSearch}
                  onChange={(e) => setExamSearch(e.target.value)}
                  onKeyDown={(e) => e.key === 'Enter' && loadExams()}
                  className="w-full pl-10 pr-4 py-2 bg-slate-50 border border-gray-200 rounded-xl text-xs font-medium focus:bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-600 transition"
                />
              </div>

              <select
                value={examVisibilityFilter}
                onChange={(e) => {
                  setExamVisibilityFilter(e.target.value);
                  void loadExams(e.target.value);
                }}
                className="w-full sm:w-44 py-2 px-3 bg-slate-50 border border-gray-200 rounded-xl text-xs font-semibold text-gray-700 focus:outline-none"
              >
                <option value="">Tất cả trạng thái</option>
                <option value="public">Công khai</option>
                <option value="private">Riêng tư</option>
              </select>

              <button
                onClick={() => loadExams()}
                className="w-full sm:w-auto px-4 py-2 rounded-xl bg-slate-800 text-white text-xs font-bold hover:bg-slate-900 transition cursor-pointer"
              >
                Tìm kiếm
              </button>
            </div>

            <div className="zx-activity" aria-label="Hoạt động đề thi" role="group">
  <select aria-label="Lọc lượt nộp" value={examActivity}
    onChange={e=>{setSelectedExamIds(new Set());setExamActivity(e.target.value);}}>
    <option value="">Tất cả hoạt động</option>
    
    <option value="submitted">Đã có bài nộp</option>
    <option value="empty">Chưa có bài nộp</option>
  </select>
  <select aria-label="Sắp xếp đề thi" value={examOrder}
    onChange={e=>setExamOrder(e.target.value)}>
    <option value="newest">Mới nhất</option><option value="oldest">Cũ nhất</option>
    
    <option value="submissions">Nhiều bài nộp nhất</option>
  </select>
  <span role="status">{examsList.length}/{loadedExams.length} đề thi</span>
</div>
            {selectedExamIds.size > 0 && (
              <div className="flex flex-wrap items-center justify-between gap-3 bg-indigo-50 border border-indigo-200 rounded-xl px-4 py-2.5 text-xs text-indigo-900 animate-in fade-in">
                <div className="font-bold">
                  Đã chọn <span className="text-indigo-700">{selectedExamIds.size}</span> đề thi:
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    onClick={() => handleBulkExamVisibility(true)}
                    className="px-2.5 py-1 bg-white hover:bg-indigo-100 text-indigo-700 border border-indigo-300 rounded-lg font-bold transition shadow-2xs cursor-pointer flex items-center gap-1"
                  >
                    <Globe className="h-3 w-3" />
                    <span>Công khai tất cả</span>
                  </button>
                  <button
                    onClick={() => handleBulkExamVisibility(false)}
                    className="px-2.5 py-1 bg-white hover:bg-indigo-100 text-indigo-700 border border-indigo-300 rounded-lg font-bold transition shadow-2xs cursor-pointer flex items-center gap-1"
                  >
                    <Lock className="h-3 w-3" />
                    <span>Chuyển riêng tư</span>
                  </button>
                  <button
                    onClick={handleBulkExamDelete}
                    className="px-2.5 py-1 bg-rose-600 hover:bg-rose-700 text-white rounded-lg font-bold transition shadow-2xs cursor-pointer"
                  >
                    Xóa đã chọn
                  </button>
                  <button
                    onClick={() => setSelectedExamIds(new Set())}
                    className="px-2 py-1 text-gray-500 hover:text-gray-700 font-semibold cursor-pointer"
                  >
                    Hủy chọn
                  </button>
                </div>
              </div>
            )}
            {/* Exams Table */}
            <div className="hidden md:block overflow-x-auto rounded-xl border border-gray-200">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 text-gray-600 font-bold uppercase tracking-wider border-b border-gray-200">
                  <tr>
                    <th className="px-3 py-3 w-10 text-center">
                      <input
                        type="checkbox"
                        checked={examsList.length > 0 && selectedExamIds.size === examsList.length}
                        onChange={handleToggleSelectAllExams}
                        className="rounded text-indigo-600 cursor-pointer"
                      />
                    </th>
                    <th className="px-4 py-3">Tiêu đề đề thi</th>
                    <th className="px-4 py-3">Tác giả</th>
                    <th className="px-4 py-3">Cấu hình</th>
                    <th className="px-4 py-3">Lượt nộp</th>
                    <th className="px-4 py-3">Trạng thái</th>
                    <th className="px-4 py-3">Ngày tạo</th>
                    <th className="px-4 py-3 text-right">Hành động</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-100 font-medium">
                  {examsList.map((e) => (
                    <tr key={e.id} className="hover:bg-slate-50/80 transition">
                      <td className="px-3 py-3 text-center">
                        <input
                          type="checkbox"
                          checked={selectedExamIds.has(e.id)}
                          aria-label={`Chọn đề ${e.title}`}
                          onChange={() => handleToggleSelectExam(e.id)}
                          className="rounded text-indigo-600 cursor-pointer"
                        />
                      </td>
                      <td className="px-4 py-3">
                        <div className="font-bold text-gray-900 max-w-xs truncate">{e.title}</div>
                        <div className="text-[10px] font-mono text-gray-400 mt-0.5">{examCode(e.id)}</div>
                      </td>
                      <td className="px-4 py-3">
                        <div className="text-gray-800 font-semibold">{e.author?.fullName || 'Ẩn danh'}</div>
                        <div className="text-[11px] text-gray-400">{e.author?.phone || ''}</div>
                      </td>
                      <td className="px-4 py-3 text-gray-600">
                        <span>{e.totalQuestions} câu</span> • <span>{e.durationMinutes}p</span>
                      </td>
                      <td className="px-4 py-3">
                        <Link
                          href={`/teacher/submissions/${e.id}`}
                          className="inline-flex items-center gap-1 font-bold text-indigo-600 hover:underline"
                        >
                          <CheckSquare className="w-3.5 h-3.5" />
                          <span>{e._count?.submissions || 0} bài</span>
                        </Link>
                      </td>
                      <td className="px-4 py-3">
                        <button
                          onClick={() => handleToggleVisibility(e.id, e.isPublic)}
                          aria-label={e.isPublic?`Chuyển đề ${e.title} sang riêng tư`:`Công khai đề ${e.title}`}
                          className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[10px] font-bold cursor-pointer transition ${
                            e.isPublic
                              ? 'bg-emerald-50 text-emerald-700 border border-emerald-200 hover:bg-emerald-100'
                              : 'bg-amber-50 text-amber-700 border border-amber-200 hover:bg-amber-100'
                          }`}
                        >
                          {e.isPublic ? <Globe className="w-3 h-3" /> : <Lock className="w-3 h-3" />}
                          <span>{e.isPublic ? 'Công khai' : 'Riêng tư'}</span>
                        </button>
                      </td>
                      <td className="px-4 py-3 text-gray-500">
                        {e.createdAt ? new Date(e.createdAt).toLocaleDateString('vi-VN') : '—'}
                      </td>
                      <td className="px-4 py-3 text-right">
                        <div className="flex items-center justify-end gap-1">
                          {/* Analytics: Score Distribution & Difficulty */}
                          <button
                            onClick={() => handleOpenAnalytics(e.id)}
                            title="Phân tích phổ điểm & Độ khó câu hỏi"
                            className="p-1.5 rounded-lg text-slate-400 hover:text-amber-600 hover:bg-amber-50 transition cursor-pointer"
                          >
                            <BarChart3 className="h-4 w-4" />
                          </button>

                          {/* Quick Edit */}
                          <button
                            onClick={() => handleOpenQuickEdit(e)}
                            title="Sửa nhanh thông tin & Tác giả đề thi"
                            className="p-1.5 rounded-lg text-slate-400 hover:text-indigo-600 hover:bg-indigo-50 transition cursor-pointer"
                          >
                            <Sliders className="h-4 w-4" />
                          </button>

                          {/* Full Question Editor */}
                          <Link
                            href={`/teacher/edit/${e.id}`}
                            title="Soạn thảo & Chỉnh sửa câu hỏi chi tiết"
                            className="p-1.5 rounded-lg text-slate-400 hover:text-indigo-600 hover:bg-indigo-50 transition"
                          >
                            <Edit3 className="h-4 w-4" />
                          </Link>

                          {/* Clone Exam */}
                          <button
                            onClick={() => handleCloneExam(e.id, e.title)}
                            title="Nhân bản đề thi (Clone)"
                            className="p-1.5 rounded-lg text-slate-400 hover:text-emerald-600 hover:bg-emerald-50 transition cursor-pointer"
                          >
                            <Copy className="h-4 w-4" />
                          </button>

                          {/* View details */}
                          <button
                            onClick={() => handleOpenExamDetail(e.id)}
                            title="Xem chi tiết đề thi & Đáp án"
                            className="p-1.5 rounded-lg text-slate-400 hover:text-indigo-600 hover:bg-indigo-50 transition cursor-pointer"
                          >
                            <Eye className="h-4 w-4" />
                          </button>

                          {/* Open Exam Room */}
                          <Link
                            href={`/exam/${e.id}/print`}
                            target="_blank"
                            className="p-1.5 text-blue-600 hover:bg-blue-50 rounded-lg transition"
                            title="In đề thi / Xuất Word (.doc)"
                          >
                            <Printer className="h-4 w-4" />
                          </Link>
                          <Link
                            href={`/exam/${e.id}`}
                            target="_blank"
                            title="Mở phòng thi"
                            className="p-1.5 rounded-lg text-slate-400 hover:text-indigo-600 hover:bg-indigo-50 transition"
                          >
                            <ExternalLink className="h-4 w-4" />
                          </Link>

                          {/* Delete Exam */}
                          <button
                            onClick={() => handleDeleteExam(e.id, e.title)}
                            title="Xóa đề thi"
                            className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 transition cursor-pointer"
                          >
                            <Trash2 className="h-4 w-4" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                  {examState === 'ready' && examsList.length === 0 && (
                    <tr>
                      <td colSpan={7} className="text-center py-10 text-gray-400">
                        Không tìm thấy đề thi nào phù hợp
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
            {/* Mobile Cards View for Exams */}
            <div className="block md:hidden space-y-3">
              {examsList.map((e) => (
                <div
                  key={e.id}
                  className={`rounded-2xl border p-4 transition bg-white shadow-xs space-y-3 ${
                    selectedExamIds.has(e.id) ? 'border-indigo-500 ring-1 ring-indigo-400 bg-indigo-50/20' : 'border-gray-200'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-start gap-2.5 min-w-0">
                      <input
                        type="checkbox"
                        checked={selectedExamIds.has(e.id)}
                          aria-label={`Chọn đề ${e.title}`}
                        onChange={() => handleToggleSelectExam(e.id)}
                        className="rounded text-indigo-600 cursor-pointer h-4 w-4 mt-0.5 shrink-0"
                      />
                      <div className="min-w-0">
                        <h4 className="font-bold text-gray-900 text-sm leading-snug break-words">{e.title}</h4>
                        <span className="text-[10px] font-mono text-gray-400 mt-0.5 block">Mã đề: {examCode(e.id)}</span>
                      </div>
                    </div>

                    <button
                      onClick={() => handleToggleVisibility(e.id, e.isPublic)}
                          aria-label={e.isPublic?`Chuyển đề ${e.title} sang riêng tư`:`Công khai đề ${e.title}`}
                      className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold shrink-0 ${
                        e.isPublic
                          ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                          : 'bg-slate-100 text-slate-600 border border-slate-200'
                      }`}
                    >
                      {e.isPublic ? <Globe className="h-3 w-3" /> : <Lock className="h-3 w-3" />}
                      <span>{e.isPublic ? 'Công khai' : 'Riêng tư'}</span>
                    </button>
                  </div>

                  <div className="grid grid-cols-2 gap-2 text-xs text-gray-600 bg-slate-50 p-2.5 rounded-xl border border-gray-100">
                    <div>
                      <span className="text-[10px] text-gray-400 block">Tác giả:</span>
                      <strong className="text-gray-800 truncate block">{e.author?.fullName || 'Ẩn danh'}</strong>
                    </div>
                    <div>
                      <span className="text-[10px] text-gray-400 block">Quy mô:</span>
                      <span>{e.totalQuestions} câu • {e.durationMinutes} phút</span>
                    </div>
                  </div>

                  {/* Actions Row */}
                  <div className="flex items-center justify-between gap-1 pt-2 border-t border-gray-100 flex-wrap">
                    <Link
                      href={`/teacher/submissions/${e.id}`}
                      className="text-xs font-bold text-indigo-600 hover:underline flex items-center gap-1"
                    >
                      <Users className="h-3.5 w-3.5" />
                      <span>{e._count?.submissions || 0} bài nộp</span>
                    </Link>

                    <div className="flex items-center gap-1">
                      <Link
                        href={`/exam/${e.id}/print`}
                        target="_blank"
                        className="p-1.5 rounded-lg bg-blue-50 text-blue-700 hover:bg-blue-100 transition"
                        title="In đề / Xuất Word"
                      >
                        <Printer className="h-3.5 w-3.5" />
                      </Link>

                      <button
                        onClick={() => handleOpenAnalytics(e.id)}
                        className="p-1.5 rounded-lg bg-indigo-50 text-indigo-700 hover:bg-indigo-100 transition"
                        title="Phổ điểm & Độ khó"
                      >
                        <BarChart3 className="h-3.5 w-3.5" />
                      </button>

                      <button
                        onClick={() => handleOpenQuickEdit(e)}
                        className="p-1.5 rounded-lg bg-slate-100 text-slate-700 hover:bg-slate-200 transition"
                        title="Sửa nhanh"
                      >
                        <Sliders className="h-3.5 w-3.5" />
                      </button>

                      <Link
                        href={`/teacher/edit/${e.id}`}
                        className="p-1.5 rounded-lg bg-amber-50 text-amber-700 hover:bg-amber-100 transition"
                        title="Sửa câu hỏi"
                      >
                        <Edit3 className="h-3.5 w-3.5" />
                      </Link>

                      <button
                        onClick={() => handleCloneExam(e.id, e.title)}
                        className="p-1.5 rounded-lg bg-emerald-50 text-emerald-700 hover:bg-emerald-100 transition"
                        title="Nhân bản (Clone)"
                      >
                        <Copy className="h-3.5 w-3.5" />
                      </button>

                      <button
                        onClick={() => handleDeleteExam(e.id, e.title)}
                        className="p-1.5 rounded-lg bg-rose-50 text-rose-700 hover:bg-rose-100 transition"
                        title="Xóa đề"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                </div>
              ))}

              {examState === 'ready' && examsList.length === 0 && (
                <div className="text-center py-10 text-gray-400 text-xs bg-slate-50 rounded-2xl border border-gray-200">
                  Không tìm thấy đề thi nào phù hợp
                </div>
              )}
            </div>

          </div>
        )}

        {/* TAB 4: SUBMISSIONS MANAGEMENT */}
        {activeTab === 'submissions' && (
          <div className="rounded-2xl border border-gray-200 bg-white p-5 shadow-sm space-y-4">
              <AdminExamIp request={adminFetch} />
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
              <div>
                <h2 className="text-base font-bold text-gray-900 flex items-center gap-2">
                  <CheckSquare className="h-5 w-5 text-emerald-600" />
                  <span>Danh sách bài nộp & Giám sát thi cử</span>
                </h2>
                <p className="text-xs text-gray-500 mt-0.5">
                  Theo dõi kết quả điểm số, thời gian làm bài và phát hiện các hành vi gian lận rời màn hình
                </p>
              </div>

              <div className="flex items-center gap-2">
                <button
                  onClick={handleExportSubmissionsCSV}
                  className="flex items-center gap-1.5 rounded-xl bg-white border border-gray-200 text-gray-700 hover:bg-gray-50 px-3.5 py-2 text-xs font-bold shadow-xs transition cursor-pointer"
                >
                  <Download className="h-4 w-4 text-emerald-600" />
                  <span>Xuất bảng điểm (CSV)</span>
                </button>
              </div>
            </div>

            {/* Filter Bar */}
            <div className="flex flex-col sm:flex-row items-center gap-3 pt-2">
              <div className="relative flex-1 w-full">
                <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-gray-400" />
                <input
                  type="text"
                  placeholder="Tìm theo Tên thí sinh, Số điện thoại hoặc Tên đề thi..."
                  value={submissionSearch}
                  onChange={(e) => setSubmissionSearch(e.target.value)}
                  onKeyDown={(e) => e.key === 'Enter' && loadSubmissions()}
                  className="w-full pl-10 pr-4 py-2 bg-slate-50 border border-gray-200 rounded-xl text-xs font-medium focus:bg-white focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-600 transition"
                />
              </div>

              <label className="flex items-center gap-2 px-3 py-2 bg-slate-50 border border-gray-200 rounded-xl text-xs font-bold text-rose-700 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={violationsOnly}
                  onChange={(e) => {
                    setViolationsOnly(e.target.checked);
                    void loadSubmissions(e.target.checked);
                  }}
                  className="rounded text-rose-600 focus:ring-rose-500"
                />
                <span>Chỉ hiện bài có vi phạm</span>
              </label>

              <button
                onClick={() => loadSubmissions()}
                className="w-full sm:w-auto px-4 py-2 rounded-xl bg-slate-800 text-white text-xs font-bold hover:bg-slate-900 transition cursor-pointer"
              >
                Tìm kiếm
              </button>
            </div>

            {/* Submissions Table */}
            <div className="hidden md:block overflow-x-auto rounded-xl border border-gray-200">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 text-gray-600 font-bold uppercase tracking-wider border-b border-gray-200">
                  <tr>
                    <th className="px-4 py-3">Thí sinh</th>
                    <th className="px-4 py-3">Tên đề thi</th>
                    <th className="px-4 py-3">Điểm số</th>
                    <th className="px-4 py-3">Giám sát vi phạm</th>
                    <th className="px-4 py-3">Thời gian nộp</th>
                    <th className="px-4 py-3 text-right">Hành động</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-100 font-medium">
                  {submissionsList.map((s) => (
                    <tr key={s.id} className="hover:bg-slate-50/80 transition">
                      <td className="px-4 py-3">
                        <div className="font-bold text-gray-900">{s.studentName} <small className="font-mono text-indigo-700">{submissionCode(s.id)}</small></div>
                        <div className="text-[11px] font-mono text-gray-400">{s.studentPhone || '—'}</div>
                      </td>
                      <td className="px-4 py-3">
                        <div className="text-gray-800 font-medium max-w-xs truncate">{s.examTitle}</div>
                        <div className="text-[10px] font-mono text-gray-400">{examCode(s.examId)}</div>
                      </td>
                      <td className="px-4 py-3">
                        <span className={`inline-flex items-center gap-1 font-black px-2.5 py-0.5 rounded-full text-xs ${
                          s.score >= 8
                            ? 'bg-emerald-100 text-emerald-800'
                            : s.score >= 5
                            ? 'bg-blue-100 text-blue-800'
                            : 'bg-rose-100 text-rose-800'
                        }`}>
                          {s.score} / {s.totalScore} đ
                        </span>
                      </td>
                      <td className="px-4 py-3">
                        {s.proctoringReport?.telemetryIncomplete ? <span className="text-xs font-semibold text-amber-700">Thiếu nhật ký</span> : s.hasViolation ? (
                          <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[10px] font-bold bg-rose-100 text-rose-800 border border-rose-200">
                            <ShieldAlert className="w-3.5 h-3.5 text-rose-600" />
                            Rời màn hình {s.proctoringReport?.outScreenCount} lần
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-100">
                            <CheckCircle2 className="w-3.5 h-3.5" />
                            Không có cảnh báo
                          </span>
                        )}
                      </td>
                      <td className="px-4 py-3 text-gray-500">
                        {s.submittedAt ? new Date(s.submittedAt).toLocaleString('vi-VN') : '—'}
                      </td>
                      <td className="px-4 py-3 text-right">
                        <div className="flex items-center justify-end gap-1">
                          {/* View Detail Modal */}
                          <button
                            onClick={() => handleOpenSubDetail(s.id)}
                            title="Xem chi tiết bài làm & Nhật ký giám sát"
                            className="p-1.5 rounded-lg text-slate-400 hover:text-emerald-600 hover:bg-emerald-50 transition cursor-pointer"
                          >
                            <Eye className="h-4 w-4" />
                          </button>

                          {/* Student Result Page */}
                          <Link
                            href={`/exam/${s.examId}/result/${s.id}`}
                            target="_blank"
                            title="Xem trang kết quả thí sinh"
                            className="p-1.5 rounded-lg text-slate-400 hover:text-indigo-600 hover:bg-indigo-50 transition"
                          >
                            <ExternalLink className="h-4 w-4" />
                          </Link>

                          {/* Delete Submission */}
                          <button
                            onClick={() => handleDeleteSubmission(s)}
                            title="Xóa bài nộp"
                            className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 transition cursor-pointer"
                          >
                            <Trash2 className="h-4 w-4" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                  {submissionState === 'ready' && submissionsList.length === 0 && (
                    <tr>
                      <td colSpan={6} className="text-center py-10 text-gray-400">
                        Không tìm thấy bài làm nào
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>

            {/* Mobile Cards View for Submissions */}
            <div className="block md:hidden space-y-3">
              {submissionsList.map((s) => (
                <div
                  key={s.id}
                  className="rounded-2xl border border-gray-200 p-4 transition bg-white shadow-xs space-y-3"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="font-bold text-gray-900 text-sm leading-snug break-words">
                        {s.studentName} <small className="font-mono text-indigo-700">{submissionCode(s.id)}</small>
                      </div>
                      <div className="text-[11px] font-mono text-gray-400 mt-0.5">
                        SĐT: {s.studentPhone || '—'}
                      </div>
                    </div>
                    <span className={`inline-flex items-center gap-1 font-black px-2.5 py-1 rounded-full text-xs shrink-0 ${
                      s.score >= 8
                        ? 'bg-emerald-100 text-emerald-800'
                        : s.score >= 5
                        ? 'bg-blue-100 text-blue-800'
                        : 'bg-rose-100 text-rose-800'
                    }`}>
                      {s.score} / {s.totalScore} đ
                    </span>
                  </div>

                  <div className="bg-slate-50 p-2.5 rounded-xl border border-gray-100 text-xs space-y-1.5">
                    <div>
                      <span className="text-[10px] text-gray-400 block">Đề thi:</span>
                      <span className="font-medium text-gray-800 break-words">{s.examTitle}</span>
                      <span className="text-[10px] font-mono text-gray-400 block mt-0.5">Mã đề: {examCode(s.examId)}</span>
                    </div>
                    <div className="flex items-center justify-between text-[11px] text-gray-500 pt-1.5 border-t border-gray-200/60">
                      <span>Thời gian nộp:</span>
                      <span>{s.submittedAt ? new Date(s.submittedAt).toLocaleString('vi-VN') : '—'}</span>
                    </div>
                  </div>

                  <div className="flex items-center justify-between gap-2 pt-1">
                    <div>
                      {s.proctoringReport?.telemetryIncomplete ? <span className="text-xs font-semibold text-amber-700">Thiếu nhật ký</span> : s.hasViolation ? (
                        <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[10px] font-bold bg-rose-100 text-rose-800 border border-rose-200">
                          <ShieldAlert className="w-3.5 h-3.5 text-rose-600 shrink-0" />
                          <span>Rời {s.proctoringReport?.outScreenCount} lần</span>
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[10px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-100">
                          <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                          <span>Không có cảnh báo</span>
                        </span>
                      )}
                    </div>

                    <div className="flex items-center gap-1">
                      <button
                        onClick={() => handleOpenSubDetail(s.id)}
                        className="p-2 rounded-lg text-slate-600 bg-slate-100 hover:bg-emerald-50 hover:text-emerald-600 transition cursor-pointer"
                        title="Xem chi tiết bài làm"
                      >
                        <Eye className="h-4 w-4" />
                      </button>
                      <Link
                        href={`/exam/${s.examId}/result/${s.id}`}
                        target="_blank"
                        className="p-2 rounded-lg text-slate-600 bg-slate-100 hover:bg-indigo-50 hover:text-indigo-600 transition"
                        title="Xem trang kết quả thí sinh"
                      >
                        <ExternalLink className="h-4 w-4" />
                      </Link>
                      <button
                        onClick={() => handleDeleteSubmission(s)}
                        className="p-2 rounded-lg text-slate-600 bg-slate-100 hover:bg-rose-50 hover:text-rose-600 transition cursor-pointer"
                        title="Xóa bài nộp"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>
                  </div>
                </div>
              ))}
              {submissionState === 'ready' && submissionsList.length === 0 && (
                <div className="rounded-2xl border border-gray-200 bg-white p-8 text-center text-gray-400 text-xs">
                  Không tìm thấy bài làm nào
                </div>
              )}
            </div>
          </div>
        )}

        {/* TAB 5: SYSTEM & MAINTENANCE */}
        {activeTab === 'system' && (
          <div className="space-y-6">
            <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
              {/* Database Health Card */}
              <div className="rounded-2xl border border-gray-200 bg-white p-5 shadow-sm space-y-3">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-gray-400 uppercase">Cơ sở dữ liệu</span>
                  <div className="p-2 rounded-xl bg-indigo-50 text-indigo-600">
                    <Server className="w-5 h-5" />
                  </div>
                </div>
                <div>
                  <h3 className="text-lg font-black text-gray-900">
                    {systemInfo?.system?.databaseType || (systemState==='failed'?'Chưa xác nhận':'Đang kiểm tra...')}
                  </h3>
                  <div role="status" className={`flex items-center gap-1.5 mt-1 text-xs font-bold ${systemState==='ready'&&systemInfo?.system?.databaseStatus==='confirmed'?'text-emerald-700': 'text-amber-800'}`}>
                    {systemState==='ready'&&systemInfo?.system?.databaseStatus==='confirmed'?<CheckCircle2 className="w-4 h-4"/>:<AlertCircle className="w-4 h-4"/>}
                    <span>{systemState==='failed'?'Chưa xác nhận được dữ liệu máy chủ':systemState==='loading'?'Đang kiểm tra':systemInfo?.system?.databaseStatus==='confirmed'?'Đã đọc dữ liệu PostgreSQL':'Dữ liệu demo cục bộ'}</span>
                  </div>
                </div>
                <div className="text-[11px] text-gray-500 pt-2 border-t border-gray-100">
                  {systemState==='ready' ? `Kiểm tra lúc: ${new Date(systemInfo.system.serverTime).toLocaleString('vi-VN')}` : 'Không hiển thị số liệu cũ khi kiểm tra chưa thành công.'}
                </div>
              </div>

              {/* Server Runtime Info Card */}
              <div className="rounded-2xl border border-gray-200 bg-white p-5 shadow-sm space-y-3">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-gray-400 uppercase">Môi trường máy chủ</span>
                  <div className="p-2 rounded-xl bg-blue-50 text-blue-600">
                    <Activity className="w-5 h-5" />
                  </div>
                </div>
                <div>
                  <h3 className="text-lg font-black text-gray-900">
                    {systemInfo ? `Next.js 14 • ${systemInfo.system.nodeVersion}` : 'Chưa xác nhận'}
                  </h3>
                  <div className="flex items-center gap-1.5 mt-1 text-xs font-semibold text-slate-600">
                    <Clock className="w-4 h-4 text-slate-400" />
                    <span>Uptime: {systemInfo?.system?.uptimeSeconds ?? '—'} giây</span>
                  </div>
                </div>
                <div className="text-[11px] text-gray-500 pt-2 border-t border-gray-100">
                  Bộ nhớ Heap: ~{systemInfo?.system?.memoryUsageMB ?? '—'} MB
                </div>
              </div>

              {/* Zero-Data-Leak Protection Card */}
              <div className="rounded-2xl border border-gray-200 bg-white p-5 shadow-sm space-y-3">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-gray-400 uppercase">Bảo mật đề thi</span>
                  <div className="p-2 rounded-xl bg-emerald-50 text-emerald-600">
                    <Shield className="w-5 h-5" />
                  </div>
                </div>
                <div>
                  <h3 className="text-lg font-black text-emerald-700">
                    Kiểm soát quyền xem đáp án
                  </h3>
                  <div className="flex items-center gap-1.5 mt-1 text-xs font-bold text-emerald-600">
                    <CheckCircle2 className="w-4 h-4" />
                    <span>Đáp án được lọc theo quyền</span>
                  </div>
                </div>
                <div className="text-[11px] text-gray-500 pt-2 border-t border-gray-100">
                  Máy chủ lọc dữ liệu theo quyền và chế độ công bố kết quả; không dựa vào chặn DevTools.
                </div>
              </div>
            </div>

            {/* Platform Backup & Maintenance Actions */}
            <div className="rounded-2xl border border-gray-200 bg-white p-6 shadow-sm space-y-4">
              <h3 className="text-base font-bold text-gray-900 flex items-center gap-2">
                <HardDrive className="w-5 h-5 text-indigo-600" />
                <span>Xuất dữ liệu & Bảo trì Hệ thống</span>
              </h3>
              <p className="text-xs text-gray-500">
                Xuất người dùng, đề thi và bài nộp dưới dạng JSON để lưu trữ và đối chiếu. Tệp có dữ liệu cá nhân và đáp án; hãy lưu ở nơi an toàn. Tệp không chứa bí mật đăng nhập và không phải bản sao lưu có thể khôi phục.
              </p>

              <div className="flex flex-wrap items-center gap-3 pt-2">
                <button
                  onClick={handleDownloadBackup}
                  className="flex items-center gap-2 px-4 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white font-bold text-xs shadow-md shadow-purple-200 transition cursor-pointer"
                >
                  <Download className="w-4 h-4" />
                  <span>Xuất dữ liệu (JSON)</span>
                </button>



                <button
                  onClick={loadSystemInfo}
                  className="flex items-center gap-1.5 px-3 py-2.5 rounded-xl border border-gray-200 bg-white hover:bg-gray-50 text-gray-700 font-bold text-xs transition cursor-pointer"
                  title="Đọc lại trạng thái máy chủ"
                >
                  <RefreshCw className="w-3.5 h-3.5 text-gray-500" />
                  <span>Kiểm tra lại hệ thống</span>
                </button>

                <button
                  onClick={() => setActiveTab('submissions')}
                  className="flex items-center gap-1.5 px-3 py-2.5 rounded-xl border border-gray-200 bg-white hover:bg-gray-50 text-gray-700 font-bold text-xs transition cursor-pointer"
                >
                  <FileText className="w-3.5 h-3.5 text-gray-500" />
                  <span>Kiểm tra bài nộp</span>
                </button>
              </div>
              <p className="text-xs text-amber-800">Tạm khóa khôi phục JSON để tránh ghi đè hoặc khôi phục thiếu dữ liệu.</p>
              <p className="text-xs text-gray-600">Bài nộp điểm 0 vẫn là dữ liệu thật. Chỉ xóa từng bài sau khi kiểm tra; hệ thống không tự động dọn bài theo điểm hoặc tên.</p>
            </div>
            {/* Live System Activity Feed / Audit Trail */}
            <div className="rounded-2xl border border-gray-200 bg-white p-6 shadow-sm space-y-4">
              <div className="flex items-center justify-between">
                <h3 className="text-base font-bold text-gray-900 flex items-center gap-2">
                  <Activity className="w-5 h-5 text-indigo-600" />
                  <span>Hoạt động gần đây</span>
                </h3>
                <span className="text-[11px] font-bold text-indigo-700 bg-indigo-50 border border-indigo-200 px-2.5 py-1 rounded-full">
                  Ảnh chụp khi tải
                </span>
              </div>

              <div className="divide-y divide-gray-100 max-h-[360px] overflow-y-auto pr-1">
                {(systemInfo?.activityLogs || []).map((act: any) => (
                  <div key={act.id} className="py-3 flex items-start gap-3">
                    <span className={`mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg text-xs font-bold ${
                      act.badgeColor === 'blue'
                        ? 'bg-blue-100 text-blue-700'
                        : act.badgeColor === 'purple'
                        ? 'bg-indigo-100 text-indigo-700'
                        : 'bg-emerald-100 text-emerald-700'
                    }`}>
                      {act.type === 'user_registered' ? '👤' : act.type === 'exam_created' ? '📄' : '📝'}
                    </span>
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-bold text-gray-900 truncate">{act.title}</span>
                        <span className="text-[10px] text-gray-400 shrink-0">
                          {new Date(act.timestamp).toLocaleString('vi-VN')}
                        </span>
                      </div>
                      <p className="text-xs text-gray-600 mt-0.5 leading-relaxed">{act.description}</p>
                    </div>
                  </div>
                ))}
                {(!systemInfo?.activityLogs || systemInfo.activityLogs.length === 0) && (
                  <div className="py-8 text-center text-xs text-gray-400">
                    {systemState==='failed'?'Chưa xác nhận được hoạt động':systemState==='loading'?'Đang tải hoạt động...':'Chưa có hoạt động gần đây'}
                  </div>
                )}
              </div>
            </div>
          </div>
        )}
      </main>

      {/* ========================================================== */}
      {/* MODAL 1: ADD USER MODAL */}
      {/* ========================================================== */}
      {addUserModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-xs p-4 animate-in fade-in">
          <div className="w-full max-w-md max-h-[92vh] overflow-y-auto rounded-2xl bg-white p-4 sm:p-6 shadow-2xl border border-gray-200">
            <div className="flex items-center justify-between border-b border-gray-100 pb-3 mb-4">
              <h3 className="text-base font-bold text-gray-900 flex items-center gap-2">
                <UserPlus className="w-5 h-5 text-indigo-600" />
                Thêm tài khoản người dùng mới
              </h3>
              <button
                onClick={closeCreateUser} disabled={createUserBusy}
                className="text-gray-400 hover:text-gray-600 p-1"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleCreateUser}>
              <fieldset disabled={createUserBusy} className="space-y-3.5 min-w-0">
              <div>
                <label className="block text-xs font-bold text-gray-700 mb-1">
                  Họ và tên <span className="text-rose-500">*</span>
                </label>
                <input
                  type="text"
                  required
                  placeholder="Ví dụ: Thầy Trần Quang Huy"
                  value={newUserData.fullName}
                  onChange={(e) => setNewUserData({ ...newUserData, fullName: e.target.value })}
                  className="w-full px-3.5 py-2 bg-slate-50 border border-gray-200 rounded-xl text-xs font-medium focus:bg-white focus:outline-none focus:ring-2 focus:ring-purple-500/20"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-gray-700 mb-1">
                  Số điện thoại đăng nhập <span className="text-rose-500">*</span>
                </label>
                <input
                  type="text"
                  required
                  placeholder="Ví dụ: 0912345678"
                  value={newUserData.phone}
                  onChange={(e) => setNewUserData({ ...newUserData, phone: e.target.value })}
                  className="w-full px-3.5 py-2 bg-slate-50 border border-gray-200 rounded-xl text-xs font-medium focus:bg-white focus:outline-none focus:ring-2 focus:ring-purple-500/20"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-gray-700 mb-1">
                  Địa chỉ Email (tùy chọn)
                </label>
                <input
                  type="email"
                  placeholder="giaovien@truong.edu.vn"
                  value={newUserData.email}
                  onChange={(e) => setNewUserData({ ...newUserData, email: e.target.value })}
                  className="w-full px-3.5 py-2 bg-slate-50 border border-gray-200 rounded-xl text-xs font-medium focus:bg-white focus:outline-none focus:ring-2 focus:ring-purple-500/20"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-gray-700 mb-1">
                  Mật khẩu ban đầu
                </label>
                <input
                  type="password" autoComplete="new-password"
                  required
                  minLength={8}
                  placeholder="Tối thiểu 8 ký tự"
                  value={newUserData.password}
                  onChange={(e) => setNewUserData({ ...newUserData, password: e.target.value })}
                  className="w-full px-3.5 py-2 bg-slate-50 border border-gray-200 rounded-xl text-xs font-medium focus:bg-white focus:outline-none focus:ring-2 focus:ring-purple-500/20"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-gray-700 mb-1">
                  Vai trò phân quyền
                </label>
                <select
                  value={newUserData.role}
                  onChange={(e) => setNewUserData({ ...newUserData, role: e.target.value })}
                  className="w-full px-3.5 py-2 bg-slate-50 border border-gray-200 rounded-xl text-xs font-bold text-gray-800"
                >
                  <option value="USER">Tài khoản thường</option>
                  {user.role === 'OWNER' && <option value="ADMIN">Quản trị viên</option>}
                </select>
              </div>

              {createUserError && <p role="alert" className="text-xs text-rose-700 break-words">{createUserError}</p>}
              <div className="pt-3 flex items-center justify-end gap-2 border-t border-gray-100">
                <button
                  type="button"
                  onClick={closeCreateUser} disabled={createUserBusy}
                  className="px-4 py-2 rounded-xl text-xs font-bold text-gray-600 hover:bg-gray-100 transition"
                >
                  Hủy
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold shadow-md shadow-purple-200 transition"
                >
                  {createUserBusy ? 'Đang tạo...' : 'Tạo người dùng'}
                </button>
              </div>
            </fieldset>
            </form>
          </div>
        </div>
      )}

      {/* ========================================================== */}
      {/* MODAL 2: RESET PASSWORD MODAL */}
      {/* ========================================================== */}
      {recoveryTarget && <OwnerRecoveryDialog target={recoveryTarget} request={adminFetch} confirmDownload={()=>confirmExportActor(true)} onClose={() => setRecoveryTarget(null)} />}
      {resetPassModalOpen && targetUserForPass && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-xs p-4 animate-in fade-in">
          <div className="w-full max-w-sm max-h-[92vh] overflow-y-auto rounded-2xl bg-white p-4 sm:p-6 shadow-2xl border border-gray-200">
            <div className="flex items-center justify-between border-b border-gray-100 pb-3 mb-4">
              <h3 className="text-base font-bold text-gray-900 flex items-center gap-2">
                <KeyRound className="w-5 h-5 text-indigo-600" />
                Đặt lại mật khẩu
              </h3>
              <button
                onClick={() => setResetPassModalOpen(false)}
                className="text-gray-400 hover:text-gray-600 p-1"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleResetPassword} className="space-y-4">
              {userResetError&&<p role="alert" className="rounded-xl bg-rose-50 p-2 text-xs text-rose-800">{userResetError}</p>}
              <div className="p-3 bg-slate-50 border border-slate-200 rounded-xl text-xs">
                <div className="font-bold text-gray-900">{targetUserForPass.fullName}</div>
                <div className="text-gray-500 font-mono mt-0.5">{targetUserForPass.phone}</div>
              </div>

              <div>
                <label className="block text-xs font-bold text-gray-700 mb-1">
                  Mật khẩu mới <span className="text-rose-500">*</span>
                </label>
                <input
                  type="password" autoComplete="new-password"
                  required
                  minLength={8} placeholder="Tối thiểu 8 ký tự"
                  value={newPasswordInput}
                  onChange={(e) => setNewPasswordInput(e.target.value)}
                  className="w-full px-3.5 py-2 bg-slate-50 border border-gray-200 rounded-xl text-xs font-medium focus:bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
                />
              </div>

              <div className="pt-2 flex items-center justify-end gap-2 border-t border-gray-100">
                <button
                  type="button"
                  onClick={() => setResetPassModalOpen(false)}
                  className="px-4 py-2 rounded-xl text-xs font-bold text-gray-600 hover:bg-gray-100 transition"
                >
                  Hủy
                </button>
                <button
                  type="submit" disabled={userMutationBusy}
                  className="px-5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold shadow-md shadow-indigo-100 transition"
                >
                  Xác nhận đặt lại
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ========================================================== */}
      {/* MODAL 3: EDIT USER MODAL */}
      {/* ========================================================== */}
      {editUserModalOpen && targetUserForEdit && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-xs p-4 animate-in fade-in">
          <div className="w-full max-w-md max-h-[92vh] overflow-y-auto rounded-2xl bg-white p-4 sm:p-6 shadow-2xl border border-gray-200">
            <div className="flex items-center justify-between border-b border-gray-100 pb-3 mb-4">
              <h3 className="text-base font-bold text-gray-900 flex items-center gap-2">
                <Edit3 className="w-5 h-5 text-blue-600" />
                Chỉnh sửa thông tin tài khoản
              </h3>
              <button
                onClick={() => setEditUserModalOpen(false)}
                className="text-gray-400 hover:text-gray-600 p-1"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleEditUser} className="space-y-3.5">
              {userEditError&&<p role="alert" className="rounded-xl bg-rose-50 p-2 text-xs text-rose-800">{userEditError}</p>}
              <div>
                <label className="block text-xs font-bold text-gray-700 mb-1">
                  Họ và tên <span className="text-rose-500">*</span>
                </label>
                <input
                  type="text"
                  required
                  aria-label="Họ và tên" value={targetUserForEdit.fullName}
                  onChange={(e) => setTargetUserForEdit({ ...targetUserForEdit, fullName: e.target.value })}
                  className="w-full px-3.5 py-2 bg-slate-50 border border-gray-200 rounded-xl text-xs font-medium focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-500/20"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-gray-700 mb-1">
                  Số điện thoại đăng nhập
                </label>
                <input
                  type="text"
                  required
                  aria-label="Số điện thoại đăng nhập" value={targetUserForEdit.phone}
                  onChange={(e) => setTargetUserForEdit({ ...targetUserForEdit, phone: e.target.value })}
                  className="w-full px-3.5 py-2 bg-slate-50 border border-gray-200 rounded-xl text-xs font-medium focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-500/20"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-gray-700 mb-1">
                  Địa chỉ Email
                </label>
                <input
                  type="email"
                  aria-label="Địa chỉ Email" value={targetUserForEdit.email || ''}
                  onChange={(e) => setTargetUserForEdit({ ...targetUserForEdit, email: e.target.value })}
                  className="w-full px-3.5 py-2 bg-slate-50 border border-gray-200 rounded-xl text-xs font-medium focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-500/20"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-gray-700 mb-1">
                  Vai trò
                </label>
                <select
                  aria-label="Vai trò" value={targetUserForEdit.role}
                  disabled={user?.role !== 'OWNER'}
                  onChange={(e) => setTargetUserForEdit({ ...targetUserForEdit, role: e.target.value })}
                  className="w-full px-3.5 py-2 bg-slate-50 border border-gray-200 rounded-xl text-xs font-bold text-gray-800"
                >
                  <option value="USER">Tài khoản thường</option>
                  <option value="ADMIN">ADMIN (Quản trị viên)</option>
                </select>
              </div>

              <div className="pt-3 flex items-center justify-end gap-2 border-t border-gray-100">
                <button
                  type="button"
                  onClick={() => setEditUserModalOpen(false)}
                  className="px-4 py-2 rounded-xl text-xs font-bold text-gray-600 hover:bg-gray-100 transition"
                >
                  Hủy
                </button>
                <button
                  type="submit" disabled={userMutationBusy}
                  className="px-5 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold shadow-md shadow-blue-200 transition"
                >
                  Lưu thay đổi
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ========================================================== */}
      {/* MODAL 4: EXAM DETAIL MODAL */}
      {/* ========================================================== */}
      {examDetailModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-xs p-4 animate-in fade-in">
          <div className="w-full max-w-3xl max-h-[90vh] flex flex-col rounded-2xl bg-white shadow-2xl border border-gray-200 overflow-hidden">
            <div className="flex items-center justify-between border-b border-gray-200 px-4 sm:px-6 py-3 sm:py-4 bg-slate-50">
              <div>
                <h3 className="text-base font-bold text-gray-900 flex items-center gap-2">
                  <FileText className="w-5 h-5 text-indigo-600 shrink-0" />
                  Chi tiết đề thi & Đáp án chuẩn (Admin View)
                </h3>
                <p className="text-xs text-gray-500 mt-0.5">
                  Mã đề: <code className="font-mono text-indigo-600">{examCode(selectedExamDetail?.id)}</code>
                </p>
              </div>
              <button
                onClick={() => setExamDetailModalOpen(false)}
                className="text-gray-400 hover:text-gray-600 p-1"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-4 sm:p-6 space-y-5">
              {loadingExamDetail ? (
                <div className="py-12 flex justify-center">
                  <div className="w-8 h-8 border-4 border-indigo-600 border-t-transparent rounded-full animate-spin" />
                </div>
              ) : selectedExamDetail ? (
                <>
                  {/* Summary Box */}
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 p-4 bg-slate-50 border border-slate-200 rounded-xl text-xs">
                    <div>
                      <span className="text-gray-400 font-semibold block">Thời lượng:</span>
                      <span className="font-bold text-gray-800">{selectedExamDetail.durationMinutes} phút</span>
                    </div>
                    <div>
                      <span className="text-gray-400 font-semibold block">Số câu hỏi:</span>
                      <span className="font-bold text-gray-800">{selectedExamDetail.questions?.length || 0} câu</span>
                    </div>
                    <div>
                      <span className="text-gray-400 font-semibold block">Trạng thái:</span>
                      <span className={`font-bold ${selectedExamDetail.isPublic ? 'text-emerald-600' : 'text-amber-600'}`}>
                        {selectedExamDetail.isPublic ? 'Công khai' : 'Riêng tư'}
                      </span>
                    </div>
                    <div>
                      <span className="text-gray-400 font-semibold block">Chống gian lận:</span>
                      <span className={`font-bold ${selectedExamDetail.settings?.enableProctoring ? 'text-rose-600' : 'text-slate-600'}`}>
                        {selectedExamDetail.settings?.enableProctoring ? 'Bật (Giám sát)' : 'Tắt'}
                      </span>
                    </div>
                  </div>

                  {/* Questions List */}
                  <div className="space-y-4">
                    <h4 className="text-sm font-bold text-gray-900">
                      Danh sách câu hỏi & Đáp án:
                    </h4>
                    {selectedExamDetail.questions?.map((q: any, idx: number) => (
                      <div key={q.id || idx} className="p-4 rounded-xl border border-gray-200 bg-white space-y-2">
                        <div className="flex items-start justify-between gap-2">
                          <span className="text-xs font-bold text-indigo-700 bg-indigo-50 px-2 py-0.5 rounded">
                            Câu {idx + 1} ({q.type === 'multiple_choice' ? 'Trắc nghiệm' : q.type === 'true_false' ? 'Đúng/Sai' : 'Tự luận/Khác'})
                          </span>
                          <span className="text-xs font-semibold text-gray-500">{q.score || 1} điểm</span>
                        </div>
                        <p className="text-xs font-medium text-gray-900 leading-relaxed">{q.content}</p>

                        {/* Options if MC */}
                        {q.options && q.options.length > 0 && (
                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-1">
                            {q.options.map((opt: any) => (
                              <div
                                key={opt.key}
                                className={`p-2 rounded-lg text-xs font-medium border flex items-center gap-2 ${
                                  opt.key === q.correctAnswer
                                    ? 'bg-emerald-50 border-emerald-300 text-emerald-900 font-bold'
                                    : 'bg-slate-50 border-gray-200 text-gray-700'
                                }`}
                              >
                                <span className="font-bold">{opt.key}.</span>
                                <span>{opt.content}</span>
                                {opt.key === q.correctAnswer && (
                                  <span className="ml-auto text-[10px] text-emerald-700 font-bold">ĐÁP ÁN</span>
                                )}
                              </div>
                            ))}
                          </div>
                        )}

                        {/* Subitems if True/False */}
                        {q.subItems && q.subItems.length > 0 && (
                          <div className="space-y-1.5 pt-1">
                            {q.subItems.map((sub: any) => (
                              <div key={sub.key} className="p-2 rounded-lg bg-slate-50 border border-gray-200 text-xs flex items-center justify-between">
                                <span className="font-medium text-gray-800">{sub.key}) {sub.content}</span>
                                <span className={`px-2 py-0.5 rounded text-[10px] font-bold ${
                                  sub.correctAnswer ? 'bg-emerald-100 text-emerald-800' : 'bg-rose-100 text-rose-800'
                                }`}>
                                  {sub.correctAnswer ? 'ĐÚNG' : 'SAI'}
                                </span>
                              </div>
                            ))}
                          </div>
                        )}

                        {/* Explanation */}
                        {q.explanation && (
                          <div className="p-2.5 rounded-lg bg-amber-50/70 border border-amber-200 text-[11px] text-amber-900 mt-2">
                            <span className="font-bold">Lời giải: </span>{q.explanation}
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                </>
              ) : null}
            </div>

            <div className="p-4 bg-slate-50 border-t border-gray-200 flex items-center justify-between">
              {selectedExamDetail && (
                <Link
                  href={`/teacher/edit/${selectedExamDetail.id}`}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold transition shadow-sm shadow-purple-200"
                >
                  <Edit3 className="w-3.5 h-3.5" />
                  <span>Mở Trình Soạn Thảo Đề Chi Tiết</span>
                </Link>
              )}
              <button
                onClick={() => setExamDetailModalOpen(false)}
                className="px-5 py-2 rounded-xl bg-slate-800 text-white text-xs font-bold hover:bg-slate-900 transition ml-auto"
              >
                Đóng
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ========================================================== */}
      {/* MODAL 5: SUBMISSION DETAIL MODAL */}
      {/* ========================================================== */}
      {subDetailModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-xs p-4 animate-in fade-in">
          <div className="w-full max-w-2xl max-h-[90vh] flex flex-col rounded-2xl bg-white shadow-2xl border border-gray-200 overflow-hidden">
            <div className="flex items-center justify-between border-b border-gray-200 px-4 sm:px-6 py-3 sm:py-4 bg-slate-50">
              <div>
                <h3 className="text-base font-bold text-gray-900 flex items-center gap-2">
                  <CheckSquare className="w-5 h-5 text-emerald-600 shrink-0" />
                  Chi tiết bài làm & Nhật ký giám sát (Admin View)
                </h3>
                <p className="text-xs text-gray-500 mt-0.5">
                  {submissionCode(selectedSubDetail?.submission?.id)} · Thí sinh: <span className="font-bold text-gray-800">{selectedSubDetail?.submission?.studentName}</span>
                </p>
              </div>
              <button
                onClick={() => setSubDetailModalOpen(false)}
                className="text-gray-400 hover:text-gray-600 p-1"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-4 sm:p-6 space-y-5">
              {loadingSubDetail ? (
                <div className="py-12 flex justify-center">
                  <div className="w-8 h-8 border-4 border-emerald-600 border-t-transparent rounded-full animate-spin" />
                </div>
              ) : selectedSubDetail ? (
                <>
                  {/* Summary Score Card */}
                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 p-4 bg-slate-50 border border-slate-200 rounded-xl text-xs">
                    <div>
                      <span className="text-gray-400 font-semibold block">Điểm số:</span>
                      <span className="text-lg font-black text-emerald-600">
                        {selectedSubDetail.submission?.score} / {selectedSubDetail.submission?.totalScore} đ
                      </span>
                    </div>
                    <div>
                      <span className="text-gray-400 font-semibold block">Số điện thoại:</span>
                      <span className="font-bold text-gray-800 font-mono">
                        {selectedSubDetail.submission?.studentPhone || '—'}
                      </span>
                    </div>
                    <div>
                      <span className="text-gray-400 font-semibold block">Thời gian nộp:</span>
                      <span className="font-bold text-gray-800">
                        {new Date(selectedSubDetail.submission?.submittedAt).toLocaleString('vi-VN')}
                      </span>
                    </div>
                  </div>

                  {selectedSubDetail.submission?.answersUnavailable && <p role="alert" className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">Chưa đọc được dữ liệu câu trả lời đã lưu. Điểm đã ghi nhận không thay đổi.</p>}
                  {/* Proctoring Timeline */}
                  <div className="p-4 rounded-xl border border-gray-200 bg-white space-y-3">
                    <h4 className="text-xs font-bold uppercase tracking-wider text-gray-700 flex items-center justify-between">
                      <span className="flex items-center gap-1.5">
                        <ShieldAlert className="w-4 h-4 text-rose-600" />
                        Nhật ký giám sát thi cử
                      </span>
                      <span className="text-[11px] font-bold text-rose-600">
                        Tổng vi phạm rời màn hình: {selectedSubDetail.submission?.proctoringReport?.outScreenCount || 0} lần
                      </span>
                    </h4>

                    {selectedSubDetail.submission?.proctoringReport?.telemetryIncomplete && <p className="text-xs text-amber-700">Nhật ký giám sát không đầy đủ; điểm và bài làm vẫn được giữ.</p>}
                    {selectedSubDetail.submission?.proctoringReport?.events?.length > 0 ? (
                      <div className="space-y-2 pt-1 max-h-48 overflow-y-auto">
                        {selectedSubDetail.submission.proctoringReport.events.map((evt: any, i: number) => (
                          <div key={i} className="p-2.5 rounded-lg bg-rose-50 border border-rose-200 text-xs text-rose-900 flex items-center justify-between">
                            <span>{evt.details || 'Rời màn hình làm bài'}</span>
                            <span className="font-mono text-[10px] text-rose-600">
                              {evt.timestamp ? new Date(evt.timestamp).toLocaleTimeString('vi-VN') : ''}
                            </span>
                          </div>
                        ))}
                      </div>
                    ) : (
                      <p className="text-xs text-emerald-600 font-semibold flex items-center gap-1.5">
                        <CheckCircle2 className="w-4 h-4" />
                        {selectedSubDetail.submission?.proctoringReport?.telemetryIncomplete ? 'Không có nhật ký sự kiện đầy đủ.' : 'Không có cảnh báo trong nhật ký do thiết bị gửi.'}
                      </p>
                    )}
                  </div>
                </>
              ) : null}
            </div>

            <div className="p-4 bg-slate-50 border-t border-gray-200 flex justify-end">
              <button
                onClick={() => setSubDetailModalOpen(false)}
                className="px-5 py-2 rounded-xl bg-slate-800 text-white text-xs font-bold hover:bg-slate-900 transition"
              >
                Đóng
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ========================================================== */}
      {/* MODAL 6: QUICK EDIT EXAM MODAL */}
      {/* ========================================================== */}
      {quickEditModalOpen && targetExamForEdit && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-xs p-4 animate-in fade-in">
          <div role="dialog" aria-modal="true" aria-label="Sửa nhanh thông tin đề thi" className="w-full max-w-lg max-h-[92vh] overflow-y-auto rounded-2xl bg-white shadow-2xl border border-gray-200">
            <div className="flex items-center justify-between border-b border-gray-200 px-6 py-4 bg-slate-50">
              <h3 className="text-base font-bold text-gray-900 flex items-center gap-2">
                <Sliders className="w-5 h-5 text-indigo-600" />
                Sửa Nhanh Thông Tin Đề Thi
              </h3>
              <button
                onClick={() => setQuickEditModalOpen(false)}
                className="text-gray-400 hover:text-gray-600 p-1"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-6 space-y-4">
              {quickEditError&&<p role="alert" className="mb-3 rounded-xl bg-rose-50 p-3 text-xs text-rose-800">{quickEditError}</p>}
              <div>
                <label htmlFor="quick-exam-title" className="block text-xs font-bold text-gray-700 mb-1">Tiêu đề đề thi</label>
                <input
                  type="text" id="quick-exam-title"
                  value={quickTitle}
                  onChange={(e) => setQuickTitle(e.target.value)}
                  className="w-full px-3.5 py-2 bg-slate-50 border border-gray-200 rounded-xl text-xs font-semibold focus:bg-white focus:outline-none focus:ring-2 focus:ring-purple-500/20"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label htmlFor="quick-exam-duration" className="block text-xs font-bold text-gray-700 mb-1">Thời gian làm bài (phút)</label>
                  <input
                    type="number" id="quick-exam-duration"
                    min="1" max="300" step="1"
                    value={quickDuration}
                    onChange={(e) => setQuickDuration(Number(e.target.value))}
                    className="w-full px-3.5 py-2 bg-slate-50 border border-gray-200 rounded-xl text-xs font-medium focus:bg-white focus:outline-none focus:ring-2 focus:ring-purple-500/20"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold text-gray-700 mb-1">Trạng thái công khai</label>
                  <select
                    value={quickIsPublic ? 'public' : 'private'}
                    onChange={(e) => setQuickIsPublic(e.target.value === 'public')}
                    className="w-full px-3.5 py-2 bg-slate-50 border border-gray-200 rounded-xl text-xs font-medium focus:outline-none"
                  >
                    <option value="public">Công khai</option>
                    <option value="private">Riêng tư</option>
                  </select>
                </div>
              </div>

              {/* Author Reassignment */}
              <div>
                <label className="block text-xs font-bold text-gray-700 mb-1">
                  Chuyển quyền tác giả / Người sở hữu đề
                </label>
                <select
                  value={quickAuthorId}
                  onChange={(e) => setQuickAuthorId(e.target.value)}
                  className="w-full px-3.5 py-2 bg-slate-50 border border-gray-200 rounded-xl text-xs font-medium focus:outline-none"
                >
                  <option value="">Giữ nguyên tác giả hiện tại</option>
                  {loadedUsers.map((u) => (
                    <option key={u.id} value={u.id}>
                      {u.fullName} ({u.phone}) - {u.role}
                    </option>
                  ))}
                </select>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-gray-700 mb-1">Mật khẩu PIN đề (nếu có)</label>
                  <input
                    type="password" autoComplete="new-password"
                    placeholder={hasPin && !removePin ? 'Đã đặt PIN · Trống để giữ' : 'Nhập PIN mới'}
                    value={quickPassword}
                    onChange={(e) => {setRemovePin(false);setQuickPassword(e.target.value)}}
                    className="w-full px-3.5 py-2 bg-slate-50 border border-gray-200 rounded-xl text-xs font-medium focus:bg-white focus:outline-none"
                  />
                  {hasPin && <label className="mt-2 flex gap-2 text-xs"><input type="checkbox" checked={removePin} onChange={e=>{setQuickPassword('');setRemovePin(e.target.checked)}}/> Bỏ PIN khi lưu</label>}
                </div>

                <div>
                  <label className="block text-xs font-bold text-gray-700 mb-1">Giới hạn vi phạm tab</label>
                  <select
                    value={quickMaxViolations}
                    onChange={(e) => setQuickMaxViolations(Number(e.target.value))}
                    className="w-full px-3.5 py-2 bg-slate-50 border border-gray-200 rounded-xl text-xs font-medium focus:outline-none"
                  >
                    <option value={1}>1 lần (Nghiêm ngặt)</option>
                    <option value={3}>3 lần (Tiêu chuẩn Zenox Exam)</option>
                    <option value={5}>5 lần (Linh hoạt)</option>
                    <option value={0}>Không thu bài</option>
                  </select>
                </div>
              </div>

              <div className="pt-2">
                <Link
                  href={`/teacher/edit/${targetExamForEdit.id}`}
                  className="text-xs font-bold text-indigo-600 hover:text-indigo-800 hover:underline flex items-center gap-1"
                >
                  <Edit3 className="w-3.5 h-3.5" />
                  <span>Chỉnh sửa toàn bộ câu hỏi và đáp án bằng Trình soạn thảo chuyên sâu &rarr;</span>
                </Link>
              </div>
            </div>

            <div className="p-4 bg-slate-50 border-t border-gray-200 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setQuickEditModalOpen(false)}
                className="px-4 py-2 rounded-xl border border-gray-200 bg-white text-xs font-semibold text-gray-700 hover:bg-gray-50"
              >
                Hủy
              </button>
              <button
                type="button"
                disabled={isSavingQuickEdit}
                onClick={handleSaveQuickEdit}
                className="px-4 py-2 rounded-xl bg-indigo-600 text-white text-xs font-bold hover:bg-indigo-700 transition flex items-center gap-1.5"
              >
                {isSavingQuickEdit ? 'Đang lưu...' : 'Lưu thay đổi'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ========================================================== */}
      {/* MODAL 7: EXAM ANALYTICS & DIFFICULTY MODAL */}
      {/* ========================================================== */}
      {analyticsModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-xs p-4 animate-in fade-in">
          <div className="w-full max-w-3xl max-h-[90vh] flex flex-col rounded-2xl bg-white shadow-2xl border border-gray-200 overflow-hidden">
            <div className="flex items-center justify-between border-b border-gray-200 px-4 sm:px-6 py-3 sm:py-4 bg-slate-50">
              <div>
                <h3 className="text-base font-bold text-gray-900 flex items-center gap-2">
                  <BarChart3 className="w-5 h-5 text-amber-600 shrink-0" />
                  Phân Tích Phổ Điểm & Độ Khó Câu Hỏi
                </h3>
                <p className="text-xs text-gray-500 mt-0.5 max-w-lg truncate">
                  Đề thi: <span className="font-bold text-gray-800">{targetExamForAnalytics?.title}</span>
                </p>
              </div>
              <button
                onClick={() => setAnalyticsModalOpen(false)}
                className="text-gray-400 hover:text-gray-600 p-1"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-4 sm:p-6 space-y-6">
              {loadingAnalytics ? (
                <div className="py-16 flex flex-col items-center justify-center gap-3">
                  <div className="w-9 h-9 border-4 border-amber-600 border-t-transparent rounded-full animate-spin" />
                  <span className="text-xs font-semibold text-gray-500">Đang tổng hợp dữ liệu phổ điểm...</span>
                </div>
              ) : analyticsData ? (
                <>
                  {/* Metric Overview Cards */}
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                    <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 text-center">
                      <span className="text-[11px] font-bold uppercase tracking-wider text-gray-400 block">Số lượt nộp bài</span>
                      <span className="text-2xl font-black text-indigo-900 mt-1 block">{analyticsData.totalSubmissions}</span>
                    </div>
                    <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 text-center">
                      <span className="text-[11px] font-bold uppercase tracking-wider text-gray-400 block">Điểm TB (thang 10)</span>
                      <span className="text-2xl font-black text-indigo-600 mt-1 block">{analyticsData.averageScore ?? '—'}</span>
                    </div>
                    <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 text-center">
                      <span className="text-[11px] font-bold uppercase tracking-wider text-gray-400 block">Điểm cao nhất (thang 10)</span>
                      <span className="text-2xl font-black text-emerald-600 mt-1 block">{analyticsData.highestScore ?? '—'}</span>
                    </div>
                    <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 text-center">
                      <span className="text-[11px] font-bold uppercase tracking-wider text-gray-400 block">Điểm thấp nhất (thang 10)</span>
                      <span className="text-2xl font-black text-rose-600 mt-1 block">{analyticsData.lowestScore ?? '—'}</span>
                    </div>
                  </div>

                  {analyticsData.invalidScoreCount>0 && <p role="status" className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900">{analyticsData.invalidScoreCount} lượt có điểm/thang điểm không xác minh được, không tính vào phổ điểm.</p>}
                  {analyticsData.unreadableAnswerCount>0 && <p role="status" className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900">{analyticsData.unreadableAnswerCount} lượt có dữ liệu câu trả lời không đọc được, không tính vào tỷ lệ đúng. Điểm đã ghi nhận không thay đổi.</p>}
                  {analyticsData.incompatibleAnswerCount>0 && <p role="status" className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900">{analyticsData.incompatibleAnswerCount} lượt có câu trả lời không khớp cấu trúc đề hiện tại, không tính vào tỷ lệ đúng. Điểm đã ghi nhận không thay đổi.</p>}
                  {/* Score Distribution Histogram */}
                  <div className="rounded-xl border border-gray-200 bg-white p-4 space-y-3">
                    <h4 className="text-xs font-bold uppercase tracking-wider text-gray-700 flex items-center justify-between">
                      <span>Phân bố phổ điểm (Histogram)</span>
                      <span className="text-[11px] font-normal text-gray-400">Thang điểm 10 · {analyticsData.scoreSampleCount} lượt hợp lệ</span>
                    </h4>

                    <div className="space-y-2 pt-1">
                      {[
                        { label: '8.0 - 10.0 đ (Giỏi / Xuất sắc)', key: '8-10', color: 'bg-emerald-500' },
                        { label: '6.0 - 7.9 đ (Khá)', key: '6-8', color: 'bg-indigo-500' },
                        { label: '4.0 - 5.9 đ (Trung bình)', key: '4-6', color: 'bg-amber-500' },
                        { label: '2.0 - 3.9 đ (Yếu)', key: '2-4', color: 'bg-orange-500' },
                        { label: '0.0 - 1.9 đ (Kém)', key: '0-2', color: 'bg-rose-500' },
                      ].map((bar) => {
                        const count = analyticsData.scoreDistribution?.[bar.key] || 0;
                        const pct = analyticsData.scoreSampleCount > 0
                          ? Math.round((count / analyticsData.scoreSampleCount) * 100)
                          : 0;

                        return (
                          <div key={bar.key} className="space-y-1">
                            <div className="flex items-center justify-between text-xs font-semibold text-gray-700">
                              <span>{bar.label}</span>
                              <span className="font-mono text-gray-500">{count} bài ({pct}%)</span>
                            </div>
                            <div className="h-2.5 w-full bg-slate-100 rounded-full overflow-hidden">
                              <div
                                className={`h-full rounded-full transition-all duration-500 ${bar.color}`}
                                style={{ width: `${pct}%` }}
                              />
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>

                  {/* Question Accuracy & Difficulty */}
                  <div className="rounded-xl border border-gray-200 bg-white p-4 space-y-3">
                    <h4 className="text-xs font-bold uppercase tracking-wider text-gray-700">
                      Độ khó & Tỷ lệ làm đúng từng câu hỏi
                    </h4>

                    <div className="overflow-x-auto">
                      <table className="w-full text-left text-xs">
                        <thead className="bg-slate-50 text-gray-600 font-bold uppercase border-b border-gray-200">
                          <tr>
                            <th className="px-3 py-2">Câu</th>
                            <th className="px-3 py-2">Nội dung tóm tắt</th>
                            <th className="px-3 py-2 text-center">Làm đúng</th>
                            <th className="px-3 py-2 text-center">Tỷ lệ đúng</th>
                            <th className="px-3 py-2 text-right">Đánh giá độ khó</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-gray-100 font-medium">
                          {analyticsData.questionStats?.map((qs: any) => (
                            <tr key={qs.questionId} className="hover:bg-slate-50/60">
                              <td className="px-3 py-2 font-bold text-gray-900">Câu {qs.displayNumber}</td>
                              <td className="px-3 py-2 max-w-xs truncate text-gray-600">{qs.content}</td>
                              <td className="px-3 py-2 text-center text-emerald-700 font-semibold">{qs.correctCount} / {analyticsData.answersSampleCount}</td>
                              <td className="px-3 py-2 text-center">
                                <span className="font-bold">{qs.accuracy===null ? "—" : qs.accuracy+"%"}</span>
                              </td>
                              <td className="px-3 py-2 text-right">
                                {qs.accuracy===null ? <span className="text-gray-400">Chưa có dữ liệu</span> : qs.isDifficult ? (
                                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-rose-100 text-rose-800 border border-rose-200">
                                    <AlertTriangle className="w-3 h-3" />
                                    Câu khó / Tỷ lệ sai cao
                                  </span>
                                ) : qs.accuracy >= 80 ? (
                                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-100 text-emerald-800">
                                    Câu cơ bản
                                  </span>
                                ) : (
                                  <span className="text-gray-400">Vừa phải</span>
                                )}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>
                </>
              ) : null}
            </div>

            <div className="p-4 bg-slate-50 border-t border-gray-200 flex justify-end">
              <button
                onClick={() => setAnalyticsModalOpen(false)}
                className="px-5 py-2 rounded-xl bg-slate-800 text-white text-xs font-bold hover:bg-slate-900 transition"
              >
                Đóng
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ========================================================== */}
      {/* MODAL 9: GLOBAL OMNIBAR SEARCH MODAL (Ctrl + K)           */}
      {/* ========================================================== */}
      {omnibarOpen && (
        <div
          className="fixed inset-0 z-50 flex items-start justify-center bg-black/50 backdrop-blur-xs p-4 sm:pt-20 animate-in fade-in"
          onClick={() => setOmnibarOpen(false)}
        >
          <div
            className="w-full max-w-2xl rounded-2xl bg-white shadow-2xl border border-gray-200 overflow-hidden animate-in zoom-in-95 duration-150"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Search Input Bar */}
            <div className="flex items-center gap-3 px-4 py-3.5 border-b border-gray-200 bg-slate-50/70">
              <Search className="h-5 w-5 text-indigo-600 shrink-0" />
              <input
                type="text"
                autoFocus
                value={omnibarQuery}
                onChange={(e) => setOmnibarQuery(e.target.value)}
                placeholder="Tìm kiếm người dùng, đề thi, bài nộp (gõ để tìm tức thì)..."
                className="flex-1 bg-transparent text-sm font-semibold text-gray-900 placeholder:text-gray-400 focus:outline-none"
              />
              {omnibarQuery && (
                <button
                  type="button"
                  onClick={() => setOmnibarQuery('')}
                  className="text-gray-400 hover:text-gray-600 text-xs font-bold p-1 rounded-md"
                >
                  Xóa
                </button>
              )}
              <kbd className="hidden sm:inline-flex items-center rounded-md bg-white px-2 py-1 text-[10px] font-bold text-gray-500 border border-gray-200 shadow-2xs">
                ESC để đóng
              </kbd>
              <button
                type="button"
                onClick={() => setOmnibarOpen(false)}
                className="text-gray-400 hover:text-gray-600 p-1"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            {/* Results Area */}
            <div className="max-h-[60vh] overflow-y-auto p-3 space-y-4 text-xs divide-y divide-gray-100">
              {omnibarQuery.trim() === '' ? (
                <div className="py-8 text-center text-gray-400 space-y-2">
                  <p className="font-semibold text-gray-600 text-xs">
                    Gõ từ khóa để tra cứu tức thời người dùng, đề thi hoặc bài làm
                  </p>
                  <p className="text-[11px] text-gray-400">
                    Gợi ý: Tìm theo tên học sinh, số điện thoại, tiêu đề đề thi hoặc mã đề
                  </p>
                </div>
              ) : omnibarResults.total === 0 ? (
                <div className="py-8 text-center text-gray-500">
                  <p className="font-bold text-sm text-gray-700">Không tìm thấy kết quả nào</p>
                  <p className="text-xs text-gray-400 mt-1">
                    Không có người dùng, đề thi hay bài nộp nào khớp với từ khóa "{omnibarQuery}"
                  </p>
                </div>
              ) : (
                <>
                  {/* Category: Users */}
                  {omnibarResults.users.length > 0 && (
                    <div className="pt-2">
                      <div className="text-[11px] font-black uppercase text-indigo-700 tracking-wider mb-2 px-2 flex items-center gap-1.5">
                        <Users className="h-3.5 w-3.5" />
                        <span>Người dùng ({omnibarResults.users.length})</span>
                      </div>
                      <div className="space-y-1">
                        {omnibarResults.users.map((u) => (
                          <div
                            key={u.id}
                            onClick={() => {
                              setUserEditError('');setTargetUserForEdit(u);
                              setEditUserModalOpen(true);
                              setOmnibarOpen(false);
                            }}
                            className="flex items-center justify-between p-2.5 rounded-xl hover:bg-indigo-50 transition cursor-pointer group"
                          >
                            <div className="flex items-center gap-2.5">
                              <div className="flex h-7 w-7 items-center justify-center rounded-lg bg-indigo-100 text-indigo-700 font-bold text-xs uppercase">
                                {u.fullName?.charAt(0) || 'U'}
                              </div>
                              <div>
                                <span className="font-bold text-gray-900 group-hover:text-indigo-700 block">
                                  {u.fullName}
                                </span>
                                <span className="text-[11px] text-gray-500 font-mono">
                                  {u.phone} {u.email ? `• ${u.email}` : ''}
                                </span>
                              </div>
                            </div>
                            <span className="rounded-md bg-indigo-100 px-2 py-0.5 text-[10px] font-bold text-indigo-700">
                              {u.role === 'ADMIN' ? 'Quản trị' : u.role === 'OWNER' ? 'Chủ sở hữu' : 'Tài khoản thường'}
                            </span>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  {/* Category: Exams */}
                  {omnibarResults.exams.length > 0 && (
                    <div className="pt-3">
                      <div className="text-[11px] font-black uppercase text-indigo-700 tracking-wider mb-2 px-2 flex items-center gap-1.5">
                        <FileText className="h-3.5 w-3.5" />
                        <span>Đề thi ({omnibarResults.exams.length})</span>
                      </div>
                      <div className="space-y-1">
                        {omnibarResults.exams.map((e) => (
                          <div
                            key={e.id}
                            onClick={() => {
                              handleOpenExamDetail(e.id);
                              setOmnibarOpen(false);
                            }}
                            className="flex items-center justify-between p-2.5 rounded-xl hover:bg-indigo-50 transition cursor-pointer group"
                          >
                            <div className="min-w-0 pr-2">
                              <span className="font-bold text-gray-900 group-hover:text-indigo-700 block truncate">
                                {e.title}
                              </span>
                              <span className="text-[11px] text-gray-400 font-mono">
                                Mã: {examCode(e.id)} • Tác giả: {e.author?.fullName || 'Ẩn danh'}
                              </span>
                            </div>
                            <span className="text-[11px] text-indigo-600 font-bold group-hover:underline shrink-0">
                              Xem chi tiết →
                            </span>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  {/* Category: Submissions */}
                  {omnibarResults.submissions.length > 0 && (
                    <div className="pt-3">
                      <div className="text-[11px] font-black uppercase text-emerald-700 tracking-wider mb-2 px-2 flex items-center gap-1.5">
                        <CheckSquare className="h-3.5 w-3.5" />
                        <span>Bài nộp ({omnibarResults.submissions.length})</span>
                      </div>
                      <div className="space-y-1">
                        {omnibarResults.submissions.map((s) => (
                          <div
                            key={s.id}
                            onClick={() => {
                              handleOpenSubDetail(s.id);
                              setOmnibarOpen(false);
                            }}
                            className="flex items-center justify-between p-2.5 rounded-xl hover:bg-emerald-50 transition cursor-pointer group"
                          >
                            <div className="min-w-0 pr-2">
                              <span className="font-bold text-gray-900 group-hover:text-emerald-700 block">
                                {s.studentName} <small className="font-mono text-indigo-700">{submissionCode(s.id)}</small>
                              </span>
                              <span className="text-[11px] text-gray-500 truncate block">
                                Đề: {s.exam?.title || 'Đề thi'}
                              </span>
                            </div>
                            <div className="text-right shrink-0">
                              <span className="font-bold text-emerald-700 text-sm">{s.score}</span>
                              <span className="text-gray-400 text-[10px]"> / {s.totalScore || 10} đ</span>
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </>
              )}
            </div>
          </div>
        </div>
      )}

    </div>
  );
}
