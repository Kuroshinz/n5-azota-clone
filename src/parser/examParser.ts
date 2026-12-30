/**
 * Accurately distribute a target total score (default: 10.00) across N questions
 * ensuring the sum of scores is EXACTLY targetTotalScore with zero round-off drift.
 * (e.g. for 68 questions: 48 questions receive 0.15 and 20 receive 0.14 -> exactly 10.00)
 */
export function distributeExamScores(totalQuestions: number, targetTotalScore = 10): number[] {
  if (totalQuestions <= 0) return [];
  const targetCents = Math.round(targetTotalScore * 100);
  const baseCents = Math.floor(targetCents / totalQuestions);
  const remainderCents = targetCents % totalQuestions;

  return Array.from({ length: totalQuestions }, (_, i) => {
    const cents = i < remainderCents ? baseCents + 1 : baseCents;
    return Number((cents / 100).toFixed(2));
  });
}

import { Exam, Option, OptionKey, Question, QuestionType, SubQuestionItem } from '../types/exam';
import { normalizeMathFormulas } from './mathConverter';

/**
 * Parses Vietnamese examination text (from plain text or DOCX conversion)
 * into a structured Exam domain model supporting Part I (Multiple Choice),
 * Part II (True/False with 4 sub-items), and Part III (Short Answer).
 */

const OPTION_KEYS: OptionKey[] = ['A', 'B', 'C', 'D'];

/**
 * Section headings: "PHẦN I. ...", "PART III ...", "UNIT 2 – ...", "SECTION A ...",
 * "I. LANGUAGE", "II. READING", "I. TRẮC NGHIỆM ..."
 */
const PART_HEADING_REGEX =
  /^[ \t]*(?:(?:PHẦN|PHAN|PART|SECTION|UNIT)\s+(?:I{1,3}|IV|V|VI|[A-D]|\d+)\b.*|(?:I{1,3}|IV|V|VI)\.\s+[A-Z][A-Z\s&\/\-–]*)$/i;
/** End-of-exam markers such as "HẾT", "---", "***" */
const END_MARKER_REGEX = /^[ \t]*(?:HẾT|--+|__+|\*{3,})[ \t]*$/i;

/**
 * Removes section headings (PHẦN I/II/III) and end markers from a question block,
 * so they do not leak into the previous question's content or last option.
 */
function stripSectionHeadings(text: string): string {
  if (!text) return '';
  return text
    .split(/\r?\n/)
    .filter((line) => !PART_HEADING_REGEX.test(line) && !END_MARKER_REGEX.test(line))
    .join('\n')
    .trim();
}

/** Matches an option label: "A.", "A)", "(A)", "[A]", optionally marked with "*" for the correct answer. */
const INLINE_OPTION_MARKER = /\*?(?:[A-D][.):]|\([A-D]\)|\[[A-D]\])/g;

/**
 * Splits choices written on a single line into separate lines.
 * e.g. "A. 1  B. 2  C. 3  D. 4" -> four lines
 * e.g. "A. Hà Nội B. Huế C. Đà Nẵng D. TP. HCM" -> four lines
 * Only lines with a full sequential run A, B, C... are touched, so normal prose
 * such as "ion A: môi trường đất" is preserved.
 */
