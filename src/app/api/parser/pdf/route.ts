import {NextRequest} from 'next/server';
import {extractTextFromPdf} from '@/parser/pdfExtractor';
import {parsePdfPageRange} from '@/parser/documentLimits';
import {parseDocumentUpload} from '@/server/parserUpload';

export const dynamic='force-dynamic';
export const maxDuration=60;

export async function POST(request:NextRequest){
  return parseDocumentUpload(request,'pdf',async buffer=>{
    const result=await extractTextFromPdf(buffer,undefined,request.signal,true,parsePdfPageRange(request.nextUrl.searchParams.get('pages')??''));
    return {text:result.rawText,pageCount:result.pageCount,questionCount:result.questionCount,emptyPageNumbers:result.emptyPageNumbers};
  });
}
