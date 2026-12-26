import {describe,it,expect} from 'vitest';
import {DEFAULT_EXAM_SETTINGS,type Exam} from '@/types/exam';
import {teacherEditDraftKey,draftFromSavedExam,serializeTeacherEditDraft,readTeacherEditDraft,pinChangePending} from '@/utils/teacherEditDraft';
const exam:Exam={id:'paper:1',title:'Saved',durationMinutes:30,totalQuestions:1,isPublic:false,createdAt:'2026-12-26T00:00:00.000Z',editRevision:'a'.repeat(64),
  settings:{...DEFAULT_EXAM_SETTINGS,password:'••••••••'},questions:[{id:1,rawText:'Q',content:'Q',score:10,options:[{key:'A',content:'A'},{key:'B',content:'B'}],correctAnswer:'A'}]};
describe('revision-bound teacher editing draft',()=>{
  it('serializes unfinished edits, revision and exact question IDs without PIN contents or digest',()=>{
    const saved=draftFromSavedExam('actor',exam);
    const draft={...saved,title:'Local',questions:[{...exam.questions[0],score:0}, {...exam.questions[0],id:8,content:''}],
      settings:{...saved.settings,password:'local-fake-pin'},pinReviewNeeded:true};
    const raw=serializeTeacherEditDraft(draft),restored=readTeacherEditDraft(raw,'actor',exam.id)!;
    expect(raw).not.toContain('local-fake-pin');expect(raw).not.toContain('"password"');
    expect(restored).toEqual({...draft,settings:saved.settings});expect(restored.revision).toBe(exam.editRevision);
    expect(pinChangePending(draft.settings,exam.settings)).toBe(true);
    expect(pinChangePending({...exam.settings!,password:'••••••••'},exam.settings)).toBe(false);
    expect(pinChangePending({...exam.settings!,removePin:true},exam.settings)).toBe(true);
  });
  it('rejects corrupt, foreign, duplicate-ID or secret-containing drafts and preserves the revision for comparison',()=>{
    const draft=draftFromSavedExam('actor',exam),raw=serializeTeacherEditDraft(draft);
    expect(readTeacherEditDraft(raw,'actor',exam.id)).toEqual(draft);
    expect(readTeacherEditDraft(raw,'other',exam.id)).toBeNull();expect(readTeacherEditDraft(raw,'actor','other')).toBeNull();
    expect(readTeacherEditDraft('{broken','actor',exam.id)).toBeNull();
    expect(readTeacherEditDraft(JSON.stringify({...draft,revision:'old'}),'actor',exam.id)).toBeNull();
    expect(readTeacherEditDraft(JSON.stringify({...draft,questions:[exam.questions[0],exam.questions[0]]}),'actor',exam.id)).toBeNull();
    expect(readTeacherEditDraft(JSON.stringify({...draft,settings:{...draft.settings,pinDigest:'secret'}}),'actor',exam.id)).toBeNull();
    expect(teacherEditDraftKey('a:b','c')).not.toBe(teacherEditDraftKey('a','b:c'));
  });
});
