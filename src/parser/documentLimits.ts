// Shared browser/server policy. Reject instead of truncating an exam.
export const MAX_DOCUMENT_INPUT_BYTES = 32 * 1024 * 1024;
export const MAX_DOCUMENT_TEXT_CHARS = 8 * 1024 * 1024;
export const MAX_PDF_PAGES = 300;

export class DocumentBoundaryError extends Error {
  constructor(readonly status: 413 | 422, message: string) {
    super(message);
    this.name = 'DocumentBoundaryError';
  }
}
export function documentTooLarge(detail: string): never {
  throw new DocumentBoundaryError(413, detail + ' Hãy chia tài liệu thành các tệp nhỏ hơn.');
}
export function checkDocumentInput(bytes: number) {
  if (bytes > MAX_DOCUMENT_INPUT_BYTES) documentTooLarge('Tệp vượt quá 32 MiB.');
}
export function checkDocumentText(chars: number) {
  if (chars > MAX_DOCUMENT_TEXT_CHARS) documentTooLarge('Nội dung tài liệu sau chuyển đổi quá lớn (8 triệu ký tự).');
}

/** Old drafts can still be reduced even if they predate the source cap. */
export function checkSourceEdit(previousChars:number,nextChars:number) {
  if(nextChars>=previousChars)checkDocumentText(nextChars);
}

export type PdfPageRange = { start: number; end: number };
/** Empty means all pages. A range is inclusive and cannot silently clamp. */
export function parsePdfPageRange(value: string): PdfPageRange | undefined {
  if (!value.trim()) return;
  const match=/^\s*(\d{1,3})(?:\s*[-–]\s*(\d{1,3}))?\s*$/.exec(value);
  const start=Number(match?.[1]),end=Number(match?.[2]??match?.[1]);
  if(!match||start<1||end<start||end>MAX_PDF_PAGES)
    throw new DocumentBoundaryError(422,'Khoảng trang PDF không hợp lệ. Nhập ví dụ 1-4 hoặc 5.');
  return {start,end};
}

