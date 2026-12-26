import {DocumentBoundaryError} from '../parser/documentLimits';
import {NextRequest,NextResponse} from 'next/server';
import {getAuthUser} from './authService';
import {authErrorResponse} from './authErrors';
import {editorIdentityConflict} from './examEditorIdentity';

export const MAX_PARSER_FILE_BYTES=Math.floor(4.2*1024*1024);
export const MAX_PARSER_BODY_BYTES=MAX_PARSER_FILE_BYTES+128*1024;
export const MAX_PARSER_RESPONSE_BYTES=MAX_PARSER_FILE_BYTES;

class UploadRejected extends Error {
  constructor(readonly status:number,message:string){super(message);}
}
const bad=(message='Tệp tải lên không hợp lệ.')=>new UploadRejected(400,message);
const tooLarge=()=>new UploadRejected(413,'Tệp vượt quá giới hạn phân tích trên máy chủ (4,2 MB). Hãy nén tệp hoặc đọc trên trình duyệt.');
const reply=(data:object,status=200)=>NextResponse.json(data,{status,headers:{'Cache-Control':'private, no-store'}});

/** Limit actual multipart bytes before invoking the multipart parser. The
 * Content-Length header is only an early rejection, never the sole limit. */
async function readFile(request:NextRequest,kind:'pdf'|'docx') {
  const contentType=request.headers.get('content-type')||'';
  if(!/^multipart\/form-data\s*;/i.test(contentType))throw bad('Hãy gửi một tệp bằng biểu mẫu tải lên.');
  const length=request.headers.get('content-length');
  if(length!==null){
    if(!/^\d+$/.test(length))throw bad();
    if(Number(length)>MAX_PARSER_BODY_BYTES)throw tooLarge();
  }
  if(!request.body)throw bad();
  const reader=request.body.getReader(),chunks:Uint8Array[]=[];
  let total=0;
  try{
    while(true){
      const {done,value}=await reader.read();
      if(done)break;
      total+=value.byteLength;
      if(total>MAX_PARSER_BODY_BYTES){await reader.cancel().catch(()=>{});throw tooLarge();}
      chunks.push(value);
    }
  }catch(error){
    if(error instanceof UploadRejected)throw error;
    throw bad('Không thể đọc dữ liệu tải lên.');
  }finally{reader.releaseLock();}
  const bytes=new Uint8Array(total);
  let offset=0;
  for(const chunk of chunks){bytes.set(chunk,offset);offset+=chunk.byteLength;}
  let form:FormData;
  try{form=await new Response(bytes.buffer,{headers:{'Content-Type':contentType}}).formData();}
  catch{throw bad('Biểu mẫu tải lên không hợp lệ.');}
  const parts=form.getAll('file');
  if(parts.length!==1||typeof parts[0]==='string'||[...form.keys()].length!==1)throw bad('Chỉ gửi một tệp mỗi lần.');
  const file=parts[0];
  if(file.size>MAX_PARSER_FILE_BYTES)throw tooLarge();
  if(!file.size||!file.name.toLowerCase().endsWith('.'+kind))throw bad('Định dạng tệp không phù hợp.');
  const buffer=Buffer.from(await file.arrayBuffer());
  const signature=kind==='pdf'
    ?buffer.subarray(0,1024).includes(Buffer.from('%PDF-'))
    :buffer.subarray(0,4).equals(Buffer.from([80,75,3,4]));
  if(!signature)throw bad('Nội dung tệp không khớp với định dạng đã chọn.');
  return {buffer,fileName:file.name,fileSize:`${(file.size/1024).toFixed(1)} KB`};
}

export async function parseDocumentUpload(
  request:NextRequest,kind:'pdf'|'docx',
  parse:(buffer:Buffer)=>Promise<{text:string;[key:string]:unknown}>,
){
  try{
    // The parser is only a fallback for authenticated teacher tools. Do not
    // read or unpack an unauthenticated request body.
    const actor=await getAuthUser(request,{rejectInvalid:true});
    const conflict=editorIdentityConflict(request,actor?.userId??null);
    if(conflict)return conflict;
    if(!actor)return reply({success:false,error:'Vui lòng đăng nhập để phân tích tài liệu.'},401);
    const {buffer,fileName,fileSize}=await readFile(request,kind);
    const result=await parse(buffer);
    const serialized=JSON.stringify({success:true,...result,fileName,fileSize});
    if(Buffer.byteLength(serialized,'utf8')>MAX_PARSER_RESPONSE_BYTES)
      throw new DocumentBoundaryError(413,'Kết quả phân tích vượt giới hạn trả về của máy chủ (4,2 MiB). Hãy chia tài liệu hoặc đọc trên trình duyệt.');
    return new NextResponse(serialized,{headers:{'Content-Type':'application/json','Cache-Control':'private, no-store'}});
  }catch(error){
    const auth=authErrorResponse(error);if(auth)return auth;
    if(error instanceof DocumentBoundaryError)return reply({success:false,error:error.message},error.status);
    if(error instanceof UploadRejected)return reply({success:false,error:error.message},error.status);
    // Never return parser exception text or document content in error reports.
    console.warn('Document parser failed',{kind,name:error instanceof Error?error.name:'UnknownError'});
    return reply({success:false,error:'Không thể phân tích tài liệu. Kiểm tra tệp hoặc thử định dạng khác.'},422);
  }
}
