import type {ExtractedDocxResult} from './wordExtractor';

export type DocxWorkerRequest = {buffer:ArrayBuffer};
export type DocxWorkerReply =
  | {kind:'success';result:ExtractedDocxResult}
  | {kind:'boundary';status:413|422;message:string}
  | {kind:'failure'};
