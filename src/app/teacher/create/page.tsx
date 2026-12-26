'use client';
import {SessionRetryNotice} from '@/components/SessionRetryNotice';
import {teacherCreateDraftKey,serializeTeacherCreateDraft,readTeacherCreateDraft,hasTeacherCreateDraft,type TeacherCreateDraft} from '@/utils/teacherCreateDraft';
import {publishReceiptKey,readPublishReceipt,serializePublishReceipt,matchesPublishReceipt,type PublishIdentity} from '@/utils/publishReceipt';

import React, { useState, useMemo, useRef, useEffect, useLayoutEffect } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { parseExamText } from '../../../parser/examParser';
import { extractTextAndImagesFromDocx } from '../../../parser/wordExtractor';
import { cleanPdfExamText, normalizePdfInlineChoices, extractTextFromPdf } from '../../../parser/pdfExtractor';
import { ExamQuestionReview } from '../../../components/ExamQuestionReview';
import { startQuestionHistory, recordQuestionEdit, undoQuestionEdit, redoQuestionEdit, type QuestionHistory } from '../../../utils/questionHistory';
import { reviewExamQuestions } from '../../../utils/examReview';
import { ShareExamModal } from '../../../components/ShareExamModal';
import { ExamSettingsModal } from '../../../components/ExamSettingsModal';
import { Navbar } from '../../../components/Navbar';
import { useAuth } from '@/context/AuthContext';
import { type Exam, type ExamSettings, type Question, DEFAULT_EXAM_SETTINGS } from '../../../types/exam';
import {
  Save,
  Clock,
  BookOpen,
  ArrowLeft,
  CheckCircle2,
  UploadCloud,
  FileText,
  FileCode,
  Image as ImageIcon,
  Loader2,
  Settings,
  ShieldCheck,
  Edit3,
  Globe,
  Lock,
  Wand2,
  Trash2,
  PlusCircle,
  Sigma,
  FileCheck,
  RefreshCw,
  ListOrdered,
  Table,
} from 'lucide-react';

const SAMPLE_TEMPLATE = `ĐỀ THI MINH HỌA CHUẨN GDPT 2018
MÔN: TOÁN HỌC

PHẦN I. Câu trắc nghiệm nhiều phương án lựa chọn (A, B, C, D)
Câu 1: Cho hàm số $f(x) = x^3 - 3x + 2$. Tìm đạo hàm $f'(x)$.
A. $f'(x) = 3x^2 - 3$
B. $f'(x) = 3x^2 + 3$
C. $f'(x) = x^2 - 3$
D. $f'(x) = 3x^2$
Đáp án: A
Hướng dẫn giải:
Ta có $(x^3 - 3x + 2)' = 3x^2 - 3$.

Câu 2: Vận tốc ánh sáng trong chân không xấp xỉ bằng bao nhiêu?
*A. $3 \\times 10^8\\text{ m/s}$
B. $3 \\times 10^5\\text{ m/s}$
C. $340\\text{ m/s}$
D. $1.5 \\times 10^8\\text{ m/s}$

PHẦN II. Câu trắc nghiệm đúng sai (4 ý a, b, c, d)
Câu 3: Cho hàm số $y = f(x) = x^3 - 3x^2 + 2$. Các khẳng định sau đúng hay sai?
a) Đồ thị hàm số đi qua điểm $A(0; 2)$.
b) Đạo hàm của hàm số là $f'(x) = 3x^2 - 6x$.
c) Hàm số đạt cực đại tại $x = 2$.
d) Giá trị cực tiểu của hàm số bằng $-2$.
Đáp án: a) Đ, b) Đ, c) S, d) Đ
Hướng dẫn giải:
a) $f(0) = 2$ nên đúng.
b) $f'(x) = 3x^2 - 6x$ nên đúng.
c) Cực đại tại $x = 0$, cực tiểu tại $x = 2$ nên c sai.
d) $f(2) = 8 - 12 + 2 = -2$ nên d đúng.

PHẦN III. Câu trắc nghiệm trả lời ngắn (Nhập đáp số)
Câu 4: Tìm số điểm cực trị của hàm số $g(x) = x^4 - 2x^2 + 3$.
Đáp số: 3
Hướng dẫn giải:
Phương trình $g'(x) = 4x(x^2 - 1) = 0$ có 3 nghiệm phân biệt.

Câu 5: Tính diện tích hình chữ nhật có chiều dài bằng 12.5 cm và chiều rộng bằng 4 cm.
Đáp án: 50
`;

