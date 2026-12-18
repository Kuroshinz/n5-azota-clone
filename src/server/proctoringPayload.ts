import type {ProctoringEvent,ProctoringEventType,ProctoringReport} from '../types/proctoring';
import {isObject} from './submissionPayload';

const eventTypes=new Set<ProctoringEventType>(['out_screen','fullscreen_exit','inactivity','blur','visibility_hidden']);
// Client telemetry is advisory, not proof of compliance. Never discard a grade because it is damaged.
export function normalizeProctoringReport(input:unknown):ProctoringReport {
  const report=isObject(input)?input:{};
  let incomplete=report.telemetryIncomplete===true;
  const count=(v:unknown,integer=true)=>{
    if(typeof v==='number'&&Number.isFinite(v)&&v>=0&&v<=Number.MAX_SAFE_INTEGER&&(!integer||Number.isSafeInteger(v)))return v;
    incomplete=true;return 0;
  };
  const outScreenCount=count(report.outScreenCount),fullscreenExitCount=count(report.fullscreenExitCount);
  const totalOutDurationSeconds=count(report.totalOutDurationSeconds,false);
  const events:ProctoringEvent[]=[];
  if(!Array.isArray(report.events))incomplete=true;
  else {
    if(report.events.length>5000)incomplete=true;
    for(const event of report.events.slice(0,5000)){
      if(!isObject(event)||!eventTypes.has(event.type as ProctoringEventType)||typeof event.timestamp!=='number'||
        !Number.isFinite(event.timestamp)||event.timestamp<0||event.timestamp>8.64e15||
        (event.details!==undefined&&typeof event.details!=='string')){incomplete=true;continue;}
      const details=event.details as string|undefined;
      if(details!==undefined&&details.length>512)incomplete=true;
      events.push({type:event.type as ProctoringEventType,timestamp:event.timestamp,...(details===undefined?{}:{details:details.slice(0,512)})});
    }
  }
  return {outScreenCount,fullscreenExitCount,totalOutDurationSeconds,events,...(incomplete?{telemetryIncomplete:true}:{})};
}
export function readProctoringReport(raw:string):ProctoringReport{
  try{return normalizeProctoringReport(JSON.parse(raw));}catch{return normalizeProctoringReport(null);}
}
