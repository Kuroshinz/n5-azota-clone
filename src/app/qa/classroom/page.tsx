import { notFound } from 'next/navigation';
import { classroomQaEnabled } from '../../../../qa/classroom/guard';
import ClassroomWorkspace from './workspace';

export const dynamic='force-dynamic';
export default function ClassroomPage(){
  if(!classroomQaEnabled())notFound();
  return <ClassroomWorkspace/>;
}
