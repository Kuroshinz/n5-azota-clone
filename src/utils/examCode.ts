const ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

// Stable for existing exams. The database primary key never changes.
export function examCode(id?: string | null): string {
  if (!id) return '—';
  let high = 2166136261, low = 5381;
  for (let i = 0; i < id.length; i++) {
    high = Math.imul(high ^ id.charCodeAt(i), 16777619);
    low = Math.imul(low ^ id.charCodeAt(i), 2246822519);
  }
  let bits = (high >>> 0) * 256 + ((low ^ (low >>> 16)) & 255);
  let code = '';
  for (let i = 0; i < 8; i++) {
    code = ALPHABET[bits % 32] + code;
    bits = Math.floor(bits / 32);
  }
  return code.slice(0,4) + '-' + code.slice(4);
}

export function normalizeExamCode(input: string): string | null {
  const value = input.trim().toUpperCase();
  if (!/^[A-HJ-NP-Z2-9]{4}-?[A-HJ-NP-Z2-9]{4}$/.test(value)) return null;
  const raw = value.replace('-', '');
  return raw.slice(0,4) + '-' + raw.slice(4);
}

export function examSharePath(id: string): string {
  return '/exam/code/' + examCode(id);
}

export function examEntryPath(input: string): string | null {
  let value = input.trim();
  if (!value) return null;
  if (/^https?:\/\//i.test(value)) {
    try { value = new URL(value).pathname; } catch { return null; }
  }
  const shared = value.match(/^\/exam\/code\/([^/]+)\/?$/);
  if (shared) {
    const code = normalizeExamCode(shared[1]);
    return code ? '/exam/code/' + code : null;
  }
  const old = value.match(/^\/exam\/([^/]+)\/?$/);
  if (old) return '/exam/' + encodeURIComponent(old[1]);
  const code = normalizeExamCode(value);
  if (code) return '/exam/code/' + code;
  if (/^[A-Za-z0-9_-]{1,200}$/.test(value)) return '/exam/' + encodeURIComponent(value);
  return null;
}

export function resolveExamCode(ids: string[], input: string): string | null {
  const code = normalizeExamCode(input);
  if (!code) return null;
  const matches = ids.filter(id => examCode(id) === code);
  // Never choose a random exam when two codes collide.
  return matches.length === 1 ? matches[0] : null;
}
