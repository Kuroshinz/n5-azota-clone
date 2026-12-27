'use client';

import React, { useState, useRef, useLayoutEffect } from 'react';
import {createImportSession} from '@/utils/importSession';
import {reviewExamQuestions} from '@/utils/examReview';
import { Question } from '../types/exam';
import { parseExamText, normalizeExamQuestions } from '../parser/examParser';
import { checkDocumentInput, checkDocumentText, checkSourceEdit } from '../parser/documentLimits';
import { extractDocxInBrowser } from '../parser/docxWorkerClient';
import {LARGE_QUESTION_SOURCE_CHARS,parseQuestionsInBrowser} from '../parser/questionWorkerClient';
import {
  X,
  UploadCloud,
  FileText,
  FileCode,
  Loader2,
  CheckCircle2,
  AlertCircle,
  Sparkles,
} from 'lucide-react';

interface ImportQuestionsModalProps {
  isOpen: boolean;
  onClose: () => void;
  onApplyQuestions: (questions: Question[], mode: 'replace' | 'append', redistribute: boolean) => void;
  currentCount: number;
}

export function ImportQuestionsModal({
  isOpen,
  onClose,
  onApplyQuestions,
  currentCount,
}: ImportQuestionsModalProps) {
  const [tab, setTab] = useState<'upload' | 'text'>('upload');
  const [isExtracting, setIsExtracting] = useState(false);
  const [extractMessage, setExtractMessage] = useState('');
  const [rawText, setRawText] = useState('');
  const [importMode, setImportMode] = useState<'replace' | 'append'>(currentCount>0?'append':'replace');
  const [autoDistribute, setAutoDistribute] = useState(false);
  const [parsedQuestions, setParsedQuestions] = useState<Question[]>([]);
  const [fileInfo, setFileInfo] = useState<{ name: string; size: string; type: string } | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [directNeedsParse,setDirectNeedsParse]=useState(false);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const [importSession]=useState(createImportSession);
  const cancelRead=()=>{
    importSession.cancel();
    setIsExtracting(false);setExtractMessage('');
  };
  useLayoutEffect(()=>()=>importSession.cancel(),[importSession,isOpen]);
  if (!isOpen) return null;

  const close=()=>{cancelRead();onClose();};
  const handleProcessFile=async(file:File)=>{
    if(importSession.active())return;
    const ext=file.name.split('.').pop()?.toLowerCase();
    if(ext!=='docx'&&ext!=='pdf'&&ext!=='txt'&&ext!=='md'){
      setErrorMessage('Định dạng không hợp lệ. Nội dung trước đó vẫn được giữ.');
      return;
    }
    if(rawText.trim()&&!window.confirm('Đọc tệp mới để thay nội dung xem trước? Nội dung trước chỉ được thay khi đọc thành công.'))return;
    const operation=importSession.start();
    const progress=(message:string)=>{if(operation.isCurrent())setExtractMessage(message);};
    setErrorMessage(null);setIsExtracting(true);
    try{
      checkDocumentInput(file.size);
      let text:string;
      if(ext==='docx'||ext==='pdf'){
        progress('Đang đọc tài liệu...');
        const buffer=await file.arrayBuffer();
        if(!operation.isCurrent())return;
        const result=ext==='docx'?await extractDocxInBrowser(buffer,operation.signal):await (await import('../parser/pdfExtractor')).extractTextFromPdf(buffer,progress,operation.signal,false);
        text=result.rawText;
      }else{
        progress('Đang đọc tệp văn bản...');
        text=await file.text();
      }
      if(!operation.isCurrent())return;
      if(!text.trim())throw new Error('Không tìm thấy nội dung văn bản.');
      checkDocumentText(text.length);
      progress('Đang phân tích câu hỏi...');
      const parsed=await parseQuestionsInBrowser(text,operation.signal);
      if(!operation.isCurrent())return;
      if(!parsed.length)throw new Error('Không nhận diện được câu hỏi.');
      setRawText(text);setParsedQuestions(parsed);setDirectNeedsParse(false);
      setFileInfo({name:file.name,size:`${(file.size/1024).toFixed(1)} KB`,type:ext.toUpperCase()});
    }catch(error){
      if(operation.isCurrent())setErrorMessage((error instanceof Error?error.message:'Không đọc được tệp.')+' Nội dung trước đó vẫn được giữ.');
    }finally{
      if(operation.finish()){setIsExtracting(false);setExtractMessage('');}
    }
  };

  const parseDirectSource=async(text:string)=>{
    const operation=importSession.start();
    setDirectNeedsParse(true);setParsedQuestions([]);setErrorMessage(null);
    setIsExtracting(true);setExtractMessage('Đang phân tích câu hỏi...');
    try{
      // Debounce successive input events without leaving a stale result
      // eligible for import while the latest text is pending.
      await new Promise(resolve=>setTimeout(resolve,150));
      if(!operation.isCurrent())return;
      const questions=await parseQuestionsInBrowser(text,operation.signal);
      if(!operation.isCurrent())return;
      setParsedQuestions(questions);setDirectNeedsParse(false);
    }catch(error){
      if(operation.isCurrent())setErrorMessage((error instanceof Error?error.message:'Không thể phân tích nội dung.')+' Văn bản nguồn vẫn được giữ.');
    }finally{
      if(operation.finish()){setIsExtracting(false);setExtractMessage('');}
    }
  };

  const handleTextChange = (text: string) => {
    cancelRead();
    try{checkSourceEdit(rawText.length,text.length);}
    catch(error){setErrorMessage((error instanceof Error?error.message:'Nội dung quá lớn.')+' Nội dung trước đó vẫn được giữ.');return;}
    setRawText(text);
    setErrorMessage(null);
    setFileInfo(null);
    if(text.length>=LARGE_QUESTION_SOURCE_CHARS){
      void parseDirectSource(text);
    }else{
      setDirectNeedsParse(false);
      setParsedQuestions(text.trim()?parseExamText(text).questions:[]);
    }
  };

  const handleApply = () => {
    if(importSession.active()||directNeedsParse||errorMessage||parsedQuestions.length===0)return;
    if(importMode==='replace'&&currentCount>0&&!window.confirm(`Thay toàn bộ ${currentCount} câu hiện có bằng ${parsedQuestions.length} câu mới? Có thể hoàn tác trước khi lưu đề.`))return;
    const finalQuestions=normalizeExamQuestions(parsedQuestions);
    onApplyQuestions(finalQuestions,importMode,autoDistribute);
    close();
  };
  const review=reviewExamQuestions(parsedQuestions);

  const mcCount = parsedQuestions.filter((q) => q.type === 'multiple_choice').length;
  const tfCount = parsedQuestions.filter((q) => q.type === 'true_false').length;
  const saCount = parsedQuestions.filter((q) => q.type === 'short_answer').length;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-xs p-4 overflow-y-auto">
      <div role="dialog" aria-modal="true" aria-label="Nạp câu hỏi từ tệp" className="relative min-w-0 w-full max-w-2xl rounded-2xl bg-white shadow-2xl border border-gray-100 flex flex-col max-h-[90dvh]">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-gray-100 px-6 py-4">
          <div className="flex items-center gap-2.5">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-indigo-50 text-indigo-600">
              <UploadCloud className="h-5 w-5" />
            </div>
            <div>
              <h2 className="text-base font-bold text-gray-900">Nạp lại câu hỏi từ File đề</h2>
              <p className="text-xs text-gray-500">Hỗ trợ định dạng Word (.docx), PDF (.pdf), TXT và văn bản mẫu</p>
            </div>
          </div>
          <button
            onClick={close}
            className="flex h-8 w-8 items-center justify-center rounded-lg text-gray-400 hover:bg-gray-100 hover:text-gray-600 transition"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Tab Selector */}
        <div className="flex border-b border-gray-100 px-6 pt-2 bg-slate-50/50">
          <button
            type="button"
            disabled={isExtracting}
            onClick={() => setTab('upload')}
            className={`flex items-center gap-2 border-b-2 px-4 py-2.5 text-xs font-bold transition ${
              tab === 'upload'
                ? 'border-indigo-600 text-indigo-600'
                : 'border-transparent text-gray-500 hover:text-gray-700'
            }`}
          >
            <UploadCloud className="h-4 w-4" />
            <span>Tải tệp tin lên</span>
          </button>
          <button
            type="button"
            onClick={() => {cancelRead();setTab('text');}}
            className={`flex items-center gap-2 border-b-2 px-4 py-2.5 text-xs font-bold transition ${
              tab === 'text'
                ? 'border-indigo-600 text-indigo-600'
                : 'border-transparent text-gray-500 hover:text-gray-700'
            }`}
          >
            <FileText className="h-4 w-4" />
            <span>Dán nội dung trực tiếp</span>
          </button>
        </div>

        {/* Modal Body */}
        <div className="p-6 overflow-y-auto space-y-5 flex-1">
          {tab === 'upload' ? (
            <div>
              <input
                ref={fileInputRef}
                type="file"
                accept=".docx,.pdf,.txt,.md"
                disabled={isExtracting}
                className="hidden"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  e.target.value='';
                  if (file) void handleProcessFile(file);
                }}
              />
              <div
                onClick={() => { if (!isExtracting) fileInputRef.current?.click(); }}
                className="group relative cursor-pointer rounded-2xl border-2 border-dashed border-gray-200 bg-gray-50/60 p-8 text-center transition hover:border-indigo-400 hover:bg-indigo-50/20"
              >
                <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-xl bg-white shadow-xs group-hover:scale-105 transition">
                  <UploadCloud className="h-6 w-6 text-indigo-600" />
                </div>
                <h3 className="text-sm font-bold text-gray-800 mb-1">
                  Nhấp để tải lên hoặc kéo thả tệp vào đây
                </h3>
                <p className="text-xs text-gray-400 mb-3">
                  Hỗ trợ Word (.docx), PDF (.pdf), Văn bản (.txt, .md)
                </p>
                <span className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-3.5 py-1.5 text-xs font-semibold text-white shadow-xs group-hover:bg-indigo-700 transition">
                  Chọn file từ máy tính
                </span>
              </div>

              {isExtracting && (
                <div className="mt-4 flex items-center justify-center gap-2 rounded-xl bg-indigo-50 p-3 text-xs font-semibold text-indigo-700">
                  <Loader2 className="h-4 w-4 animate-spin" />
                  <span>{extractMessage || 'Đang bóc tách và phân tích câu hỏi...'}</span>
                  <button type="button" onClick={cancelRead} className="rounded border border-indigo-300 bg-white px-2 py-1">Hủy đọc tệp</button>
                </div>
              )}

              {fileInfo && !isExtracting && (
                <div className="mt-3 flex items-center justify-between rounded-xl border border-gray-200 bg-white p-3 shadow-2xs">
                  <div className="flex items-center gap-2.5">
                    <FileCode className="h-5 w-5 text-indigo-600" />
                    <div>
                      <p className="break-all text-xs font-bold text-gray-800">{fileInfo.name}</p>
                      <p className="text-[11px] text-gray-400">
                        {fileInfo.type} • {fileInfo.size}
                      </p>
                    </div>
                  </div>
                  <span className="inline-flex items-center gap-1 text-xs font-bold text-emerald-600">
                    <CheckCircle2 className="h-4 w-4" /> Đã đọc xong
                  </span>
                </div>
              )}
            </div>
          ) : (
            <div>
              <label className="block text-xs font-bold text-gray-700 mb-1.5">
                Dán toàn bộ nội dung đề thi vào đây:
              </label>
              <textarea
                value={rawText}
                onChange={(e) => handleTextChange(e.target.value)}
                rows={8}
                placeholder="Câu 1: ...&#10;A. ...&#10;B. ...&#10;C. ...&#10;D. ...&#10;Đáp án: A"
                className="w-full rounded-xl border border-gray-200 p-3.5 text-xs font-mono text-gray-900 focus:border-indigo-500 focus:outline-none focus:ring-1 focus:ring-indigo-500 resize-y"
              />
              {isExtracting&&<div role="status" className="mt-3 flex flex-wrap items-center gap-2 rounded-xl bg-indigo-50 p-3 text-xs font-semibold text-indigo-800">
                <span>{extractMessage||'Đang phân tích câu hỏi...'}</span>
                <button type="button" onClick={cancelRead} className="rounded border border-indigo-300 bg-white px-2 py-1">Hủy phân tích</button>
              </div>}
              {directNeedsParse&&!isExtracting&&<button type="button" onClick={()=>void parseDirectSource(rawText)} className="mt-3 rounded border border-indigo-300 bg-white px-3 py-2 text-xs font-semibold text-indigo-800">Phân tích lại nội dung</button>}
            </div>
          )}

          {errorMessage && (
            <div className="flex flex-wrap items-center gap-2 rounded-xl bg-rose-50 border border-rose-200 p-3 text-xs text-rose-700 font-semibold">
              <AlertCircle className="h-4 w-4 shrink-0" />
              <span className="min-w-0 break-words">{errorMessage}</span>
              {parsedQuestions.length>0&&<button type="button" onClick={()=>setErrorMessage(null)} className="shrink-0 rounded border border-rose-300 bg-white px-2 py-1">Dùng nội dung trước</button>}
            </div>
          )}

          {/* Extraction summary preview */}
          {parsedQuestions.length > 0 && (
            <div className="rounded-xl border border-indigo-100 bg-indigo-50/60 p-4">
              <div className="flex items-center justify-between mb-2">
                <span className="text-xs font-bold text-indigo-950 flex items-center gap-1.5">
                  <Sparkles className="h-4 w-4 text-indigo-600" />
                  Nhận diện thành công: {parsedQuestions.length} câu hỏi
                </span>
                <span className="text-[11px] font-semibold text-indigo-700">
                  Chuẩn GDPT 2018
                </span>
              </div>
              {review.invalidCount>0&&<p role="status" className="mb-2 rounded-lg bg-amber-50 p-2 text-xs text-amber-900">{review.invalidCount} câu cần rà soát nội dung, đáp án hoặc điểm trước khi lưu đề.</p>}
              <div className="grid grid-cols-3 gap-2 text-center text-xs">
                <div className="rounded-lg bg-white p-2 border border-indigo-100 shadow-2xs">
                  <p className="font-bold text-gray-900">{mcCount}</p>
                  <p className="text-[10px] text-gray-500 font-medium">Trắc nghiệm ABCD</p>
                </div>
                <div className="rounded-lg bg-white p-2 border border-indigo-100 shadow-2xs">
                  <p className="font-bold text-gray-900">{tfCount}</p>
                  <p className="text-[10px] text-gray-500 font-medium">Đúng / Sai (a,b,c,d)</p>
                </div>
                <div className="rounded-lg bg-white p-2 border border-indigo-100 shadow-2xs">
                  <p className="font-bold text-gray-900">{saCount}</p>
                  <p className="text-[10px] text-gray-500 font-medium">Trả lời ngắn</p>
                </div>
              </div>
            </div>
          )}

          {/* Action options */}
          {parsedQuestions.length > 0 && (
            <div className="space-y-3 pt-2 border-t border-gray-100">
              <label className="block text-xs font-bold text-gray-700">
                Phương thức nạp vào đề thi:
              </label>
              <div className="grid grid-cols-2 gap-3">
                <button
                  type="button"
                  aria-pressed={importMode==='replace'}
                  onClick={() => setImportMode('replace')}
                  className={`flex flex-col text-left p-3 rounded-xl border transition ${
                    importMode === 'replace'
                      ? 'border-indigo-600 bg-indigo-50/70 text-indigo-950 ring-1 ring-indigo-600'
                      : 'border-gray-200 bg-white text-gray-700 hover:bg-gray-50'
                  }`}
                >
                  <span className="text-xs font-bold">Ghi đè toàn bộ</span>
                  <span className="text-[10px] text-gray-500 mt-0.5">
                    Thay thế danh sách {currentCount} câu hiện tại bằng {parsedQuestions.length} câu mới.
                  </span>
                </button>

                <button
                  type="button"
                  aria-pressed={importMode==='append'}
                  onClick={() => setImportMode('append')}
                  className={`flex flex-col text-left p-3 rounded-xl border transition ${
                    importMode === 'append'
                      ? 'border-indigo-600 bg-indigo-50/70 text-indigo-950 ring-1 ring-indigo-600'
                      : 'border-gray-200 bg-white text-gray-700 hover:bg-gray-50'
                  }`}
                >
                  <span className="text-xs font-bold">Nối tiếp vào sau</span>
                  <span className="text-[10px] text-gray-500 mt-0.5">
                    Thêm {parsedQuestions.length} câu mới vào sau {currentCount} câu hiện có.
                  </span>
                </button>
              </div>

              <label className="flex items-center gap-2 pt-1 cursor-pointer">
                <input
                  type="checkbox"
                  checked={autoDistribute}
                  onChange={(e) => setAutoDistribute(e.target.checked)}
                  className="rounded border-gray-300 text-indigo-600 focus:ring-indigo-500"
                />
                <span className="text-xs text-gray-700 font-medium">
                  Chia lại thang điểm 10.00 cho tất cả câu hỏi (kể cả câu cũ)
                </span>
              </label>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="flex items-center justify-end gap-2.5 border-t border-gray-100 px-6 py-3.5 bg-gray-50/50">
          <button
            type="button"
            onClick={close}
            className="rounded-xl border border-gray-200 bg-white px-4 py-2 text-xs font-semibold text-gray-600 hover:bg-gray-100 transition"
          >
            Hủy bỏ
          </button>
          <button
            type="button"
            disabled={parsedQuestions.length === 0 || isExtracting || directNeedsParse || Boolean(errorMessage)}
            onClick={handleApply}
            className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-5 py-2 text-xs font-bold text-white shadow-xs hover:bg-indigo-700 disabled:opacity-40 transition"
          >
            <Sparkles className="h-4 w-4" />
            <span>Nạp {parsedQuestions.length > 0 ? `${parsedQuestions.length} câu hỏi` : ''} vào đề</span>
          </button>
        </div>
      </div>
    </div>
  );
}