export function normalizeInlineChoiceLines(text: string): string {
  if (!text) return '';

  return text
    .split(/\r?\n/)
    .map((line) => {
      // Do not touch empty lines or Markdown table rows
      if (!line.trim() || line.trimStart().startsWith('|')) return line;

      const marks: { start: number; end: number; raw: string; letter: string; expected: string }[] = [];
      const markerRegex = new RegExp(INLINE_OPTION_MARKER.source, 'g');
      let markMatch: RegExpExecArray | null;

      while ((markMatch = markerRegex.exec(line)) !== null) {
        const prevChar = markMatch.index === 0 ? '' : line[markMatch.index - 1];
        if (prevChar && !/[\s;,]/.test(prevChar)) continue;

        const letterMatch = markMatch[0].match(/[A-D]/);
        if (!letterMatch) continue;

        const end = markMatch.index + markMatch[0].length;
        // An option label must be followed by the option text, never by end of line
        // (prevents prose ending with "... cây A và B." from being split)
        if (end >= line.length || !/\s/.test(line[end])) continue;

        // More than four valid markers means this line is not a choice run.
        // Do not allocate one record for every repeated token in huge lines.
        if(marks.length===4)return line;
        marks.push({
          start: markMatch.index,
          end,
          raw: markMatch[0],
          letter: letterMatch[0],
          expected: ['A', 'B', 'C', 'D'][marks.length],
        });
      }

      // Need at least 2 labels, in exact A, B, C, D order
      if (marks.length < 2 || marks.length > 4) return line;
      if (marks.some((mark) => mark.letter !== mark.expected)) return line;

      let result = '';
      let lastIndex = 0;
      for (const mark of marks) {
        result += line.slice(lastIndex, mark.start).replace(/[ \t]+$/, '');
        if (result.trim().length > 0) result += '\n';
        result += mark.raw;
        lastIndex = mark.end;
      }
      return result + line.slice(lastIndex);
    })
    .join('\n');
}

/** Recognize bare numbered questions only when each block has all four ordered choices. */
function normalizeNumberedQuestions(text:string):string {
  if(/(?:^|\n)[ \t]*(?:Câu|Bài|Question)[ \t]*\d+[ \t.:]/i.test(text))return text;
  const lines=text.split('\n'),candidates:number[]=[];
  let stop=lines.length;
  for(let i=0;i<lines.length;i++){
    if(/^[ \t]*(?:BẢNG ĐÁP ÁN|BẢNG TRẢ LỜI|ANSWER KEY)(?:[ \t.:]|$)/i.test(lines[i])){stop=i;break;}
    if(/^[ \t]*\d{1,4}[.)][ \t]+\S/.test(lines[i]))candidates.push(i);
  }
  for(let j=0;j<candidates.length;j++){
    const at=candidates[j],end=candidates[j+1]??stop;
    let labels='';
    for(let i=at+1;i<end;i++){
      const choice=lines[i].match(/^[ \t]*\*?([A-D])[.):][ \t]+/);
      if(choice)labels+=choice[1];
    }
    if(labels==='ABCD')lines[at]=lines[at].replace(/^[ \t]*(\d{1,4})[.)][ \t]+/,'Question $1: ');
  }
  return lines.join('\n');
}

export function normalizeQuestion(q: Question): Question {
  const updated: Question = { ...q };

  if (updated.type === 'multiple_choice' || (!updated.type && (updated.options?.length ?? 0) > 0)) {
    let opts = [...(updated.options || [])];

    opts = opts.filter(opt => {
      const cleanContent = (opt.content || '').trim().replace(/^[*A-D][.:)\-]\s*/i, '').trim();
      return cleanContent.length > 0;
    });

    opts = opts.map(opt => {
      let content = (opt.content || '').trim();
      content = content.replace(new RegExp(`^\\*?${opt.key}[.:)\\-]\\s*`), '').trim();
      return { ...opt, content };
    });

    if (opts.length > 4) {
      const trueChoices = opts.slice(-4);
      const extraBodyOpts = opts.slice(0, -4);
      const extraBodyText = extraBodyOpts.map(o => o.key + '. ' + o.content).join('\n');
      if (extraBodyText) {
        updated.content = updated.content ? updated.content + '\n' + extraBodyText : extraBodyText;
      }
      opts = trueChoices;
    }

    const correctIndexes = opts.flatMap((option, index) => option.key === updated.correctAnswer ? [index] : []);
    updated.options = opts.map((option, index) => ({ ...option, key: OPTION_KEYS[index] }));
    updated.correctAnswer = correctIndexes.length === 1 ? OPTION_KEYS[correctIndexes[0]] : undefined;
  } else if (updated.type === 'true_false') {
    const subKeys: Array<'a' | 'b' | 'c' | 'd'> = ['a', 'b', 'c', 'd'];
    let subs = [...(updated.subItems || [])];
    subs = subs.filter(s => (s.content || '').trim().length > 0);
    subs = subs.map((s, index) => {
      let content = (s.content || '').trim();
      content = content.replace(/^(\*?[a-d][.:)\-]\s*)+/i, '').trim();
      return { ...s, key: subKeys[index] || ('d' as const), content };
    });
    updated.subItems = subs;
  }

  return updated;
}

