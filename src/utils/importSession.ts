/** A file reader may finish after the teacher cancels or opens another file.
 * Only the latest operation is allowed to change source or progress. */
export function createImportSession() {
  let current: AbortController | null = null;
  const cancel=()=>{
    const previous=current;
    current=null;
    previous?.abort();
  };
  return {
    active:()=>current!==null,
    cancel,
    start(){
      cancel();
      const controller=new AbortController();
      current=controller;
      const isCurrent=()=>current===controller&&!controller.signal.aborted;
      return {
        signal:controller.signal,
        isCurrent,
        finish(){
          if(!isCurrent())return false;
          current=null;
          return true;
        },
      };
    },
  };
}