export default function CreateExamPage() {
  const router = useRouter();
  const {user,loading:authLoading,sessionUnavailable,refreshUser}=useAuth();
  const [draftActor,setDraftActor]=useState<string|null>(null);
  useEffect(()=>{if(user)setDraftActor(current=>current??user.id);},[user?.id]);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [inputMode, setInputMode] = useState<'upload' | 'text'>('upload');
  const [title, setTitle] = useState('');
  const [durationMinutes, setDurationMinutes] = useState(45);
  const [rawText, setRawText] = useState('');
  const [edited, setEdited] = useState<{ source: string; history: QuestionHistory } | null>(null);
  const [isPublic, setIsPublic] = useState(true);

  // Exam Settings state
  const [settings, setSettings] = useState<ExamSettings>(DEFAULT_EXAM_SETTINGS);
  const [isSettingsModalOpen, setIsSettingsModalOpen] = useState(false);

  // File extraction state
  const [isExtracting, setIsExtracting] = useState(false);
  const [extractProgressMessage, setExtractProgressMessage] = useState('');
  const [isDragging, setIsDragging] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [publishError, setPublishError] = useState('');
  const publishIdentity = useRef<PublishIdentity|null>(null);
  const [receiptReady,setReceiptReady]=useState(false);
  const [receiptBlocked,setReceiptBlocked]=useState(false);
  const [pendingReceipt,setPendingReceipt]=useState(false);
  const [confirmedReceipt,setConfirmedReceipt]=useState<Exam|null>(null);
  useEffect(()=>{
    if(!draftActor)return;
    try{
      const raw=sessionStorage.getItem(publishReceiptKey(draftActor));
      if(raw!==null){
        const identity=readPublishReceipt(raw,draftActor);
        if(!identity||raw!==serializePublishReceipt(draftActor,identity))throw new Error();
        publishIdentity.current=identity;setPendingReceipt(true);
      }
    }catch{setReceiptBlocked(true);}
    finally{setReceiptReady(true);}
  },[draftActor]);
  const saving = useRef(false);
  const extracting = useRef(false);
  const [extractedInfo, setExtractedInfo] = useState<{
    fileName: string;
    fileSize: string;
    fileType: 'pdf' | 'docx' | 'txt' | 'md';
    imageCount?: number;
    pageCount?: number;
    detectedQuestions?: number;
  } | null>(null);

  const [publishedExam, setPublishedExam] = useState<Exam | null>(null);
  const parsedQuestions = useMemo(() => parseExamText(rawText).questions, [rawText]);
  const questions = edited?.history.current ?? parsedQuestions;
  const sourceChanged = edited !== null && edited.source !== rawText;
  const review = useMemo(() => reviewExamQuestions(questions), [questions]);
  const [draftReady,setDraftReady]=useState(false);
  const [draftStorage,setDraftStorage]=useState<'empty'|'saved'|'unavailable'|'conflict'>('empty');
  const [draftRestored,setDraftRestored]=useState(false);
  const [needsPinReview,setNeedsPinReview]=useState(false);
  const lastDraftRaw=useRef<string|null>(null);
  const frozenDraft=useMemo<TeacherCreateDraft|null>(()=>draftActor?{
    actorId:draftActor,title,rawText,durationMinutes,isPublic,inputMode,settings,pinOmitted:needsPinReview,
    edited:edited?{source:edited.source,questions:edited.history.current}:null,
  }:null,[draftActor,title,rawText,durationMinutes,isPublic,inputMode,settings,needsPinReview,edited]);
  const latestDraft=useRef(frozenDraft);
  latestDraft.current=frozenDraft;
  // Restore exactly once for the current editor's originating account; never
  // seed storage with blank defaults before the read is complete.
  useEffect(()=>{
    if(!draftActor)return;
    try{
      const raw=sessionStorage.getItem(teacherCreateDraftKey(draftActor));
      lastDraftRaw.current=raw;
      if(raw!==null){
        const draft=readTeacherCreateDraft(raw,draftActor);
        if(!draft){setDraftStorage('conflict');return;}
        setTitle(draft.title);setRawText(draft.rawText);setDurationMinutes(draft.durationMinutes);
        setIsPublic(draft.isPublic);setInputMode(draft.inputMode);setSettings(draft.settings);
        setEdited(draft.edited?{source:draft.edited.source,history:startQuestionHistory(draft.edited.questions)}:null);
        setNeedsPinReview(draft.pinOmitted);setDraftRestored(true);setDraftStorage('saved');
      }
    }catch{setDraftStorage('unavailable');}
    finally{setDraftReady(true);}
  },[draftActor]);

  // Save the committed current snapshot synchronously after each UI change.
  // Compare against the exact previously observed value; never overwrite a
  // corrupt or externally replaced draft or claim the latest data was stored.
  useLayoutEffect(()=>{
    if(!draftReady||!frozenDraft||user?.id!==draftActor||publishedExam||draftStorage==='conflict')return;
    try{
      const key=teacherCreateDraftKey(frozenDraft.actorId);
      const actual=sessionStorage.getItem(key);
      if(actual!==lastDraftRaw.current){setDraftStorage('conflict');return;}
      const next=hasTeacherCreateDraft(frozenDraft)?serializeTeacherCreateDraft(frozenDraft):null;
      if(next!==actual){
        if(next!==null){
          if(!readTeacherCreateDraft(next,frozenDraft.actorId))throw new Error();
          sessionStorage.setItem(key,next);
        }else sessionStorage.removeItem(key);
        lastDraftRaw.current=next;
      }
      setDraftStorage(next===null?'empty':'saved');
    }catch{setDraftStorage('unavailable');}
  },[draftReady,frozenDraft,user?.id,draftActor,publishedExam,draftStorage]);

  useEffect(()=>{
    if(!frozenDraft||publishedExam||!hasTeacherCreateDraft(frozenDraft)||
      (draftStorage==='saved'&&!frozenDraft.settings.password))return;
    const warn=(e:BeforeUnloadEvent)=>{e.preventDefault();e.returnValue='';};
    window.addEventListener('beforeunload',warn);
    return ()=>window.removeEventListener('beforeunload',warn);
  },[frozenDraft,publishedExam,draftStorage,needsPinReview]);

  const discardCreateDraft=()=>{
    if(!draftActor||user?.id!==draftActor||saving.current||extracting.current)return;
    if(!window.confirm('Xóa nội dung bản nháp trong tab này? Đề đã lưu không bị xóa. Mã xác nhận chỉ được dọn nếu đã đối chiếu đề trên máy chủ.'))return;
    try{
      const key=teacherCreateDraftKey(draftActor);
      sessionStorage.removeItem(key);lastDraftRaw.current=null;
      setTitle('');setRawText('');setDurationMinutes(45);setIsPublic(true);setInputMode('upload');
      setSettings(DEFAULT_EXAM_SETTINGS);setEdited(null);setExtractedInfo(null);
      setNeedsPinReview(false);setDraftRestored(false);setDraftStorage('empty');setPublishError('');
      // A confirmed receipt can be released only by this deliberate discard;
      // otherwise keep the same creation ID with the retained unsent draft.
      if(confirmedReceipt&&publishIdentity.current&&matchesPublishReceipt(confirmedReceipt,draftActor,publishIdentity.current)){
        try{
          if(sessionStorage.getItem(publishReceiptKey(draftActor))!==null)clearPublishReceipt(draftActor,publishIdentity.current);
          publishIdentity.current=null;setConfirmedReceipt(null);setPendingReceipt(false);
        }catch{setReceiptBlocked(true);}
      }
    }catch{setDraftStorage('unavailable');}
  };


  // Unified File Processor (Handles PDF, Word DOCX, and TXT)
  const handleProcessFile = async (file: File) => {
    if (extracting.current) return;
    const ext = file.name.split('.').pop()?.toLowerCase();

    if (ext !== 'pdf' && ext !== 'docx' && ext !== 'txt' && ext !== 'md') {
      alert('Vui lòng chọn file định dạng PDF (.pdf), Word (.docx), Văn bản (.txt) hoặc Markdown (.md)!');
      return;
    }

    extracting.current = true;
    try {
      setIsExtracting(true);

      const baseTitle = file.name.replace(/\.[^/.]+$/, '').trim();

      // CASE 1: PDF Document (Direct in-browser extraction using Web Workers & ArrayBuffer)
      if (ext === 'pdf') {
        const sizeMb = (file.size / (1024 * 1024)).toFixed(1);
        setExtractProgressMessage(`Đang đọc file PDF (${sizeMb} MB) vào bộ nhớ...`);
        let extractedSuccessfully = false;
        let clientErrorMsg = '';

        // Try direct in-browser extraction first (Supports files of ANY size like 13MB, 50MB with zero network upload limit)
        try {
          const buffer = await file.arrayBuffer();
          const result = await extractTextFromPdf(buffer, (step) => {
            setExtractProgressMessage(step);
          });

          if (result.rawText && result.rawText.trim().length > 0) {
            setRawText(result.rawText);
            setExtractedInfo({
              fileName: file.name,
              fileSize: `${sizeMb} MB`,
              fileType: 'pdf',
              pageCount: result.pageCount,
              detectedQuestions: result.questionCount,
            });
            extractedSuccessfully = true;
          } else {
            throw new Error('File PDF không chứa lớp văn bản có thể nhận diện (có thể là file scan hình ảnh).');
          }
        } catch (clientErr: any) {
          console.warn('In-browser PDF parsing encountered an error, attempting server fallback if eligible...', clientErr);
          clientErrorMsg = clientErr?.message || 'Lỗi bóc tách PDF trên trình duyệt';
        }

        // If client-side couldn't extract or failed, attempt server route if file size is permitted
        if (!extractedSuccessfully) {
          if (file.size > 4.2 * 1024 * 1024) {
            throw new Error(
              `Không thể trích xuất văn bản từ file PDF (${sizeMb} MB): ${clientErrorMsg}. ` +
              `Vui lòng kiểm tra lại xem file PDF có thể bôi đen chữ được không, hoặc chuyển sang định dạng Word (.docx).`
            );
          }

          setExtractProgressMessage('Đang kết nối máy chủ phân tích tài liệu...');
          const formData = new FormData();
          formData.append('file', file);

          const res = await fetch('/api/parser/pdf', {
            method: 'POST',
            body: formData,
          });

          if (!res.ok) {
            const rawResponse = await res.text();
            if (res.status === 413 || rawResponse.includes('Request Entity')) {
              throw new Error('Dung lượng file PDF vượt quá giới hạn tải lên của máy chủ (tối đa 4.5MB). Vui lòng nén nhỏ file hoặc dùng file Word.');
            }
            throw new Error(`Máy chủ thông báo lỗi (${res.status}): ${rawResponse.slice(0, 120)}`);
          }

          const data = await res.json();
          if (!data.success) {
            throw new Error(data.error || 'Không thể trích xuất file PDF');
          }
          if (typeof data.text !== 'string' || !data.text.trim()) {
            throw new Error('PDF không có lớp chữ. Hãy dùng bản Word hoặc PDF có thể chọn chữ.');
          }

          setRawText(data.text);
          setExtractedInfo({
            fileName: file.name,
            fileSize: data.fileSize || `${(file.size / 1024).toFixed(1)} KB`,
            fileType: 'pdf',
            pageCount: data.pageCount,
            detectedQuestions: data.questionCount,
          });
        }
      }
      // CASE 2: Word DOCX Document (Dual-layer: In-browser + Server fallback)
      else if (ext === 'docx') {
        setExtractProgressMessage('Đang giải nén văn bản, bảng số liệu và hình ảnh từ file Word...');
        let docxExtracted = false;
        let clientDocxError = '';

        try {
          const buffer = await file.arrayBuffer();
          const result = await extractTextAndImagesFromDocx(buffer);

          if (result && result.rawText && result.rawText.trim().length > 0) {
            setRawText(result.rawText);
            setExtractedInfo({
              fileName: file.name,
              fileSize: `${(file.size / 1024).toFixed(1)} KB`,
              fileType: 'docx',
              imageCount: result.imageCount,
            });
            docxExtracted = true;
          }
        } catch (clientErr: any) {
          console.warn('In-browser DOCX parsing encountered an issue, falling back to server route...', clientErr);
          clientDocxError = clientErr?.message || 'Lỗi bóc tách Word trên trình duyệt';
        }

        // Automatic fallback to server-side parser route
        if (!docxExtracted) {
          setExtractProgressMessage('Đang kết nối máy chủ phân tích tài liệu Word...');
          const formData = new FormData();
          formData.append('file', file);

          const res = await fetch('/api/parser/docx', {
            method: 'POST',
            body: formData,
          });

          if (!res.ok) {
            const rawResponse = await res.text();
            throw new Error(`Không thể giải nén file Word (.docx): ${clientDocxError || rawResponse.slice(0, 120)}`);
          }

          const data = await res.json();
          if (!data.success) {
            throw new Error(data.error || 'Không thể trích xuất file Word');
          }

          setRawText(data.text);
          setExtractedInfo({
            fileName: file.name,
            fileSize: data.fileSize || `${(file.size / 1024).toFixed(1)} KB`,
            fileType: 'docx',
            imageCount: data.imageCount,
          });
        }
      }
      // CASE 3: Plain Text File
      else if (ext === 'txt') {
        setExtractProgressMessage('Đang đọc văn bản...');
        const textContent = await file.text();
        if (!textContent.trim()) throw new Error('Tệp văn bản trống.');
        setRawText(textContent);
        setExtractedInfo({
          fileName: file.name,
          fileSize: `${(file.size / 1024).toFixed(1)} KB`,
          fileType: 'txt',
        });
      }
      // CASE 4: Markdown File (.md)
      else if (ext === 'md') {
        setExtractProgressMessage('Đang nạp và phân tích file Markdown (.md)...');
        const textContent = await file.text();
        if (!textContent.trim()) throw new Error('Tệp Markdown trống.');
        setRawText(textContent);
        setExtractedInfo({
          fileName: file.name,
          fileSize: `${(file.size / 1024).toFixed(1)} KB`,
          fileType: 'md',
        });
      }

      // Automatically switch to editable text mode for immediate inspection & refinement
      setTitle((current) => current.trim() ? current : baseTitle);
      setInputMode('text');
    } catch (err: any) {
      console.error('Lỗi khi xử lý file:', err);
      alert('Lỗi xử lý file: ' + (err.message || 'Không thể đọc nội dung file'));
    } finally {
      extracting.current = false;
      setIsExtracting(false);
      setExtractProgressMessage('');
    }
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(false);
    if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
      handleProcessFile(e.dataTransfer.files[0]);
    }
  };

  // Quick Text Editing Utilities
  const handleNormalizeChoices = () => {
    const updated = normalizePdfInlineChoices(rawText);
    setRawText(updated);
  };

  const handleCleanHeaderFooters = () => {
    const updated = cleanPdfExamText(rawText);
    setRawText(updated);
  };

  const handleInsertTemplate = (type: 'mc' | 'tf' | 'sa' | 'math' | 'table' | 'data-table') => {
    const nextNum = parsedQuestions.length + 1;
    let snippet = '';

    if (type === 'mc') {
      snippet = `\n\nCâu ${nextNum}: Nhập nội dung câu hỏi trắc nghiệm tại đây.\nA. Phương án A\nB. Phương án B\nC. Phương án C\nD. Phương án D\nĐáp án: A\nHướng dẫn giải:\nGiải thích chi tiết cho câu hỏi tại đây.`;
    } else if (type === 'tf') {
      snippet = `\n\nCâu ${nextNum}: Cho giả thiết bài toán... Các khẳng định sau đúng hay sai?\na) Khẳng định 1\nb) Khẳng định 2\nc) Khẳng định 3\nd) Khẳng định 4\nĐáp án: a) Đ, b) S, c) Đ, d) S\nHướng dẫn giải:\nGiải thích chi tiết.`;
    } else if (type === 'sa') {
      snippet = `\n\nCâu ${nextNum}: Nhập câu hỏi yêu cầu tính ra đáp số cụ thể.\nĐáp số: 10\nHướng dẫn giải:\nTrình bày các bước tính toán tại đây.`;
    } else if (type === 'math') {
      snippet = ` $f(x) = \\int_0^1 \\sqrt{x^2 + 1} dx$ `;
    } else if (type === 'table') {
      snippet = `\n\nBẢNG ĐÁP ÁN:\n1. A   2. B   3. C   4. D   5. A\n6. B   7. C   8. D   9. A   10. B\n`;
    } else if (type === 'data-table') {
      snippet = `\n\n| Nhiệt độ (°C) | [H2] (mol/L) | [I2] (mol/L) | [HI] (mol/L) | Kc |\n| :--- | :--- | :--- | :--- | :--- |\n| 25 | 0,0355 | 0,0388 | 0,9220 | 50 |\n| 340 | 0,0380 | 0,0455 | 0,3870 | 9,6 |\n| 445 | 0,0485 | 0,0468 | 0,3540 | 50 |\n`;
    }

    setRawText(prev => prev + snippet);
  };

  const clearPublishReceipt=(actor:string,identity:PublishIdentity)=>{
    const key=publishReceiptKey(actor);
    if(sessionStorage.getItem(key)!==serializePublishReceipt(actor,identity))throw new Error();
    sessionStorage.removeItem(key);setPendingReceipt(false);
  };

  const checkPublishReceipt=async()=>{
    const identity=publishIdentity.current;
    if(saving.current||!identity||!user||draftActor!==user.id||receiptBlocked)return;
    saving.current=true;setIsSaving(true);setPublishError('');
    try{
      const res=await fetch('/api/exams/'+encodeURIComponent(identity.id),{cache:'no-store',headers:{'x-zenox-expected-user':draftActor}});
      const data=await res.json();
      if(res.ok&&data.success&&data.isAuthor===true&&matchesPublishReceipt(data.exam,draftActor,identity)){
        const localDraft=sessionStorage.getItem(teacherCreateDraftKey(draftActor));
        // A retained draft may differ from the committed paper. Keep its
        // receipt so a later visit cannot allocate a new ID by accident.
        if(localDraft===null&&(!latestDraft.current||!hasTeacherCreateDraft(latestDraft.current)))
          clearPublishReceipt(draftActor,identity);
        setConfirmedReceipt(data.exam);
      }else if(res.status===404){
        setPublishError('Chưa tìm thấy đề theo mã đã lưu. Kiểm tra bản nháp hiện tại rồi thử lưu lại cùng mã.');
      }else{
        setPublishError('Chưa xác nhận được đề đã lưu của tài khoản này. Hãy kiểm tra phiên đăng nhập và thử lại.');
      }
    }catch{setPublishError('Chưa xác nhận được đề đã lưu. Hãy kiểm tra kết nối và thử lại.');}
    finally{saving.current=false;setIsSaving(false);}
  };

  const reuseConfirmedDraft=()=>{
    if(!user||draftActor!==user.id||!confirmedReceipt||!publishIdentity.current||
      !matchesPublishReceipt(confirmedReceipt,draftActor,publishIdentity.current)||saving.current)return;
    if(!window.confirm('Giữ đề đã lưu nguyên vẹn và dùng bản nháp hiện tại để tạo một đề khác?'))return;
    try{
      if(sessionStorage.getItem(publishReceiptKey(draftActor))!==null)clearPublishReceipt(draftActor,publishIdentity.current);
      publishIdentity.current=null;setConfirmedReceipt(null);setPendingReceipt(false);setPublishError('');
    }catch{setReceiptBlocked(true);}
  };

  const handleSaveExam = async () => {
    if (saving.current || extracting.current || publishedExam || confirmedReceipt || !receiptReady || receiptBlocked) return;
    setPublishError('');
    if (!user || draftActor!==user.id) {
      setPublishError('Đăng nhập để xuất bản đề thi.');
      return;
    }
    if(needsPinReview){setPublishError('Đặt lại PIN trong cấu hình hoặc xác nhận lưu đề không PIN trước khi xuất bản.');return;}
    if (!title.trim()) {
      setPublishError('Nhập tên đề thi.');
      return;
    }
    if (!Number.isInteger(durationMinutes) || durationMinutes < 1 || durationMinutes > 300) {
      setPublishError('Thời gian làm bài phải từ 1 đến 300 phút.');
      return;
    }
    if (sourceChanged || questions.length === 0 || review.invalidCount > 0) {
      setPublishError(sourceChanged
        ? 'Chọn bộ câu hỏi ở phần rà soát trước khi xuất bản.'
        : questions.length === 0 ? 'Thêm ít nhất một câu hỏi.' : 'Hoàn tất các câu cần sửa trước khi xuất bản.');
      return;
    }

    try{
      const key=publishReceiptKey(draftActor);
      const raw=sessionStorage.getItem(key);
      if(raw!==null){
        const identity=readPublishReceipt(raw,draftActor);
        if(!identity||raw!==serializePublishReceipt(draftActor,identity)||
          publishIdentity.current&&identity.id!==publishIdentity.current.id)throw new Error();
        publishIdentity.current=identity;
      }else{
        if(publishIdentity.current)throw new Error();
        publishIdentity.current={id:'exam-'+crypto.randomUUID(),createdAt:new Date().toISOString()};
        sessionStorage.setItem(key,serializePublishReceipt(draftActor,publishIdentity.current));
      }
      setPendingReceipt(true);
    }catch{
      setReceiptBlocked(true);setPublishError('Không lưu được mã xác nhận. Chưa gửi đề; hãy kiểm tra bộ nhớ trình duyệt.');return;
    }
    const exam: Exam = {
      ...publishIdentity.current!,
      title: title.trim(),
      durationMinutes,
      totalQuestions: questions.length,
      questions,
      settings,
      isPublic,
    };
    const submittedDraft=frozenDraft?serializeTeacherCreateDraft(frozenDraft):null;
    saving.current = true;
    setIsSaving(true);
    try {
      const response = await fetch('/api/exams', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json','x-zenox-expected-user':draftActor },
        body: JSON.stringify({ exam, publish: true }),
      });
      const result = await response.json();
      if (!response.ok || result.success !== true || result.exam?.id !== exam.id) {
        setPublishError(typeof result.error === 'string' ? result.error : 'Không thể xác nhận đề đã được lưu. Hãy thử lại.');
        return;
      }
      // Clear the receipt only when the exact submitted draft is no longer
      // retained. In-flight edits, quota errors or a changed stored snapshot
      // require read-only reconciliation on the next visit.
      const currentDraft=latestDraft.current?serializeTeacherCreateDraft(latestDraft.current):null;
      // PIN is excluded from stored snapshots; compare it in memory only.
      const sameCurrent=currentDraft===submittedDraft&&latestDraft.current?.settings.password===settings.password;
      try{
        const key=teacherCreateDraftKey(draftActor);
        if(submittedDraft!==null&&sameCurrent&&lastDraftRaw.current===submittedDraft&&sessionStorage.getItem(key)===submittedDraft){
          sessionStorage.removeItem(key);lastDraftRaw.current=null;setDraftStorage('empty');setDraftRestored(false);
          clearPublishReceipt(draftActor,publishIdentity.current!);
        }else if(sameCurrent&&sessionStorage.getItem(key)===null){
          clearPublishReceipt(draftActor,publishIdentity.current!);
        }
      }catch{setDraftStorage('unavailable');}
      if(!sameCurrent){
        // Do not cover a newer unsaved form with the share modal or replace
        // its settings with the older saved paper's masked PIN.
        setConfirmedReceipt(result.exam);
      }else{
        setSettings(result.exam.settings || DEFAULT_EXAM_SETTINGS);
        setPublishedExam(result.exam);
      }
    } catch {
      setPublishError('Không thể xác nhận đề đã được lưu. Kiểm tra kết nối rồi thử lại.');
    } finally {
      saving.current = false;
      setIsSaving(false);
    }
  };

  if(authLoading||user&&(draftActor===null||!draftReady))return <><Navbar/><p role="status" className="p-6">Đang xác nhận tài khoản…</p></>;
  if(sessionUnavailable&&!user)return <SessionRetryNotice onRetry={()=>void refreshUser()}/>;
  if(!user||draftActor!==user.id)return <><Navbar/><p role="alert" className="p-6">Phiên đăng nhập đã thay đổi. Hãy đăng nhập lại đúng tài khoản để tiếp tục bản nháp. <Link href="/login" className="font-bold underline" target="_blank" rel="noopener">Đăng nhập</Link></p></>;
  return (
    <div className="zenox-workspace min-w-0 min-h-screen pb-28">
      {/* Universal Top Navigation */}
      <Navbar />

      {/* Main Sub-Header */}
      <div className="zenox-admin-header px-3 sm:px-6">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <Link
              href="/teacher/exams"
              className="flex h-9 w-9 items-center justify-center rounded-xl border border-gray-200 text-gray-500 hover:bg-gray-100 transition"
              title="Quay lại danh sách"
            >
              <ArrowLeft className="h-4 w-4" />
            </Link>
            <div>
              <h1 className="text-lg font-bold text-gray-900 leading-tight flex items-center gap-2">
                <span>Tạo đề thi</span>
                <span className="rounded-full bg-indigo-50 px-2.5 py-0.5 text-[11px] font-bold text-indigo-700 border border-indigo-200">
                  Chuẩn GDPT 2018
                </span>
              </h1>
              <p className="text-xs text-gray-500 mt-0.5">
                Nhập tệp, rà soát câu hỏi và cấu hình trước khi xuất bản.
              </p>
            </div>
          </div>

          <div className="flex items-center gap-3">
            {/* Exam Settings Modal Button */}
            <button
              type="button"
              onClick={() => setIsSettingsModalOpen(true)}
              className="flex items-center gap-1.5 rounded-xl border border-gray-200 bg-white px-3.5 py-2 text-xs font-semibold text-gray-700 shadow-sm hover:bg-gray-50 hover:border-indigo-300 transition cursor-pointer"
            >
              <Settings className="h-4 w-4 text-indigo-600" />
              <span>Cấu hình đề thi</span>
              {settings.enableProctoring && (
                <span className="flex h-2 w-2 rounded-full bg-purple-600" />
              )}
            </button>

            {/* Save Button */}
            <button
              onClick={handleSaveExam}
              disabled={isSaving || isExtracting || Boolean(publishedExam) || Boolean(confirmedReceipt) || !receiptReady || receiptBlocked || needsPinReview}
              className="zenox-primary flex items-center gap-2 rounded-xl px-5 py-2 text-sm font-semibold disabled:opacity-50"
            >
              {isSaving ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  <span>Đang lưu...</span>
                </>
              ) : (
                <>
                  <Save className="h-4 w-4" />
                  <span>{isPublic ? 'Xuất bản đề' : 'Lưu đề riêng tư'}</span>
                </>
              )}
            </button>
          </div>
        </div>
      </div>

      <main className="mx-auto min-w-0 max-w-7xl px-3 sm:px-6 pt-4 sm:pt-6">
        {publishError && (
          <p role="alert" className="mb-4 rounded-xl border border-rose-200 bg-rose-50 p-3 text-sm text-rose-900">{publishError}</p>
        )}
        {!publishedExam && (draftStorage!=='empty'||draftRestored) && <div className="mb-4 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 bg-white p-3 text-sm text-slate-700">
          <div role="status">
            {draftStorage==='saved'?(draftRestored?'Đã khôi phục bản nháp trong tab này.':'Bản nháp đã lưu trong tab này.'):
              draftStorage==='conflict'?'Bản nháp đã lưu không hợp lệ hoặc đã thay đổi bên ngoài. Nội dung cũ không bị ghi đè.':
              'Không lưu được bản nháp mới nhất trong trình duyệt. Đừng đóng hoặc tải lại tab khi chưa lưu đề.'}
            {draftRestored&&draftStorage==='saved'&&<p className="text-xs text-slate-500">Lịch sử hoàn tác trước khi tải lại không được lưu.</p>}
          </div>
          <button type="button" disabled={isSaving||isExtracting} onClick={discardCreateDraft} className="rounded-lg border border-slate-300 px-3 py-2 text-xs font-semibold disabled:opacity-50">Xóa bản nháp</button>
        </div>}
        {needsPinReview && <div role="alert" className="mb-4 rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm text-amber-950">
          PIN không được lưu trong bản nháp. <button type="button" className="font-semibold underline" onClick={()=>setIsSettingsModalOpen(true)}>Đặt lại PIN</button> hoặc <button type="button" className="font-semibold underline" onClick={()=>{if(window.confirm('Xác nhận đề mới không dùng PIN?')){setSettings(current=>({...current,password:undefined}));setNeedsPinReview(false);}}}>Xác nhận không dùng PIN</button> trước khi xuất bản.
        </div>}
        {receiptBlocked && <p role="alert" className="mb-4 rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm text-amber-950">Không thể xác nhận mã lưu đề trong trình duyệt. Kiểm tra kho đề trước khi thử tạo lại.</p>}
        {pendingReceipt && !publishedExam && !confirmedReceipt && !receiptBlocked && <div className="mb-4 rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm text-amber-950 space-y-2">
          <p>Mã yêu cầu lưu đề được giữ lại. Kiểm tra xem đề đã lưu hay chưa trước khi tạo đề khác.</p>
          <button type="button" disabled={isSaving} onClick={()=>void checkPublishReceipt()} className="rounded-lg bg-indigo-600 px-3 py-2 font-semibold text-white disabled:opacity-50">Kiểm tra đề đã lưu</button>
        </div>}
        {confirmedReceipt && <div role="status" className="mb-4 rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-900">
          Đã tìm thấy đề đã lưu: <strong>{confirmedReceipt.title}</strong>. Không ghi đè đề hoặc xác nhận nội dung bản nháp chưa gửi. Nếu còn bản nháp, hãy đối chiếu và quyết định trước khi tạo đề khác.
          {' '}<Link className="font-semibold underline" href={'/teacher/edit/'+confirmedReceipt.id}>Mở đề đã lưu</Link>
          {frozenDraft&&hasTeacherCreateDraft(frozenDraft)&&<button type="button" disabled={receiptBlocked} className="ml-3 font-semibold underline disabled:opacity-50" onClick={reuseConfirmedDraft}>Dùng bản nháp cho đề mới</button>}
        </div>}
        {publishedExam?.isPublic === false && (
          <div role="status" className="mb-4 rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-900">
            Đã lưu đề riêng tư. <Link className="font-semibold underline" href="/teacher/exams">Về kho đề</Link>
          </div>
        )}
        {/* Exam Metadata bar */}
        <div className="mb-6 rounded-2xl border border-gray-200 bg-white p-4 sm:p-5 shadow-sm">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-12 items-center">
            <div className="min-w-0 sm:col-span-6">
              <label className="block text-xs font-semibold text-gray-700 mb-1">
                Tên đề thi:
              </label>
              <input
                type="text"
                value={title}
                onChange={e => setTitle(e.target.value)}
                placeholder="Ví dụ: Đề kiểm tra giữa học kỳ 1 môn Toán 12"
                className="w-full rounded-xl border border-gray-300 px-3.5 py-2 text-sm font-medium focus:border-indigo-500 focus:outline-none focus:ring-1 focus:ring-indigo-500"
              />
            </div>

            <div className="min-w-0 sm:col-span-3">
              <label className="block text-xs font-semibold text-gray-700 mb-1">
                Thời gian làm bài:
              </label>
              <div className="relative">
                <input
                  type="number"
                  min="1"
                  max="300"
                  value={durationMinutes}
                  onChange={e => setDurationMinutes(Number(e.target.value))}
                  className="w-full rounded-xl border border-gray-300 pl-3.5 pr-12 py-2 text-sm font-medium focus:border-indigo-500 focus:outline-none focus:ring-1 focus:ring-indigo-500"
                />
                <span className="absolute right-3 top-2.5 text-xs text-gray-400">phút</span>
              </div>
            </div>

            <div className="min-w-0 sm:col-span-3">
              <label className="block text-xs font-semibold text-gray-700 mb-1">
                Chế độ chia sẻ đề thi:
              </label>
              <button
                type="button"
                onClick={() => setIsPublic(!isPublic)}
                className={`w-full flex flex-wrap gap-1 items-center justify-between rounded-xl border px-3 py-2 text-xs font-semibold transition cursor-pointer ${
                  isPublic
                    ? 'border-emerald-200 bg-emerald-50 text-emerald-800 hover:bg-emerald-100'
                    : 'border-amber-200 bg-amber-50 text-amber-800 hover:bg-amber-100'
                }`}
              >
                <div className="flex items-center gap-1.5">
                  {isPublic ? <Globe className="h-4 w-4 text-emerald-600" /> : <Lock className="h-4 w-4 text-amber-600" />}
                  <span>{isPublic ? 'Công khai (Public)' : 'Riêng tư'}</span>
                </div>
                <span className="text-[10px] font-bold opacity-75">
                  {isPublic ? 'Ai có link cũng thi được' : 'Chỉ mình tôi'}
                </span>
              </button>
            </div>
          </div>
        </div>

        {/* Two-Column Editor Layout */}
        <div className="grid grid-cols-1 items-start gap-6 xl:grid-cols-2">
          {/* Column 1: Source Input (PDF / Word / Text) */}
          <div className="flex min-w-0 flex-col overflow-hidden rounded-2xl border border-gray-200 bg-white shadow-sm lg:sticky lg:top-20">
            {/* Tabs & Extraction Info */}
            <div className="flex flex-wrap items-center justify-between border-b border-gray-200 bg-slate-50/80 px-4 py-2.5 gap-2">
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => setInputMode('upload')}
                  className={`flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition cursor-pointer ${
                    inputMode === 'upload'
                      ? 'bg-white text-indigo-700 shadow-xs border border-gray-200'
                      : 'text-gray-600 hover:text-gray-900'
                  }`}
                >
                  <UploadCloud className="h-3.5 w-3.5" />
                  <span>Kéo thả file (PDF / Word)</span>
                </button>
                <button
                  type="button"
                  onClick={() => setInputMode('text')}
                  className={`flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition cursor-pointer ${
                    inputMode === 'text'
                      ? 'bg-white text-indigo-700 shadow-xs border border-gray-200'
                      : 'text-gray-600 hover:text-gray-900'
                  }`}
                >
                  <FileCode className="h-3.5 w-3.5" />
                  <span>Soạn thảo & Chỉnh sửa</span>
                </button>
              </div>

              {extractedInfo && (
                <div className="flex flex-wrap items-center gap-2">
                  <span className={`inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-[10px] font-bold uppercase ${
                    extractedInfo.fileType === 'pdf'
                      ? 'bg-rose-100 text-rose-700'
                      : extractedInfo.fileType === 'docx'
                      ? 'bg-blue-100 text-blue-700'
                      : extractedInfo.fileType === 'md'
                      ? 'bg-amber-100 text-amber-800'
                      : 'bg-slate-200 text-slate-700'
                  }`}>
                    {extractedInfo.fileType}
                  </span>
                  <span className="text-[11px] text-emerald-700 font-semibold flex items-center gap-1">
                    <CheckCircle2 className="h-3 w-3 text-emerald-600" />
                    <span className="truncate max-w-[150px]" title={extractedInfo.fileName}>
                      {extractedInfo.fileName}
                    </span>
                    {extractedInfo.pageCount && <span>({extractedInfo.pageCount} trang)</span>}
                  </span>
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    className="rounded-md border border-gray-200 bg-white px-2 py-0.5 text-[10px] font-semibold text-gray-600 hover:bg-gray-100 transition cursor-pointer"
                    title="Đổi file khác"
                  >
                    Đổi file
                  </button>
                </div>
              )}
            </div>

            {/* Input Body */}
            <div className="flex-1 p-4 flex flex-col">
              {inputMode === 'upload' ? (
                <div
                  onDragOver={e => {
                    e.preventDefault();
                    setIsDragging(true);
                  }}
                  onDragLeave={() => setIsDragging(false)}
                  onDrop={handleDrop}
                  className={`flex h-[520px] flex-col items-center justify-center rounded-2xl border-2 border-dashed p-8 text-center transition ${
                    isDragging
                      ? 'border-indigo-500 bg-indigo-50/60 shadow-inner'
                      : 'border-gray-300 bg-slate-50/50 hover:border-indigo-400'
                  }`}
                >
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept=".pdf,.docx,.txt,.md,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document,text/plain,text/markdown"
                    onChange={e => {
                      if (e.target.files && e.target.files.length > 0) {
                        handleProcessFile(e.target.files[0]);
                      }
                    }}
                    className="hidden"
                  />

                  {isExtracting ? (
                    <div className="flex flex-col items-center gap-3">
                      <div className="relative">
                        <div className="h-14 w-14 rounded-2xl bg-indigo-50 flex items-center justify-center">
                          <Loader2 className="h-8 w-8 animate-spin text-indigo-600" />
                        </div>
                      </div>
                      <h4 className="text-sm font-bold text-gray-800">Đang phân tích cấu trúc tài liệu...</h4>
                      <p className="text-xs text-indigo-600 font-medium max-w-sm animate-pulse">
                        {extractProgressMessage || 'Hệ thống đang trích xuất văn bản, bảng đáp án và công thức toán học...'}
                      </p>
                    </div>
                  ) : (
                    <>
                      <div className="mb-4 flex h-16 w-16 items-center justify-center rounded-2xl bg-indigo-50 text-indigo-600 shadow-sm">
                        <UploadCloud className="h-8 w-8" />
                      </div>
                      <h3 className="text-base font-bold text-gray-900">
                        Kéo thả file Đề thi vào đây
                      </h3>
                      <p className="mt-1 text-xs text-gray-500 max-w-sm leading-relaxed">
                        Hỗ trợ định dạng <strong>PDF (.pdf)</strong>, <strong>Word (.docx)</strong>, <strong>Markdown (.md)</strong> hoặc <strong>Text (.txt)</strong>.
                        PDF cần có lớp chữ để chọn và sao chép. Với PDF scan, hãy chuyển sang Word hoặc PDF có lớp chữ.
                      </p>

                      <div className="flex flex-wrap justify-center gap-2 my-4">
                        <span className="inline-flex items-center gap-1 rounded-lg bg-rose-50 border border-rose-200 px-2.5 py-1 text-xs font-bold text-rose-700">
                          <FileText className="h-3.5 w-3.5" />
                          Adobe PDF (.pdf)
                        </span>
                        <span className="inline-flex items-center gap-1 rounded-lg bg-blue-50 border border-blue-200 px-2.5 py-1 text-xs font-bold text-blue-700">
                          <FileText className="h-3.5 w-3.5" />
                          Word (.docx)
                        </span>
                        <span className="inline-flex items-center gap-1 rounded-lg bg-amber-50 border border-amber-200 px-2.5 py-1 text-xs font-bold text-amber-700">
                          <FileCode className="h-3.5 w-3.5" />
                          Markdown (.md)
                        </span>
                        <span className="inline-flex items-center gap-1 rounded-lg bg-slate-100 border border-slate-200 px-2.5 py-1 text-xs font-bold text-slate-700">
                          <FileCode className="h-3.5 w-3.5" />
                          Văn bản (.txt)
                        </span>
                      </div>

                      <button
                        type="button"
                        onClick={() => fileInputRef.current?.click()}
                        className="rounded-xl bg-indigo-600 px-5 py-2.5 text-xs font-bold text-white shadow-md shadow-indigo-100 hover:bg-indigo-700 active:scale-95 transition cursor-pointer"
                      >
                        Chọn tệp từ máy tính
                      </button>
                      <button type="button" className="mt-3 text-sm font-semibold text-emerald-800 underline" onClick={() => {
                        setRawText(SAMPLE_TEMPLATE);
                        setExtractedInfo(null);
                        setInputMode('text');
                      }}>Mở đề mẫu</button>
                    </>
                  )}
                </div>
              ) : (
                <div className="flex h-full flex-col">
                  {/* Smart Text Action Toolbar */}
                  <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-slate-50 border border-slate-200 p-2 mb-3">
                    <div className="flex flex-wrap items-center gap-1.5 text-xs">
                      <span className="text-[11px] font-bold text-gray-500 uppercase mr-1">Xử lý nhanh:</span>
                      <button
                        type="button"
                        onClick={handleNormalizeChoices}
                        className="inline-flex items-center gap-1 rounded-lg border border-gray-200 bg-white px-2.5 py-1 font-semibold text-gray-700 hover:bg-gray-100 hover:border-indigo-300 transition cursor-pointer"
                        title="Tách các đáp án A, B, C, D nằm cùng hàng thành từng dòng riêng biệt"
                      >
                        <Wand2 className="h-3 w-3 text-indigo-600" />
                        <span>Chuẩn hóa A/B/C/D</span>
                      </button>

                      <button
                        type="button"
                        onClick={handleCleanHeaderFooters}
                        className="inline-flex items-center gap-1 rounded-lg border border-gray-200 bg-white px-2.5 py-1 font-semibold text-gray-700 hover:bg-gray-100 hover:border-indigo-300 transition cursor-pointer"
                        title="Xóa bỏ các số trang 'Trang 1/5' hoặc tiêu đề lặp lại"
                      >
                        <Trash2 className="h-3 w-3 text-rose-600" />
                        <span>Lọc bỏ số trang/rác</span>
                      </button>
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5 text-xs">
                      <button
                        type="button"
                        onClick={() => handleInsertTemplate('mc')}
                        className="rounded-lg bg-indigo-50 border border-indigo-200 px-2 py-1 text-[11px] font-bold text-indigo-700 hover:bg-indigo-100 transition cursor-pointer"
                        title="Chèn mẫu trắc nghiệm 4 lựa chọn"
                      >
                        + Trắc nghiệm
                      </button>
                      <button
                        type="button"
                        onClick={() => handleInsertTemplate('tf')}
                        className="rounded-lg bg-emerald-50 border border-emerald-200 px-2 py-1 text-[11px] font-bold text-emerald-700 hover:bg-emerald-100 transition cursor-pointer"
                        title="Chèn mẫu đúng / sai 4 ý"
                      >
                        + Đúng/Sai
                      </button>
                      <button
                        type="button"
                        onClick={() => handleInsertTemplate('sa')}
                        className="rounded-lg bg-purple-50 border border-purple-200 px-2 py-1 text-[11px] font-bold text-purple-700 hover:bg-purple-100 transition cursor-pointer"
                        title="Chèn mẫu trả lời ngắn"
                      >
                        + Điền đáp số
                      </button>
                      <button
                        type="button"
                        onClick={() => handleInsertTemplate('data-table')}
                        className="rounded-lg bg-emerald-50 border border-emerald-200 px-2 py-1 text-[11px] font-bold text-emerald-700 hover:bg-emerald-100 transition flex items-center gap-1 cursor-pointer"
                        title="Chèn bảng số liệu (vật lý, hóa học, toán học)"
                      >
                        <Table className="h-3 w-3" />
                        <span>Bảng số liệu</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => handleInsertTemplate('table')}
                        className="rounded-lg bg-cyan-50 border border-cyan-200 px-2 py-1 text-[11px] font-bold text-cyan-700 hover:bg-cyan-100 transition cursor-pointer"
                        title="Chèn bảng đáp án cuối đề để hệ thống tự khớp"
                      >
                        📋 Bảng đáp án
                      </button>
                      <button
                        type="button"
                        onClick={() => handleInsertTemplate('math')}
                        className="rounded-lg bg-amber-50 border border-amber-200 px-2 py-1 text-[11px] font-bold text-amber-700 hover:bg-amber-100 transition flex items-center gap-0.5 cursor-pointer"
                        title="Chèn mẫu công thức Toán KaTeX"
                      >
                        <Sigma className="h-3 w-3" />
                        <span>Công thức</span>
                      </button>
                    </div>
                  </div>

                  {/* Textarea for Direct Live Editing */}
                  <textarea
                    aria-label="Văn bản nguồn của đề thi"
                    value={rawText}
                    onChange={e => setRawText(e.target.value)}
                    placeholder="Dán hoặc chỉnh sửa nội dung đề thi tại đây..."
                    className="h-[460px] w-full resize-none rounded-xl border border-gray-200 p-3.5 font-mono text-xs leading-relaxed text-gray-800 focus:border-indigo-500 focus:outline-none focus:ring-1 focus:ring-indigo-500 bg-white"
                  />
                </div>
              )}
            </div>
          </div>

          <ExamQuestionReview
            questions={questions}
            review={review}
            sourceChanged={sourceChanged}
            onReplaceFromSource={() => setEdited(null)}
            onKeepReview={() => setEdited(current => current ? {
              source: rawText, history: startQuestionHistory(current.history.current)
            } : null)}
            canUndo={!sourceChanged && !!edited?.history.past.length}
            canRedo={!sourceChanged && !!edited?.history.future.length}
            onUndo={() => setEdited(current => current && current.source === rawText
              ? { ...current, history: undoQuestionEdit(current.history) } : current)}
            onRedo={() => setEdited(current => current && current.source === rawText
              ? { ...current, history: redoQuestionEdit(current.history) } : current)}
            onChange={updated => setEdited(current => ({
              source: current?.source ?? rawText,
              history: recordQuestionEdit(current?.history ?? startQuestionHistory(parsedQuestions), updated),
            }))}
          />
        </div>
      </main>

      {/* Share Modal */}
      {publishedExam && publishedExam.isPublic !== false && (
        <ShareExamModal
          isOpen={true}
          onClose={() => {
            router.push('/teacher/exams');
          }}
          actorId={user.id}
          examIsPublic={publishedExam.isPublic}
          editRevision={publishedExam.editRevision}
          examId={publishedExam.id}
          examTitle={publishedExam.title}
          durationMinutes={publishedExam.durationMinutes}
          totalQuestions={publishedExam.totalQuestions}
        />
      )}

      {/* Settings Modal */}
      <ExamSettingsModal
        isOpen={isSettingsModalOpen}
        onClose={() => setIsSettingsModalOpen(false)}
        settings={settings}
        onSaveSettings={(updated: ExamSettings) => {setSettings(updated);if(updated.password?.trim())setNeedsPinReview(false);}}
      />
    </div>
  );
}
