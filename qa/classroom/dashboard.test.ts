import {describe,it,expect} from 'vitest';
import {classroomDashboard,classroomOptions,classroomAssignments} from './dashboard';
describe('Classroom dashboard',()=>{
  const classes=[{id:'a',name:'11A1'},{id:'b',name:'11A2'}];
  const assigned=[{class_id:'a',class_name:'11A1',submitted_count:2},{class_id:'b',class_name:'11A2',submitted_count:7},{class_id:'a',class_name:'11A1',submitted_count:3}];
  const data={classes,members:[{class_id:'a'},{class_id:'a'},{class_id:'b'}],joinRequests:[{class_id:'b'}],owned:assigned};
  it('counts only the selected managed class',()=>{
    expect(classroomDashboard('a',data)).toEqual({id:'a',name:'11A1',members:2,pending:0,assignments:2,submissions:5});
    expect(classroomDashboard('b',data)?.submissions).toBe(7);
    expect(classroomDashboard('b',data)?.pending).toBe(1);
    expect(classroomDashboard('missing',data)).toBeNull();
  });
  it('keeps distinct classes with the same display name and historical assignments after leaving',()=>{
    expect(classroomOptions([{class_id:'c',class_name:'11A1'}],assigned)).toEqual([{id:'a',name:'11A1'},{id:'c',name:'11A1'},{id:'b',name:'11A2'}]);
  });
  it('filters on identity and supports the all-class view',()=>{
    expect(classroomAssignments('a',assigned)).toEqual([assigned[0],assigned[2]]);
    expect(classroomAssignments('',assigned)).toEqual(assigned);
    expect(classroomAssignments('unknown',assigned)).toEqual([]);
  });
});