export function normalizeExamQuestions(questions: Question[]): Question[] {
  return questions.map(normalizeQuestion);
}

export function parseExamText(rawText: string, metadata?: Partial<Exam>): Exam {
  if (!rawText || !rawText.trim()) {
    return {
      id: metadata?.id || `exam-${Date.now()}`,
      title: metadata?.title || 'Đề thi trắc nghiệm',
      durationMinutes: metadata?.durationMinutes || 45,
      totalQuestions: 0,
      questions: [],
      createdAt: metadata?.createdAt || new Date().toISOString(),
    };
  }

  // Step 1: Normalize formulas and split inline options ("A. ... B. ... C. ... D. ...")
  const source = rawText.trim()
    // A pasted Markdown code fence is presentation, not question text.
    .replace(/^\x60{3}(?:markdown|md|text)?[ \t]*\r?\n/i, '')
    .replace(/\r?\n[ \t]*\x60{3}[ \t]*(?:\[\s*cite\s*:\s*[\d,\s]+\])?[ \t]*$/i, '')
    // Normalize structural labels only; leave mathematical punctuation and answer text intact.
    .replace(/^[ \t]*(?:[-+]\s+)?(\*\*|__)(\*?[A-Da-d])[.):：．]\1[ \t]*/gm, '$2. ')
    .replace(/^[ \t]*(?:[-+]\s+)?(\*?[A-Da-d])[：．][ \t]*/gm, '$1. ')
    .replace(/^[ \t]*Q\.?[ \t]*(\d+)[.):][ \t]*/gim, 'Question $1: ')
    .replace(/^[ \t]*((?:Câu|Bài|Question)[ \t]*\d+)[)）:：．][ \t]*/gim, '$1: ')
    .replace(/^ {0,3}#{1,6}[ \t]+(?=(?:\*\*|__)?(?:Câu|Bài|Question)\s*\d|(?:\*\*|__)?(?:BẢNG ĐÁP ÁN|BẢNG TRẢ LỜI|ANSWER KEY))/gim, '')
    .replace(/^(\*\*|__)((?:Câu|Bài|Question)\s*\d+\s*[.:]?|(?:Đáp án|Đáp số|Key|Hướng dẫn giải)[ \t]*[.:]?|BẢNG ĐÁP ÁN|BẢNG TRẢ LỜI|ANSWER KEY)\1(?=[ \t.:]|$)/gim, '$2')
    .replace(/^(\*\*|__)((?:Đáp án|Đáp số|Key)[ \t]*[:.][^\r\n]+)\1[ \t]*$/gim, '$2')
    .replace(/^[ \t]*[-+][ \t]+(?=\*?(?:[A-D]|[a-d])[.):][ \t])/gm, '');
  // Keep answer values in their original representation. Formatting an
  // answer as TeX can otherwise change what the grading engine accepts.
  const answerLines=/^[ \t]*(?:Đáp án|Đáp số|Chọn|Key|Kết quả|ĐA|Answer(?:[ \t]*key)?|Correct answer|Ans)[ \t.:]+[^\r\n]+/gim;
  let formatted='', cursor=0;
  for(const match of source.matchAll(answerLines)){
    const index=match.index!;
    formatted+=normalizeMathFormulas(source.slice(cursor,index));
    formatted+=match[0].replace(/\[\s*cite\s*:\s*[\d,\s]+\]/gi,'').trimEnd();
    cursor=index+match[0].length;
  }
  formatted+=normalizeMathFormulas(source.slice(cursor));
  let text = normalizeNumberedQuestions(normalizeInlineChoiceLines(formatted)
    .replace(/^[ \t]*(\*?)(?:\(([A-D])\)|\[([A-D])\])[ \t]+/gm, (_match,mark,paren,square)=>mark+(paren??square)+'. '));

  // Step 2: Extract document title if not explicitly provided
  let detectedTitle = metadata?.title;
  if (!detectedTitle || detectedTitle === 'Đề thi trắc nghiệm' || detectedTitle === 'Đề thi minh họa chuẩn GDPT 2018') {
    const titleMatch = text.match(/(?:^|\n)(?:ĐỀ\s+CƯƠNG|ĐỀ\s+THI|ĐỀ\s+KIỂM\s+TRA|BÀI\s+KIỂM\s+TRA|KIỂM\s+TRA)[^\n\r]+/i);
    if (titleMatch) {
      detectedTitle = titleMatch[0].trim();
    }
  }

  // Answer tables can also appear between sections. Keep every question
  // header when splitting; resolve tables by the preceding group below.
  const tableHeading=/(?:^|\n)(?:BẢNG ĐÁP ÁN|BẢNG TRẢ LỜI|ANSWER KEY)(?=[ \t.:\r\n]|$)[ \t.:]*(?:\r?\n)?/i;

  // Step 4: Split into question blocks
  const questionHeaderRegex = /(?:^|\n)(?:Câu|Bài|Question)\s*(\d+)[\s.:]+/gi;
  const matches: { index: number; length: number; qNum: number }[] = [];
  let qMatch: RegExpExecArray | null;
  const headings=new RegExp(tableHeading.source,'gi');
  let nextTable=headings.exec(text),inTable=false;
  while ((qMatch = questionHeaderRegex.exec(text)) !== null) {
    while(nextTable&&nextTable.index<qMatch.index){inTable=true;nextTable=headings.exec(text);}
    // A common key format uses "Câu 1: B" on separate lines. Those
    // must not become phantom questions. A real question with option
    // lines following it still takes precedence over table mode.
    const bodyStart=qMatch.index+qMatch[0].length;
    let lineEnd=text.indexOf('\n',bodyStart);
    if(lineEnd===-1)lineEnd=text.length;
    const row=text.slice(bodyStart,lineEnd).trim();
    if(inTable&&/^[A-D]$/i.test(row)){
      let nextLineStart=lineEnd+1;
      while(nextLineStart<text.length&&/[\r\n \t]/.test(text[nextLineStart]))nextLineStart++;
      const nextLine=text.slice(nextLineStart,text.indexOf('\n',nextLineStart)===-1?text.length:text.indexOf('\n',nextLineStart));
      if(!/^(?:\*?[A-D][.:)]|[a-d][.:)])/i.test(nextLine))continue;
    }
    inTable=false;
    matches.push({
      index: qMatch.index,
      length: qMatch[0].length,
      qNum: parseInt(qMatch[1], 10),
    });
  }

  const rawBlocks: { qNum: number; rawText: string }[] = [];
  for (let i = 0; i < matches.length; i++) {
    const current = matches[i];
    const next = matches[i + 1];
    const blockText = next
      ? text.substring(current.index, next.index)
      : text.substring(current.index);

    rawBlocks.push({
      qNum: current.qNum,
      rawText: blockText.trim(),
    });
  }

  // Filter out chapter/lesson headers (e.g. "Bài 1: Khái quát...") when followed immediately by Question 1
  const validBlocks = rawBlocks.filter((block, i) => {
    const next = rawBlocks[i + 1];
    if (!/^Bài\s*\d+/i.test(block.rawText) || next?.qNum !== 1) return true;
    const hasOptions = /(?:^|\n|\t|(?<!\s)\s{2,}|(?<=[.!?,\)\]])\s+|(?<!\s)\s+(?=[A-D][.:\)]))(\*?)[A-D][\s.:\)]+/i.test(block.rawText);
    const hasSubItems = /(?:^|\n|\t|(?<!\s)\s{2,})[a-d][\s.:\)]+/i.test(block.rawText);
    const hasAnswer = /(?:^|\n)(?:Đáp án|Đáp số|Chọn|Key|Kết quả|ĐA)[\s.:]+/i.test(block.rawText);

    if (!hasOptions && !hasSubItems && !hasAnswer) {
      return false;
    }
    return true;
  });

  // Match a table only to unique source numbers in its preceding group.
  // Do not borrow a different number by positional fallback, or let the
  // last duplicate table entry silently overwrite a contradictory one.
  const tableAnswers=new Map<number,OptionKey|null>();
  const blockBodies=validBlocks.map(block=>block.rawText);
  let groupStart=0;
  for(let i=0;i<validBlocks.length;i++){
    const raw=validBlocks[i].rawText;
    const heading=tableHeading.exec(raw);
    if(!heading)continue;
    blockBodies[i]=raw.slice(0,heading.index).trim();
    const entries=new Map<number,OptionKey|null>();
    const pairs=/(\d+)[\s.:\-_]*([A-D])\b/gi;
    const tail=raw.slice(heading.index+heading[0].length);
    let pair:RegExpExecArray|null;
    while((pair=pairs.exec(tail))!==null){
      const n=Number(pair[1]),key=pair[2].toUpperCase() as OptionKey;
      if(!entries.has(n))entries.set(n,key);
      else if(entries.get(n)!==key)entries.set(n,null);
    }
    const counts=new Map<number,number>();
    for(let j=groupStart;j<=i;j++)counts.set(validBlocks[j].qNum,(counts.get(validBlocks[j].qNum)??0)+1);
    for(let j=groupStart;j<=i;j++){
      const n=validBlocks[j].qNum,key=entries.get(n);
      if(counts.get(n)===1&&entries.has(n))tableAnswers.set(j,key??null);
    }
    groupStart=i+1;
  }

  const totalQuestions = validBlocks.length;
  const questionScores = distributeExamScores(totalQuestions, 10);

  // Match offsets arrive in ascending order. Cache the enclosing line:
  // a wide Markdown row with many option-shaped cells must not be scanned
  // from both ends again for every candidate. Keep the prior newline rule.
  const markdownRowLookup = (src: string) => {
    let start=-1,end=-1,isTable=false;
    return (index:number)=>{
      if(index>=start&&index<end)return isTable;
      start=src.lastIndexOf('\n',index)+1;
      end=src.indexOf('\n',index);
      if(end===-1)end=src.length;
      const line=src.slice(start,end).trim();
      isTable=line.startsWith('|')&&line.endsWith('|');
      return isTable;
    };
  };

  // Step 5: Parse each question block
  const questions: Question[] = validBlocks.map((block, index) => {
    let blockContent = blockBodies[index];
    let explanation: string | undefined = undefined;
    let detectedAnswer: OptionKey | undefined = undefined;
    let acceptedAnswers: string[] | undefined = undefined;
    let subItems: SubQuestionItem[] | undefined = undefined;

    // Remove section headings (PHẦN I/II/III, HẾT, ...) so they don't stick to content
    blockContent = stripSectionHeadings(blockContent);

    // Remove the leading "Câu X:", "Bài X." header
    const headerPrefixMatch = blockContent.match(/^(?:Câu|Bài|Question)\s*\d+[\s.:]+\s*/i);
    if (headerPrefixMatch) {
      blockContent = blockContent.substring(headerPrefixMatch[0].length);
    }

    // Step A: Check for Part II True/False sub-items BEFORE slicing out explanations!
    const subItemRegex = /(?:^|\n|\t|(?<!\s)\s{2,})([a-d])(?:[ \t]*[.:)][ \t]*|[ \t]+)/g;
    const collectSubMatches = () => {
      const found: { index: number; length: number; key: 'a' | 'b' | 'c' | 'd' }[] = [];
      const re = new RegExp(subItemRegex.source, 'g');
      let m: RegExpExecArray | null;
      const isTable=markdownRowLookup(blockContent);
      while ((m = re.exec(blockContent)) !== null) {
        if (isTable(m.index)) continue;
        found.push({
          index: m.index,
          length: m[0].length,
          key: m[1].toLowerCase() as 'a' | 'b' | 'c' | 'd',
        });
      }
      return found;
    };
    let subMatches = collectSubMatches();

    // Check if the block has True/False answer markers (e.g. "[ĐÚNG]", "[SAI]", "Đáp án: a) Đ", "Answer: a) True")
    // The arrow/colon marker must end the line, so prose like "Quang: True, but..." is not mistaken for an answer.
    const hasTfIndicators =
      /(?:\[\s*(?:ĐÚNG|SAI|TRUE|FALSE|Đ|S)\s*\]|(?:Đáp án|Answer|Key)[\s.:]+[a-d][\s.:\)\-_]+(?:Đ|S|Đúng|Sai|True|False)|[→\-—:]\s*(?:ĐÚNG|SAI|TRUE|FALSE)\s*$)/im.test(blockContent);

    // Part II questions always carry 4 statements a) b) c) d); Part I uses uppercase A-D options
    const hasFourSubItems = ['a', 'b', 'c', 'd'].every((k) => subMatches.some((m) => m.key === k));
    const hasUppercaseOptionLines = /^[ \t]*[A-D][\s.:)\-]+/m.test(blockContent);
    const isTrueFalse = subMatches.length >= 2 && (hasTfIndicators || (hasFourSubItems && !hasUppercaseOptionLines));

    let questionType: QuestionType = 'multiple_choice';
    let questionContent = '';
    const options: Option[] = [];

    if (isTrueFalse) {
      // Recognized as Part II True/False
      questionType = 'true_false';
      subItems = [];
      const tfExplanations: string[] = [];

      // Parse external answer line if present (e.g. "Đáp án: a) Đ, b) S, c) Đ, d) S" / "Answer: a) True, b) False")
      // and remove it from the block BEFORE splitting sub-items so it never leaks into item d)
      const tfAnswersMap = new Map<string, boolean>();
      const ansMatch = blockContent.match(/\n[ \t]*(?:Đáp án|Đáp số|Chọn|Key|Kết quả|ĐA|Answer(?:\s*key)?|Correct answer|Ans)[\s.:]+([^\n\r]+)/i);
      if (ansMatch && ansMatch.index !== undefined) {
        const tfRegex = /([a-d])[\s.:\)\-_]+([ĐS]|Đúng|Sai|True|False)(?=[,\s;.]|$)/gi;
        let tfM: RegExpExecArray | null;
        while ((tfM = tfRegex.exec(ansMatch[1])) !== null) {
          const k = tfM[1].toLowerCase();
          const v = tfM[2].toUpperCase();
          const isTrue = v === 'Đ' || v === 'ĐÚNG' || v === 'TRUE';
          tfAnswersMap.set(k, isTrue);
        }
        blockContent = (blockContent.substring(0, ansMatch.index) + blockContent.substring(ansMatch.index + ansMatch[0].length)).trim();
        subMatches = collectSubMatches();
      }

      questionContent = subMatches.length > 0 ? blockContent.substring(0, subMatches[0].index).trim() : blockContent.trim();

      for (let j = 0; j < subMatches.length; j++) {
        const curr = subMatches[j];
        const next = subMatches[j + 1];
        const rawChunk = blockContent.substring(curr.index + curr.length, next ? next.index : blockContent.length).trim();

        let itemText = rawChunk;
        // Check for per-item explanation: "Giải thích: ..." or "Lời giải: ..."
        const expM = rawChunk.match(/(?:^|\n)(?:Lời giải(?:\s+chi\s+tiết)?|Giải thích|Hướng dẫn giải|HDG)[\s.:]+([\s\S]*)$/i);
        if (expM && expM.index !== undefined) {
          itemText = rawChunk.substring(0, expM.index).trim();
          const itemExpl = expM[1].trim();
          tfExplanations.push(`${curr.key}) ${itemExpl}`);
        }

        // Check for inline answer: e.g. "→ [ĐÚNG]", "-> [SAI]", "[ĐÚNG]", "[SAI]", "→ ĐÚNG"
        let itemAnswer: boolean | undefined = undefined;
        const ansM = itemText.match(/(?:\[(ĐÚNG|SAI|TRUE|FALSE|Đ|S)\]|(ĐÚNG|SAI|TRUE|FALSE|Đ|S))$/i);
        const prefix=ansM?itemText.slice(0,ansM.index):'';
        // A bare truth marker must be a separate token, not the end of a unit (m/s).
        if (ansM && (ansM[1]||!prefix||/[\s→—:>-]$/.test(prefix))) {
          const v = (ansM[1]??ansM[2]).toUpperCase();
          itemAnswer = v === 'Đ' || v === 'ĐÚNG' || v === 'TRUE';
          itemText = prefix.trimEnd().replace(/(?:→|->|—|:|-)$/,'').trimEnd();
        } else {
          itemAnswer = tfAnswersMap.get(curr.key);
        }

        subItems.push({
          key: curr.key,
          content: itemText,
          correctAnswer: itemAnswer,
        });
      }

      if (tfExplanations.length > 0) {
        explanation = tfExplanations.join('\n');
      }
    } else {
      // Step B: For Part I Multiple Choice and Part III Short Answer
      const expMatch = blockContent.match(/(?:^|\n)[ \t]*(?:Lời giải(?:\s+chi\s+tiết)?|Hướng dẫn giải|Giải thích|HDG|Explanation|Solution)[\s.:]+([\s\S]*)$/i);
      if (expMatch && expMatch.index !== undefined) {
        explanation = expMatch[1].trim();
        blockContent = blockContent.substring(0, expMatch.index).trim();
      }

      let rawAnswerLine = '';
      const ansMatch = blockContent.match(/\n[ \t]*(?:Đáp án|Đáp số|Chọn|Key|Kết quả|ĐA|Answer(?:\s*key)?|Correct answer|Ans)[\s.:]+([^\n\r]+)/i);
      if (ansMatch && ansMatch.index !== undefined) {
        rawAnswerLine = ansMatch[1].trim();
        blockContent = blockContent.substring(0, ansMatch.index) + blockContent.substring(ansMatch.index + ansMatch[0].length);
        blockContent = blockContent.trim();
      }

      // Check for MC options A, B, C, D
      const optionRegex = /(?:^|\n|(?<!\t)\t+|(?<=[^\n])(?<!\s)\s{2,})(\*?)([A-D])(?:[ \t]*[.:)][ \t]*|-[ \t]*|[ \t]+)/g;
      const optionMatches: { index: number; length: number; isAsterisk: boolean; key: OptionKey }[] = [];
      let optMatch: RegExpExecArray | null;

      const isTable=markdownRowLookup(blockContent);
      while ((optMatch = optionRegex.exec(blockContent)) !== null) {
        if (isTable(optMatch.index)) continue;
        optionMatches.push({
          index: optMatch.index,
          length: optMatch[0].length,
          isAsterisk: optMatch[1] === '*',
          key: optMatch[2].toUpperCase() as OptionKey,
        });
      }

      
      // Smart candidate cluster selection:
      // If there are multiple matches (e.g. data table ion A, B, C before prompt),
      // pick the final cluster starting from the last 'A' match that has subsequent choices.
      if (optionMatches.length > 0) {
        let lastAIdx=optionMatches.length-1;
        while(lastAIdx>=0&&optionMatches[lastAIdx].key!=='A')lastAIdx--;
        if(lastAIdx>=0&&optionMatches.length-lastAIdx>=2)optionMatches.splice(0,lastAIdx);
      }
