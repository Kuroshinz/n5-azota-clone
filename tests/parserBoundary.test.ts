import {describe,it,expect,vi,beforeEach} from 'vitest';
import {NextRequest} from 'next/server';
import {InvalidAuthSession,AuthPersistenceError} from '../src/server/authErrors';
import {POST as pdf} from '../src/app/api/parser/pdf/route';
import {POST as docx} from '../src/app/api/parser/docx/route';
import {DocumentBoundaryError} from '../src/parser/documentLimits';
import {MAX_PARSER_FILE_BYTES,MAX_PARSER_BODY_BYTES,MAX_PARSER_RESPONSE_BYTES} from '../src/server/parserUpload';

const mocks=vi.hoisted(()=>({auth:vi.fn(),pdf:vi.fn(),docx:vi.fn()}));
vi.mock('@/server/authService',()=>({getAuthUser:mocks.auth}));
vi.mock('@/parser/pdfExtractor',()=>({extractTextFromPdf:mocks.pdf}));
vi.mock('@/parser/wordExtractor',()=>({extractTextAndImagesFromDocx:mocks.docx}));

const request=(kind:'pdf'|'docx',form:FormData,headers:Record<string,string>={})=>new NextRequest('http://localhost/api/parser/'+kind,{method:'POST',body:form,headers});
const file=(name:string,body:BlobPart='%PDF-1.4 fixture')=>{const f=new FormData();f.append('file',new Blob([body]),name);return f;};
describe('parser fallback upload boundary',()=>{
  beforeEach(()=>{vi.resetAllMocks();mocks.auth.mockResolvedValue({userId:'teacher-a'});mocks.pdf.mockResolvedValue({rawText:'fixture',pageCount:1,questionCount:1});mocks.docx.mockResolvedValue({rawText:'fixture',imageCount:0});});
  it('denies anonymous, invalid, unavailable and wrong actor before reading documents',async()=>{
    for(const route of [pdf,docx]){
      const f=file('paper.pdf');
      mocks.auth.mockResolvedValueOnce(null);let req=request('pdf',f);
      expect((await route(req)).status).toBe(401);expect(req.bodyUsed).toBe(false);
      mocks.auth.mockRejectedValueOnce(new InvalidAuthSession());req=request('pdf',f);
      expect((await route(req)).status).toBe(401);expect(req.bodyUsed).toBe(false);
      mocks.auth.mockRejectedValueOnce(new AuthPersistenceError());req=request('pdf',f);
      expect((await route(req)).status).toBe(503);expect(req.bodyUsed).toBe(false);
      req=request('pdf',f,{'x-zenox-expected-user':'teacher-b'});
      expect((await route(req)).status).toBe(409);expect(req.bodyUsed).toBe(false);
    }
    expect(mocks.pdf).not.toHaveBeenCalled();expect(mocks.docx).not.toHaveBeenCalled();
  });
  it('accepts a valid single file for the authenticated actor and never caches it',async()=>{
    let res=await pdf(request('pdf',file('paper.pdf'),{'x-zenox-expected-user':'teacher-a'}));
    expect(res.status).toBe(200);expect(res.headers.get('cache-control')).toBe('private, no-store');expect((await res.json()).text).toBe('fixture');
    res=await docx(request('docx',file('paper.docx',new Uint8Array([80,75,3,4,1])),{'x-zenox-expected-user':'teacher-a'}));
    expect(res.status).toBe(200);expect(mocks.docx).toHaveBeenCalledTimes(1);
  });
  it('passes a validated page range to the shared extractor and rejects malformed ranges',async()=>{
    const url='http://localhost/api/parser/pdf?pages=5-9';
    const response=await pdf(new NextRequest(url,{method:'POST',body:file('paper.pdf')}));
    expect(response.status).toBe(200);
    expect(mocks.pdf.mock.calls[0][4]).toEqual({start:5,end:9});
    mocks.pdf.mockClear();
    const invalid=await pdf(new NextRequest('http://localhost/api/parser/pdf?pages=9-2',{method:'POST',body:file('paper.pdf')}));
    expect(invalid.status).toBe(422);
    expect(mocks.pdf).not.toHaveBeenCalled();
  });
  it('rejects invalid, empty, duplicate and oversize files without parsing',async()=>{
    const duplicate=file('a.pdf');duplicate.append('file',new Blob(['%PDF-1.4']),'b.pdf');
    for(const f of [file('paper.pdf','fake'),file('paper.txt'),file('paper.pdf',''),duplicate,new FormData()]){
      expect((await pdf(request('pdf',f))).status).toBe(400);
    }
    expect((await docx(request('docx',file('paper.docx','not zip')))).status).toBe(400);
    expect((await pdf(request('pdf',file('paper.pdf',new Uint8Array(MAX_PARSER_FILE_BYTES+1))))).status).toBe(413);
    const claimed=request('pdf',file('paper.pdf'),{'content-length':String(MAX_PARSER_BODY_BYTES+1)});
    expect((await pdf(claimed)).status).toBe(413);expect(claimed.bodyUsed).toBe(false);
    const unclaimed=request('pdf',file('paper.pdf',new Uint8Array(MAX_PARSER_BODY_BYTES+1)),{'content-length':'10'});
    expect((await pdf(unclaimed)).status).toBe(413);
    expect(mocks.pdf).not.toHaveBeenCalled();expect(mocks.docx).not.toHaveBeenCalled();
  });
  it('preserves safe document policy errors as non-cacheable 413 or 422',async()=>{
    for(const status of [413,422] as const){
      mocks.docx.mockRejectedValueOnce(new DocumentBoundaryError(status,'Tài liệu vượt giới hạn thử nghiệm.'));
      const res=await docx(request('docx',file('paper.docx',new Uint8Array([80,75,3,4,1]))));
      expect(res.status).toBe(status);expect(res.headers.get('cache-control')).toBe('private, no-store');
      expect((await res.json()).error).toBe('Tài liệu vượt giới hạn thử nghiệm.');
    }
  });
  it('bounds the serialized UTF-8 fallback response rather than only its character count',async()=>{
    const contents='ấ'.repeat(Math.floor(MAX_PARSER_RESPONSE_BYTES/3));
    expect(contents.length).toBeLessThan(MAX_PARSER_RESPONSE_BYTES);
    mocks.pdf.mockResolvedValueOnce({rawText:contents,pageCount:1,questionCount:1});
    const res=await pdf(request('pdf',file('paper.pdf')));
    expect(res.status).toBe(413);expect(res.headers.get('cache-control')).toBe('private, no-store');
    expect((await res.json()).error).toContain('Kết quả phân tích');
  });
  it('does not echo raw parser exception details',async()=>{
    mocks.pdf.mockRejectedValueOnce(new Error('private fixture content'));
    const res=await pdf(request('pdf',file('paper.pdf')));
    expect(res.status).toBe(422);expect(await res.text()).not.toContain('private fixture content');
  });
});
