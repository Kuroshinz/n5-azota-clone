import {describe,expect,it,vi} from 'vitest';
import JSZip from 'jszip';
import {DOCX_LIMITS,inspectDocx,validateDocxArchive} from '../src/parser/docxLimits';
import {extractTextAndImagesFromDocx} from '../src/parser/wordExtractor';

async function fixture(payload = 'QA fixture', streamFiles = false, compression:'STORE'|'DEFLATE'='DEFLATE') {
  const zip = new JSZip();
  zip.file('[Content_Types].xml','<Types/>');
  zip.file('word/document.xml',payload);
  return zip.generateAsync({type:'nodebuffer',compression,streamFiles});
}
function centralEntry(bytes: Buffer, name: string) {
  const end=bytes.length-22;
  let cursor=bytes.readUInt32LE(end+16);
  for(let i=0;i<bytes.readUInt16LE(end+10);i++){
    if(bytes.subarray(cursor+46,cursor+46+bytes.readUInt16LE(cursor+28)).toString()===name)return cursor;
    cursor+=46+bytes.readUInt16LE(cursor+28)+bytes.readUInt16LE(cursor+30)+bytes.readUInt16LE(cursor+32);
  }
  throw Error('fixture part missing');
}
function changeClaim(bytes:Buffer, size:number) {
  const central=centralEntry(bytes,'word/document.xml');
  bytes.writeUInt32LE(size,central+24);
  bytes.writeUInt32LE(size,bytes.readUInt32LE(central+42)+22);
}
describe('DOCX bounded archive parsing',()=>{
  it.each([false,true])('accepts actual DEFLATE and data descriptors=%s',async stream=>{
    const bytes=await fixture('Tiếng Việt',stream);
    const padded=Buffer.concat([Buffer.alloc(7),bytes,Buffer.alloc(11)]);
    const view=padded.subarray(7,7+bytes.length);
    const zip=await validateDocxArchive(view);
    expect(await zip.file('word/document.xml')!.async('string')).toBe('Tiếng Việt');
  });
  it('accepts STORE',async()=>expect(await validateDocxArchive(await fixture('ok',false,'STORE'))).toBeTruthy());
  it('rejects declared oversized XML before parsing',async()=>{
    const bytes=await fixture();
    changeClaim(bytes,DOCX_LIMITS.xml+1);
    expect(()=>inspectDocx(bytes)).toThrow(/giải nén/);
    await expect(extractTextAndImagesFromDocx(bytes)).rejects.toMatchObject({status:413});
  });
  it('rejects actual expansion despite understated header, using a small fixture and reduced threshold',async()=>{
    const bytes=await fixture('A'.repeat(2048));
    changeClaim(bytes,128);
    const limits={...DOCX_LIMITS,xml:512};
    expect(inspectDocx(bytes,limits).total).toBeLessThan(512);
    await expect(validateDocxArchive(bytes,limits)).rejects.toMatchObject({status:413});
  });
  it('rejects mismatched lengths even if actual expansion below threshold',async()=>{
    const bytes=await fixture('A'.repeat(100));
    changeClaim(bytes,99);
    await expect(validateDocxArchive(bytes)).rejects.toMatchObject({status:422});
  });
  it('rejects bad offsets and mismatched local name',async()=>{
    const bytes=await fixture();
    const central=centralEntry(bytes,'word/document.xml');
    bytes[bytes.readUInt32LE(central+42)+30]=0x78;
    await expect(validateDocxArchive(bytes)).rejects.toMatchObject({status:422});
    bytes.writeUInt32LE(0xffffffff,central+42);
    await expect(validateDocxArchive(bytes)).rejects.toMatchObject({status:422});
  });
  it('stops an already cancelled Word import before opening the archive',async()=>{
    const bytes=await fixture();
    const controller=new AbortController();controller.abort();
    const load=vi.spyOn(JSZip,'loadAsync');
    try {
      await expect(extractTextAndImagesFromDocx(bytes,controller.signal)).rejects.toMatchObject({name:'AbortError'});
      expect(load).not.toHaveBeenCalled();
    }finally{load.mockRestore();}
  });
  it('stops after archive open when the operation was cancelled',async()=>{
    const bytes=await fixture(),controller=new AbortController();
    const actual=JSZip.loadAsync.bind(JSZip);
    const load=vi.spyOn(JSZip,'loadAsync').mockImplementationOnce(async(...args)=>{
      const zip=await actual(...args);controller.abort();return zip;
    });
    try{await expect(validateDocxArchive(bytes,DOCX_LIMITS,controller.signal)).rejects.toMatchObject({name:'AbortError'});}
    finally{load.mockRestore();}
  });
  it('rejects cumulative expansion and file count',async()=>{
    const bytes=await fixture('QA fixture');
    expect(()=>inspectDocx(bytes,{...DOCX_LIMITS,expanded:8})).toThrow(/giải nén/);
    expect(()=>inspectDocx(bytes,{...DOCX_LIMITS,entries:1})).toThrow(/quá nhiều/);
  });
});
