import qrcode from '@/vendor/qrcode-generator/qrcode.mjs';

export type ExamShareQr = { size: number; path: string };

export function encodeExamShareQr(value: string): ExamShareQr {
  const url = new URL(value);
  if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password ||
      !/^\/exam\/code\/[A-Z2-9]{4}-[A-Z2-9]{4}$/.test(url.pathname) ||
      url.search || url.hash || url.href.length > 512) {
    throw new Error('Invalid exam share URL');
  }
  const qr = qrcode(0, 'M');
  qr.addData(url.href, 'Byte');
  qr.make();
  const count = qr.getModuleCount();
  const path: string[] = [];
  // Four-module quiet zone; a compact SVG path with a white background.
  for (let row = 0; row < count; row++) {
    for (let col = 0; col < count; col++) {
      if (qr.isDark(row, col)) path.push('M' + (col + 4) + ' ' + (row + 4) + 'h1v1h-1z');
    }
  }
  return {size: count + 8, path: path.join('')};
}
