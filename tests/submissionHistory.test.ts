import {describe,it,expect} from 'vitest';
import {latestAccountScores,groupExamHistory} from '../src/utils/submissionHistory';
const row=(id:string,userId:string|null,score:number,day:number,examId='paper')=>({id,userId,studentName:'Cùng tên',score,totalScore:10,examId,submittedAt:new Date(Date.UTC(2026,11,day)).toISOString()});
describe('latest score per verified account, not best score or display name',()=>{
 it('uses a lower latest score, keeps distinct accounts with the same name, and excludes legacy guests',()=>{
  const rows=[row('a-high','a',10,1),row('b','b',8,2),row('a-low','a',4,3),row('guest',null,10,4)];
  expect(latestAccountScores(rows).map(x=>[x.id,x.score])).toEqual([['b',8],['a-low',4]]);
  expect(rows).toHaveLength(4);
 });
 it('breaks an equal timestamp deterministically without choosing the highest score',()=>{
  expect(latestAccountScores([row('a','x',10,1),row('z','x',0,1)]).map(x=>x.id)).toEqual(['z']);
 });
 it('groups by exam ID, preserves every prior attempt, and orders groups newest first',()=>{
  const rows=[row('old','a',10,1),row('other','a',8,2,'second'),row('new','a',4,3)];
  const grouped=groupExamHistory(rows);
  expect(grouped.map(x=>[x.latest.id,x.attempts.map(y=>y.id)])).toEqual([['new',['new','old']],['other',['other']]]);
  expect(rows.map(r=>r.id)).toEqual(['old','other','new']);
 });
});
