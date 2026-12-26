import {NextRequest} from 'next/server';
import {extractTextAndImagesFromDocx} from '@/parser/wordExtractor';
import {parseDocumentUpload} from '@/server/parserUpload';

export const dynamic='force-dynamic';
export const maxDuration=60;

export async function POST(request:NextRequest){
  return parseDocumentUpload(request,'docx',async buffer=>{
    const result=await extractTextAndImagesFromDocx(buffer,request.signal);
    return {text:result.rawText,imageCount:result.imageCount};
  });
}