if (optionMatches.length > 0) {
        questionType = 'multiple_choice';
        questionContent = blockContent.substring(0, optionMatches[0].index).trim();

        const markedCount=optionMatches.filter(m=>m.isAsterisk).length;
        let markedOption:Option|undefined;
        for (let j = 0; j < optionMatches.length; j++) {
          const currOpt = optionMatches[j];
          const nextOpt = optionMatches[j + 1];
          const optStart = currOpt.index + currOpt.length;
          const optEnd = nextOpt ? nextOpt.index : blockContent.length;
          let optText = blockContent.substring(optStart, optEnd).trim();
          // Strip only this option's own label (not repeated labels, which would eat
          // answers such as "c-a-e-b-d" -> "e-b-d")
          optText = optText.replace(new RegExp(`^\\*?${currOpt.key}[.:)\\-]\\s*`), '').trim();
          if (optText.length === 0 && j < optionMatches.length - 1) continue;

          const option:Option={key:currOpt.key,content:optText};
          if(currOpt.isAsterisk&&optText.length>0)markedOption=option;
          options.push(option);
        }

        
        const nonEmptyOpts = options.filter(o => o.content.trim().length > 0);
        if (nonEmptyOpts.length >= 2) {
          options.length = 0;
          for(const opt of nonEmptyOpts)options.push(opt);
        }
        // Keep source labels until normalizeQuestion remaps the options.
        // Renumbering before resolving an answer could silently move it
        // to a different option when labels are missing or reordered.
        const direct=rawAnswerLine.match(/^([A-D])\b/i)?.[1]?.toUpperCase() as OptionKey|undefined;
        const uniqueKey=(key:OptionKey|undefined)=>key&&options.filter(o=>o.key===key&&o.content.trim()).length===1?key:undefined;
        const tableKey=tableAnswers.get(index);
        const agreesWithTable=(key:OptionKey|undefined)=>tableKey===undefined||tableKey===key;
        if(markedCount===1&&markedOption&&options.includes(markedOption)&&(!direct||direct===markedOption.key)&&agreesWithTable(markedOption.key)){
          detectedAnswer=uniqueKey(markedOption.key);
        }else if(markedCount===0&&tableKey!==null&&(!direct||agreesWithTable(direct))){
          detectedAnswer=uniqueKey(direct??tableKey);
        }
        // More than one marked answer, contradictory explicit evidence, a
        // discarded/blank marked option, or a duplicate label requires review.
      } else {
        // Recognized as Short Answer (Part III)
        questionType = 'short_answer';
        questionContent = blockContent.trim();
        if (rawAnswerLine) {
          const cleanAns = rawAnswerLine.trim();
          acceptedAnswers = [cleanAns];

          // Only a complete decimal answer may acquire a decimal-point
          // equivalent. "10k", "1/2", "2-3" are never truncated to a number.
          if (/^[+-]?\d+,\d+$/.test(cleanAns)) acceptedAnswers.push(cleanAns.replace(',', '.'));
          const alternative=cleanAns.match(/^(.+?)\s*\(hoặc\s+([^()]+)\)$/i);
          if(alternative){
            for(const value of [alternative[1].trim(),alternative[2].trim()]){
              if(value&&!acceptedAnswers.includes(value))acceptedAnswers.push(value);
              if(/^[+-]?\d+,\d+$/.test(value)&&!acceptedAnswers.includes(value.replace(',','.')))acceptedAnswers.push(value.replace(',','.'));
            }
          }
        }
      }
    }

    return {
      id: index + 1,
      type: questionType,
      rawText: block.rawText,
      content: questionContent,
      options,
      correctAnswer: detectedAnswer,
      subItems,
      acceptedAnswers,
      explanation,
      score: questionScores[index] ?? 0.25,
    };
  });

  return {
    id: metadata?.id || `exam-${Date.now()}`,
    title: detectedTitle || 'Đề thi trắc nghiệm',
    durationMinutes: metadata?.durationMinutes || 45,
    totalQuestions: questions.length,
    questions: normalizeExamQuestions(questions),
    createdAt: metadata?.createdAt || new Date().toISOString(),
  };
}
