import {describe,it,expect} from 'vitest';
import {DEFAULT_EXAM_SETTINGS} from '@/types/exam';
import {hasTeacherCreateDraft,readTeacherCreateDraft,serializeTeacherCreateDraft,teacherCreateDraftKey,type TeacherCreateDraft} from '@/utils/teacherCreateDraft';
const base:TeacherCreateDraft={actorId:'teacher',title:'',rawText:'',durationMinutes:45,isPublic:true,inputMode:'upload',settings:DEFAULT_EXAM_SETTINGS,pinOmitted:false,edited:null};
describe('teacher create draft',()=>{
  it('preserves unfinished review, source divergence, order, privacy and settings without storing any PIN',()=>{
    const draft:TeacherCreateDraft={...base,title:'QA',rawText:'new source',durationMinutes:32,isPublic:false,inputMode:'text',
      settings:{...DEFAULT_EXAM_SETTINGS,password:'fake-secret-only',shuffleQuestions:true,showResultAfterSubmit:'hidden'},
      edited:{source:'old source',questions:[
        {id:42,rawText:'Q2',content:'',score:0,type:'true_false',options:[],subItems:[{key:'a',content:'Incomplete'}]},
        {id:1,rawText:'Q1',content:'Example',score:2,options:[{key:'A',content:'a'}],correctAnswer:'A'},
      ]}};
    const raw=serializeTeacherCreateDraft(draft);
    expect(raw).not.toContain('fake-secret-only');expect(raw).not.toContain('"password"');
    const restored=readTeacherCreateDraft(raw,'teacher')!;
    expect(restored).toEqual({...draft,settings:{...draft.settings,password:undefined},pinOmitted:true});
    expect(restored.edited?.questions.map(q=>q.id)).toEqual([42,1]);
    expect(restored.edited?.source).not.toBe(restored.rawText);
    expect(hasTeacherCreateDraft(restored)).toBe(true);
  });
  it('refuses malformed, cross-actor, PIN-containing and duplicate-ID records rather than silently repairing',()=>{
    const raw=serializeTeacherCreateDraft(base);
    expect(readTeacherCreateDraft(raw,'other')).toBeNull();
    expect(readTeacherCreateDraft('broken','teacher')).toBeNull();
    expect(teacherCreateDraftKey('teacher')).not.toBe(teacherCreateDraftKey('other'));
    expect(readTeacherCreateDraft(JSON.stringify({...base,settings:{...base.settings,password:'bad'}}),'teacher')).toBeNull();
    const q={id:1,rawText:'Q',content:'Q',score:1,options:[]};
    expect(readTeacherCreateDraft(JSON.stringify({...base,edited:{source:'x',questions:[q,q]}}),'teacher')).toBeNull();
    expect(readTeacherCreateDraft(JSON.stringify({...base,edited:{source:'x',questions:[{...q,options:null}]}}),'teacher')).toBeNull();
    expect(hasTeacherCreateDraft(base)).toBe(false);
    expect(hasTeacherCreateDraft({...base,isPublic:false})).toBe(true);
    expect(hasTeacherCreateDraft({...base,pinOmitted:true})).toBe(true);
  });
});
