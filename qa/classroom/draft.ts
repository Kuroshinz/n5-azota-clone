import type { StudentAnswerValue } from '../../src/types/exam';

type Answers=Record<number,StudentAnswerValue>;
type Draft={version:string;answers:Answers;pending?:boolean};
type Question={id:number;type?:string;options:{key:string}[];subItems?:{key:string}[]};

export function parseClassroomDraft(raw:string):Draft|null {
  try {
    const value=JSON.parse(raw);
    if(!value||typeof value.version!=='string'||!/^[a-f0-9]{64}$/.test(value.version)||
      (value.pending!==undefined&&typeof value.pending!=='boolean')||
      !value.answers||typeof value.answers!=='object'||Array.isArray(value.answers))return null;
    if(Object.entries(value.answers).some(([id,answer])=>!/^[1-9]\d{0,8}$/.test(id)||
      (typeof answer!=='string'&&(!answer||typeof answer!=='object'||Array.isArray(answer)||
        Object.entries(answer).some(([key,part])=>!['a','b','c','d'].includes(key)||typeof part!=='boolean')))))return null;
    return {version:value.version,answers:value.answers,pending:value.pending};
  }catch{return null;}
}

export function inspectClassroomDraft(raw:string|null,version:string,questions:Question[]){
  if(raw===null)return {kind:'new'} as const;
  const stored=parseClassroomDraft(raw);
  if(!stored||stored.version!==version)return {kind:'protected'} as const;
  const byId=new Map(questions.map(q=>[String(q.id),q]));
  for(const [id,value] of Object.entries(stored.answers)){
    const q=byId.get(id);
    if(!q)return {kind:'protected'} as const;
    const valid=q.type==='true_false'
      ? typeof value==='object'&&Object.keys(value).every(key=>q.subItems?.some(s=>s.key===key))
      : typeof value==='string'&&(q.type==='short_answer'?value.length<=2000:!value||q.options.some(o=>o.key===value));
    if(!valid)return {kind:'protected'} as const;
  }
  return {kind:'resume',answers:stored.answers,pending:Boolean(stored.pending)} as const;
}

// Browser localStorage is shared across tabs. Avoid replacing a value that
// changed since this tab read it; the server remains the official grade source.
export function writeClassroomDraft(storage:Pick<Storage,'getItem'|'setItem'>,key:string,previous:string|null,draft:Draft){
  if(storage.getItem(key)!==previous)return {kind:'conflict'} as const;
  const raw=JSON.stringify(draft);
  storage.setItem(key,raw);
  return {kind:'saved',raw} as const;
}

export function removeClassroomDraft(storage:Pick<Storage,'getItem'|'removeItem'>,key:string,previous:string|null){
  if(storage.getItem(key)!==previous)return false;
  storage.removeItem(key);return true;
}
