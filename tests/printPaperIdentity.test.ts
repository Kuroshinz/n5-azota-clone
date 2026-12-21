import {describe,it,expect} from 'vitest';
import {NextRequest} from 'next/server';
import {editorIdentityConflict} from '@/server/examEditorIdentity';
import {escapeHtmlText} from '@/utils/escapeHtmlText';
const request=(expected?:string)=>new NextRequest('http://localhost/api/exams/paper',{headers:expected===undefined?{}:{'x-zenox-expected-user':expected}});
describe('print paper identity and document escaping',()=>{
 it('allows an explicitly guest-bound paper read only for a guest and preserves legacy callers',()=>{
  expect(editorIdentityConflict(request(''),null,true)).toBeNull();
  expect(editorIdentityConflict(request(''),null)?.status).toBe(409);
  expect(editorIdentityConflict(request(''),'teacher',true)?.status).toBe(409);
  expect(editorIdentityConflict(request('teacher'),null,true)?.status).toBe(409);
  expect(editorIdentityConflict(request('teacher'),'other',true)?.status).toBe(409);
  expect(editorIdentityConflict(request('teacher'),'teacher',true)).toBeNull();
  expect(editorIdentityConflict(request(),null,true)).toBeNull();
 });
 it('escapes the exam title as literal HTML text rather than executable document markup',()=>{
  expect(escapeHtmlText('Zenox </title><script>QA</script> & "x" \'y\'')).toBe('Zenox &lt;/title&gt;&lt;script&gt;QA&lt;/script&gt; &amp; &quot;x&quot; &#39;y&#39;');
 });
});
