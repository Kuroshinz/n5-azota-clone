// Minimal typed surface used by Zenox; upstream MIT implementation is unchanged.
interface QRCode {
  addData(data: string, mode?: 'Byte' | 'Numeric' | 'Alphanumeric' | 'Kanji'): void;
  make(): void;
  getModuleCount(): number;
  isDark(row: number, col: number): boolean;
}
export default function qrcode(typeNumber: number, correction: 'L'|'M'|'Q'|'H'): QRCode;
