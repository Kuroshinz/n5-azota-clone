export type MarkdownImagePart =
  | {kind:'text'; value:string}
  | {kind:'image'; value:string; alt:string; src:string};

/** Preserve an image as opaque data, including balanced URL parentheses.
 * Scan each candidate once; malformed markup remains literal text.
 */
export function splitMarkdownImages(text:string):MarkdownImagePart[] {
  if (!text.includes('![')) return [{kind:'text',value:text}];
  const result:MarkdownImagePart[]=[];
  const start=/!\[([^\]\r\n]{0,1024})\]\(/g;
  let cursor=0,match:RegExpExecArray|null;
  while((match=start.exec(text))!==null){
    const urlStart=start.lastIndex;
    let end=urlStart,depth=1;
    while(end<text.length&&text[end]!=='\r'&&text[end]!=='\n'){
      if(text[end]==='(')depth++;
      else if(text[end]===')'&&--depth===0)break;
      end++;
    }
    if(depth!==0){
      // Avoid repeatedly scanning an unterminated candidate on this line.
      start.lastIndex=end+1;
      continue;
    }
    if(cursor<match.index)result.push({kind:'text',value:text.slice(cursor,match.index)});
    result.push({kind:'image',value:text.slice(match.index,end+1),alt:match[1],src:text.slice(urlStart,end)});
    cursor=end+1;
    start.lastIndex=cursor;
  }
  if(cursor<text.length)result.push({kind:'text',value:text.slice(cursor)});
  return result;
}
