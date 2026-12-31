import {describe,it,expect} from 'vitest';
import {groupReleaseNotes,releaseNotes,latestRelease,type ReleaseNote} from '../src/utils/releaseNotes';

describe('daily public release history',()=>{
 it('groups multiple releases per day and preserves every release in newest-day order',()=>{
   const note=(id:string,date:string):ReleaseNote=>({id,date,title:id,summary:'example',changes:['change']});
   const before=note('2026.12.30.1','2026-12-30'),first=note('2026.12.31.2','2026-12-31'),second=note('2026.12.31.1','2026-12-31'),after=note('2027.01.01.1','2027-01-01');
   const grouped=groupReleaseNotes([before,first,second,after]);
   expect(grouped.map(day=>day.date)).toEqual(['2027-01-01','2026-12-31','2026-12-30']);
   expect(grouped[1].releases.map(release=>release.id)).toEqual([first.id,second.id]);
   expect(groupReleaseNotes(releaseNotes).flatMap(day=>day.releases).length).toBe(releaseNotes.length);
   expect(latestRelease.id).toBe(releaseNotes[0].id);
 });
});
