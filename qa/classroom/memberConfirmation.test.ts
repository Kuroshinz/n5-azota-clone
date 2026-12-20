import {expect,it,vi} from 'vitest';
import {NextRequest} from 'next/server';
import {POST} from '../../src/app/api/qa/classroom/route';
const remove=vi.hoisted(()=>vi.fn());
vi.mock('./guard',()=>({classroomQaEnabled:()=>true}));
vi.mock('../../src/server/authService',()=>({getAuthUser:async()=>({userId:'teacher'})}));
vi.mock('./service',()=>({ClassroomQA:class{removeMember=remove;close=async()=>undefined;}}));
const call=(expectedApprovalId:unknown)=>POST(new NextRequest('http://localhost/api/qa/classroom',{method:'POST',body:JSON.stringify({action:'remove_member',classId:'class',studentId:'student',expectedApprovalId})}));
it('binds teacher removal to the explicit approval shown in that workspace',async()=>{
 remove.mockResolvedValue(undefined);
 expect((await call('approval-1')).status).toBe(200);
 expect(remove).toHaveBeenCalledWith('teacher','class','student','approval-1');
 expect((await call(null)).status).toBe(200);
 expect(remove).toHaveBeenCalledWith('teacher','class','student',null);
});
it('rejects malformed confirmation before touching membership',async()=>{
 remove.mockClear();
 expect((await call({malformed:true})).status).toBe(400);
 expect(remove).not.toHaveBeenCalled();
});
