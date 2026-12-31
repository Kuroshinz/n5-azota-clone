import {describe,it,expect} from 'vitest';
import {groupReleaseNotes,releaseNotes,latestRelease} from '../src/utils/releaseNotes';

describe('daily public release history',()=>{
 it('groups multiple releases on the same day, retains all their IDs and current notification version',()=>{
   const older={...latestRelease,id:'2026.12.30.1',date:'2026-12-30'};
   const newer={...latestRelease,id:'2027.01.01.1',date:'2027-01-01'};
   const grouped=groupReleaseNotes([older,...releaseNotes,newer]);
   expect(grouped.map(day=>day.date)).toEqual(['2027-01-01','2026-12-31','2026-12-30']);
   expect(grouped[1].releases.map(release=>release.id)).toEqual(releaseNotes.map(release=>release.id));
   expect(latestRelease.id).toBe('2026.12.31.4');
 });
});
