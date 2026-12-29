import {beforeEach,describe,it,expect,vi} from 'vitest';
import {extractTextFromPdf,parsePdfPageRange} from '../src/parser/pdfExtractor';
import {MAX_DOCUMENT_TEXT_CHARS,MAX_PDF_PAGES} from '../src/parser/documentLimits';
const mocks=vi.hoisted(()=>({getText:vi.fn(),destroy:vi.fn()}));
vi.mock('pdf-parse',()=>({PDFParse:class{getText=mocks.getText;destroy=mocks.destroy;static setWorker(){}}}));
describe('PDF extraction boundaries',()=>{
  beforeEach(()=>{vi.resetAllMocks();mocks.destroy.mockResolvedValue(undefined);});
  it('extracts batches in order and always disposes parser',async()=>{
    mocks.getText.mockImplementation(async({partial}:{partial:number[]})=>({
      total:10,pages:partial.map(num=>({num,text:'Page '+num})),text:partial.map(num=>'QA content '+num+'\n\n').join(''),
    }));
    const result=await extractTextFromPdf(new Uint8Array([1]));
    expect(result.pageCount).toBe(10);
    expect(result.rawText).toContain('QA content 10');
    expect(mocks.getText.mock.calls.map(c=>c[0].partial)).toEqual([[1],[2,3,4,5,6,7,8,9],[10]]);
    expect(mocks.destroy).toHaveBeenCalledTimes(1);
  });
  it('reports textless pages without inventing questions or rejecting readable pages',async()=>{
    mocks.getText.mockResolvedValueOnce({total:2,pages:[{num:1,text:'Câu 1: QA\n*A. Yes\nB. No'}],text:'Câu 1: QA\n*A. Yes\nB. No'});
    mocks.getText.mockResolvedValueOnce({total:2,pages:[{num:2,text:' '}],text:' '});
    const result=await extractTextFromPdf(new Uint8Array([1]));
    expect(result.emptyPageNumbers).toEqual([2]);
    expect(result.questionCount).toBe(1);
  });
  it('rejects excessive pages after first page, without reading remainder',async()=>{
    mocks.getText.mockResolvedValue({total:MAX_PDF_PAGES+1,pages:[{num:1}],text:'QA'});
    await expect(extractTextFromPdf(new Uint8Array([1]))).rejects.toMatchObject({status:413});
    expect(mocks.getText).toHaveBeenCalledTimes(1);expect(mocks.destroy).toHaveBeenCalledTimes(1);
  });
  it('can defer browser question recognition while preserving the PDF source',async()=>{
    mocks.getText.mockResolvedValue({total:1,pages:[{num:1}],text:'Câu 1: QA\n*A. Yes\nB. No'});
    const deferred=await extractTextFromPdf(new Uint8Array([1]),undefined,undefined,false);
    expect(deferred.rawText).toContain('Câu 1: QA');expect(deferred.questionCount).toBe(0);
    const counted=await extractTextFromPdf(new Uint8Array([1]));
    expect(counted.questionCount).toBe(1);expect(counted.rawText).toBe(deferred.rawText);
  });
  it('stops cumulative oversized text',async()=>{
    mocks.getText.mockResolvedValueOnce({total:10,pages:[{num:1}],text:'a'.repeat(MAX_DOCUMENT_TEXT_CHARS)});
    mocks.getText.mockResolvedValueOnce({total:10,pages:Array.from({length:8}),text:'b'});
    await expect(extractTextFromPdf(new Uint8Array([1]))).rejects.toMatchObject({status:413});
    expect(mocks.getText).toHaveBeenCalledTimes(2);expect(mocks.destroy).toHaveBeenCalledTimes(1);
  });
  it('stops before later PDF batches and disposes after cancellation',async()=>{
    const controller=new AbortController();
    mocks.getText.mockImplementationOnce(async()=>{controller.abort();return {total:5,pages:[{num:1}],text:'QA'};});
    await expect(extractTextFromPdf(new Uint8Array([1]),undefined,controller.signal)).rejects.toMatchObject({name:'AbortError'});
    expect(mocks.getText).toHaveBeenCalledTimes(1);expect(mocks.destroy).toHaveBeenCalledTimes(1);
  });
  it('does not start PDF extraction after cancellation',async()=>{
    const controller=new AbortController();controller.abort();
    await expect(extractTextFromPdf(new Uint8Array([1]),undefined,controller.signal)).rejects.toMatchObject({name:'AbortError'});
    expect(mocks.getText).not.toHaveBeenCalled();
  });
  it('disposes on extraction failure and does not mask original error',async()=>{
    mocks.getText.mockRejectedValue(new Error('fixture failure'));mocks.destroy.mockRejectedValue(new Error('cleanup failure'));
    await expect(extractTextFromPdf(new Uint8Array([1]))).rejects.toThrow('fixture failure');
    expect(mocks.destroy).toHaveBeenCalledTimes(1);
  });
});

describe('Selecting one exam from a PDF compilation',()=>{
  it('selects the exact requested pages, not the first exam',async()=>{
    vi.resetAllMocks();mocks.destroy.mockResolvedValue(undefined);
    mocks.getText.mockImplementation(async({partial}:{partial:number[]})=>({total:9,pages:partial.map(num=>({num,text:'QA '+num})),text:partial.map(num=>'QA '+num).join('\n')}));
    const result=await extractTextFromPdf(new Uint8Array([1]),undefined,undefined,false,parsePdfPageRange('5–9'));
    expect(result.rawText).toBe('QA 5\nQA 6\nQA 7\nQA 8\nQA 9');
    expect(mocks.getText.mock.calls.map(c=>c[0].partial)).toEqual([[1],[5,6,7,8,9]]);
    expect(()=>parsePdfPageRange('0-4')).toThrow();
    expect(()=>parsePdfPageRange('5-4')).toThrow();
    await expect(extractTextFromPdf(new Uint8Array([1]),undefined,undefined,false,parsePdfPageRange('9-10'))).rejects.toMatchObject({status:422});
  });
  it('rejects multiple Part I headings without combining answer keys',async()=>{
    vi.resetAllMocks();mocks.destroy.mockResolvedValue(undefined);
    mocks.getText.mockImplementation(async({partial}:{partial:number[]})=>({total:2,pages:partial.map(num=>({num,text:'PHẦN I. TRẮC NGHIỆM'})),text:'PHẦN I. TRẮC NGHIỆM'}));
    await expect(extractTextFromPdf(new Uint8Array([1]))).rejects.toMatchObject({status:422});
  });
});
