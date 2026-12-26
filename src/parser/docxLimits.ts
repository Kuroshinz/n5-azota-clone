import JSZip from 'jszip';
import { checkDocumentInput, DocumentBoundaryError, documentTooLarge } from './documentLimits';

export const DOCX_LIMITS = {
  entries: 2048,
  expanded: 48 * 1024 * 1024,
  entry: 16 * 1024 * 1024,
  xml: 4 * 1024 * 1024,
};
type Limits = typeof DOCX_LIMITS;
const invalid = (): never => {
  throw new DocumentBoundaryError(422, 'Cấu trúc tệp Word không hợp lệ hoặc không được hỗ trợ. Hãy lưu lại dưới dạng .docx.');
};

/** Inspect directory and local headers before offering the archive to JSZip.
 * Accept standard single-disk, STORE/DEFLATE Office packages, not ZIP64.
 */
export function inspectDocx(buffer: ArrayBuffer | Uint8Array, limits = DOCX_LIMITS) {
  const bytes = buffer instanceof Uint8Array ? buffer : new Uint8Array(buffer);
  checkDocumentInput(bytes.byteLength);
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const u16 = (n: number) => view.getUint16(n, true);
  const u32 = (n: number) => view.getUint32(n, true);
  let end = bytes.length - 22;
  for (; end >= Math.max(0, bytes.length - 65557); end--) {
    if (u32(end) === 0x06054b50 && end + 22 + u16(end + 20) === bytes.length) break;
  }
  if (end < 0 || end < bytes.length - 65557) return invalid();
  const count = u16(end + 10), start = u32(end + 16), size = u32(end + 12);
  if (u16(end + 4) || u16(end + 6) || u16(end + 8) !== count || !count ||
      count === 0xffff || start + size !== end) return invalid();
  if (count > limits.entries) documentTooLarge('Tệp Word chứa quá nhiều thành phần.');
  let pos = start, total = 0;
  const names = new Set<string>(), intervals: [number, number][] = [];
  for (let i = 0; i < count; i++) {
    if (pos + 46 > end || u32(pos) !== 0x02014b50) return invalid();
    const flags = u16(pos + 8), method = u16(pos + 10);
    const compressed = u32(pos + 20), expanded = u32(pos + 24);
    const nameLength = u16(pos + 28), extraLength = u16(pos + 30), commentLength = u16(pos + 32);
    const local = u32(pos + 42), next = pos + 46 + nameLength + extraLength + commentLength;
    if (!nameLength || nameLength > 1024 || next > end || u16(pos + 34) ||
        flags & 0x2041 || (method !== 0 && method !== 8) ||
        compressed === 0xffffffff || expanded === 0xffffffff || local + 30 > start) return invalid();
    const rawName = bytes.subarray(pos + 46, pos + 46 + nameLength);
    // Raw byte identity also works for non-ASCII names; OOXML part extensions are ASCII.
    const name = Array.from(rawName, b => String.fromCharCode(b)).join('');
    if (names.has(name) || name.startsWith('/') || name.includes('\\') ||
        name.includes('\0') || name.split('/').includes('..') || name.split('/').includes('.')) return invalid();
    names.add(name);
    if (u32(local) !== 0x04034b50 || u16(local + 6) !== flags || u16(local + 8) !== method ||
        u16(local + 26) !== nameLength) return invalid();
    const nameStart = local + 30, dataStart = nameStart + nameLength + u16(local + 28);
    if (dataStart + compressed > start || !rawName.every((b, j) => b === bytes[nameStart + j])) return invalid();
    if (!(flags & 8) && (u32(local + 18) !== compressed || u32(local + 22) !== expanded)) return invalid();
    if (method === 0 && compressed !== expanded) return invalid();
    if (name.endsWith('/') && expanded !== 0) return invalid();
    const max = /\.(?:xml|rels)$/i.test(name) ? limits.xml : limits.entry;
    total += expanded;
    if (expanded > max || total > limits.expanded) documentTooLarge('Dung lượng giải nén của tệp Word vượt giới hạn.');
    intervals.push([local, dataStart + compressed]);
    pos = next;
  }
  if (pos !== end || !names.has('[Content_Types].xml') || !names.has('word/document.xml')) return invalid();
  intervals.sort((a, b) => a[0] - b[0]);
  for (let i = 1; i < intervals.length; i++) if (intervals[i][0] < intervals[i-1][1]) return invalid();
  return { count, total };
}

/** Metadata is not trusted as an actual expansion limit. Drain each entry
 * incrementally and stop if the actual bytes exceed the policy. Never collect
 * the inflated archive in memory merely to validate it.
 */
export async function validateDocxArchive(buffer: ArrayBuffer | Uint8Array, limits = DOCX_LIMITS, signal?: AbortSignal): Promise<JSZip> {
  signal?.throwIfAborted();
  const declared = inspectDocx(buffer, limits);
  try {
    const zip = await JSZip.loadAsync(buffer, { createFolders: false, checkCRC32: false });
    signal?.throwIfAborted();
    const entries = Object.values(zip.files);
    if (entries.length !== declared.count) return invalid();
    let total = 0;
    for (const entry of entries) {
      signal?.throwIfAborted();
      if (entry.name.startsWith('/') || entry.name.includes('\\') ||
          entry.name.split('/').some(p => p === '..' || p === '.')) return invalid();
      const max = /\.(?:xml|rels)$/i.test(entry.name) ? limits.xml : limits.entry;
      // JSZip supports this in both Node and browsers; its declarations omit it.
      const stream = (entry as unknown as {internalStream(type: 'uint8array'): JSZip.JSZipStreamHelper<Uint8Array>}).internalStream('uint8array');
      let actual = 0, stopped = false;
      await new Promise<void>((resolve, reject) => {
        const cleanup = () => signal?.removeEventListener('abort', abort);
        const fail = (error: unknown) => {
          if (stopped) return;
          stopped = true;
          cleanup();
          stream.pause();
          reject(error);
        };
        const abort = () => fail(signal?.reason);
        signal?.addEventListener('abort', abort, {once:true});
        if (signal?.aborted) { abort(); return; }
        stream.on('data', chunk => {
          if (stopped) return;
          actual += chunk.byteLength;
          total += chunk.byteLength;
          if (actual > max || total > limits.expanded) {
            fail(new DocumentBoundaryError(413, 'Dung lượng giải nén thực tế của tệp Word vượt giới hạn. Hãy chia tài liệu thành các tệp nhỏ hơn.'));
          }
        }).on('error', fail).on('end', () => {cleanup();if(!stopped)resolve();}).resume();
      });
      signal?.throwIfAborted();
      if (entry.dir && actual !== 0) return invalid();
    }
    if (total !== declared.total || !zip.file('word/document.xml') || !zip.file('[Content_Types].xml')) return invalid();
    return zip;
  } catch (error) {
    signal?.throwIfAborted();
    if (error instanceof DocumentBoundaryError) throw error;
    return invalid();
  }
}
