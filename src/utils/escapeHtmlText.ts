// Escape untrusted text interpolated in generated HTML documents.
export function escapeHtmlText(value:string):string {
  return value.replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]!));
}
