import { describe,it,expect } from 'vitest';
import {cloneIntentKey,readCloneIntent,validCloneRequest} from '@/utils/cloneIntent';
import {cloneIntentId} from '@/server/examClone';
const intent={actorId:'teacher',sourceId:'paper',revision:'a'.repeat(64),requestId:'b44f004a-5feb-4d12-9e81-01b05b44dffd'};
describe('clone intent identity',()=>{
  it('validates the account-bound frozen intent',()=>{
    expect(readCloneIntent(JSON.stringify(intent),'teacher')).toEqual(intent);
    expect(readCloneIntent(JSON.stringify(intent),'other')).toBeNull();
    expect(readCloneIntent('bad','teacher')).toBeNull();
    expect(readCloneIntent(JSON.stringify({...intent,revision:'old'}),'teacher')).toBeNull();
    expect(readCloneIntent(JSON.stringify({...intent,requestId:'bad'}),'teacher')).toBeNull();
    expect(validCloneRequest(null)).toBe(false);
    expect(cloneIntentKey('teacher')).not.toBe(cloneIntentKey('other'));
  });
  it('binds deterministic destination to each exact intent field',()=>{
    const args=[intent.actorId,intent.sourceId,intent.revision,intent.requestId,'Title'] as const;
    const id=cloneIntentId(...args);
    expect(cloneIntentId(...args)).toBe(id);
    expect(cloneIntentId(args[0],args[1],args[2],args[3].toUpperCase(),args[4])).toBe(id);
    for(let i=0;i<args.length;i++){
      const modified=[...args] as [string,string,string,string,string];
      modified[i]+='different';
      expect(cloneIntentId(...modified)).not.toBe(id);
    }
  });
});
