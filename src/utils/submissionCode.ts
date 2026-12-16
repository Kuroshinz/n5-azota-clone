// Display only. All lookups, permissions and links retain the original ID.
export function submissionCode(id:string):string {
  if (!id) return '—';
  const letters = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
  let a = 2166136261, b = 5381;
  for (let i=0;i<id.length;i++) {
    a = Math.imul(a ^ id.charCodeAt(i),16777619);
    b = Math.imul(b,33) ^ id.charCodeAt(i);
  }
  let value = (a >>> 0) * 65536 + ((b ^ (b >>> 16)) & 65535);
  let result = '';
  for (let i=0;i<8;i++) {
    result += letters[value % letters.length];
    value = Math.floor(value / letters.length);
  }
  return result.slice(0,4) + '-' + result.slice(4);
}
