import { PDFParse } from 'pdf-parse';
import { checkDocumentInput, checkDocumentText, DocumentBoundaryError, documentTooLarge, MAX_PDF_PAGES } from './documentLimits';
import { parseExamText } from './examParser';
import {cleanPdfExamText} from './pdfTextCleanup';
export {cleanPdfExamText,normalizePdfInlineChoices} from './pdfTextCleanup';

export interface ExtractedPdfResult {
  rawText: string;
  pageCount: number;
  questionCount: number;
  emptyPageNumbers: number[];
}

// The browser engine is served from the bundled, same-origin worker.
// Node retains its packaged worker (traced by Next).
export function initializePdfWorker() {
  if (typeof window !== 'undefined') PDFParse.setWorker(new URL('/pdf.worker.min.mjs',window.location.origin).href);
}

/**
 * Extracts raw text from a PDF Buffer or ArrayBuffer, performs intelligent cleaning,
 * and counts detected questions.
 */
export async function extractTextFromPdf(
  buffer: ArrayBuffer | Buffer | Uint8Array,
  onProgress?: (step: string) => void,
  signal?: AbortSignal,
  countQuestions=true
): Promise<ExtractedPdfResult> {
  let parser: PDFParse | undefined;
  try {
    signal?.throwIfAborted();
    checkDocumentInput(buffer.byteLength);
    initializePdfWorker();

    if (onProgress) onProgress('Đang chuẩn bị bộ giải mã PDF...');

    const uint8Data =
      buffer instanceof Uint8Array
        ? buffer
        : buffer instanceof ArrayBuffer
        ? new Uint8Array(buffer)
        : new Uint8Array(buffer);

    parser = new PDFParse({ data: uint8Data });

    if (onProgress) onProgress('Đang đọc các trang tài liệu PDF...');
    // Read a single page to discover the actual page count; stop before
    // extracting the remainder of an oversized document. Extract in bounded
    // batches to avoid accumulating the whole PDF before checking text size.
    signal?.throwIfAborted();
    const first = await parser.getText({partial: [1]});
    signal?.throwIfAborted();
    const pageCount = first.total;
    if (!Number.isSafeInteger(pageCount) || pageCount < 1) throw new DocumentBoundaryError(422, 'PDF không có số trang hợp lệ.');
    if (pageCount > MAX_PDF_PAGES) documentTooLarge('PDF vượt quá 300 trang.');
    if (first.pages.length !== 1 || first.pages[0].num !== 1) throw new DocumentBoundaryError(422, 'Không thể đọc trang đầu tiên của PDF.');
    const emptyPageNumbers = first.pages.filter(page => typeof page.text === 'string' && !page.text.trim()).map(page => page.num);
    const chunks = [first.text || ''];
    let chars = chunks[0].length;
    checkDocumentText(chars);
    for (let start = 2; start <= pageCount; start += 8) {
      const partial = Array.from({length: Math.min(8, pageCount - start + 1)}, (_, i) => start + i);
      signal?.throwIfAborted();
      const result = await parser.getText({partial});
      signal?.throwIfAborted();
      if (result.total !== pageCount || result.pages.length !== partial.length) throw new DocumentBoundaryError(422, 'Không thể đọc đầy đủ các trang PDF.');
      const chunk = result.text || '';
      chars += chunk.length + 2;
      checkDocumentText(chars);
      emptyPageNumbers.push(...result.pages.filter(page => page && typeof page.text === 'string' && !page.text.trim()).map(page => page.num));
      chunks.push(chunk);
    }

    if (onProgress) onProgress(`Đang xử lý và chuẩn hóa ${pageCount} trang văn bản...`);
    signal?.throwIfAborted();
    const cleanedText = cleanPdfExamText(chunks.join('\n\n'));
    checkDocumentText(cleanedText.length);

    // Estimate number of recognized questions using examParser
    const questionCount=countQuestions?parseExamText(cleanedText).questions.length:0;
    if (onProgress&&countQuestions) onProgress(`Hoàn tất nhận diện ${questionCount} câu hỏi!`);

    return {
      rawText: cleanedText,
      pageCount,
      questionCount,
      emptyPageNumbers,
    };
  } catch (err: any) {
    signal?.throwIfAborted();
    if (err instanceof DocumentBoundaryError) throw err;
    console.error('Lỗi khi trích xuất PDF.');
    throw new Error(`Không thể trích xuất nội dung từ file PDF: ${err.message || 'Lỗi không xác định'}`);
  } finally {
    if (parser) await parser.destroy().catch(() => { /* Do not mask extraction failure. */ });
  }
}
