/**
 * Normalizes inline options (e.g., "A. 1   B. 2   C. 3   D. 4" or "*A. 1  B. 2" or "A) ... B) ...")
 * into distinct newlines so that line-based question parsers can reliably match them.
 */
export function normalizePdfInlineChoices(text: string): string {
  if (!text) return '';

  return text
    .split(/\r?\n/)
    .map((line) => {
      // PDF extraction may collapse column gaps to a single space.
      // Require a complete, ordered set with content and consistent delimiters.
      const markers = Array.from(line.matchAll(/(?:^|[ \t])(\*?([A-D])([.):]))(?=[ \t])/g));
      if (markers.length === 4 && markers.map(m=>m[2]).join('') === 'ABCD' &&
          markers.every((m,i)=>m[3]===markers[0][3] &&
            line.slice(m.index!+m[0].length,markers[i+1]?.index).trim())) {
        const start = markers[0].index!;
        if (!line.slice(0,start).trim() || /^\s*(?:Câu|Question|Bài)\s*\d+/i.test(line)) {
          const parts = markers.map((m,i)=>line.slice(m.index!,markers[i+1]?.index).trim());
          return [line.slice(0,start).trimEnd(),...parts].filter(Boolean).join('\n');
        }
      }
      // Guard: Only split if the line contains at least 2 distinct choice markers
      const optionCount = (line.match(/(?:^|(?<!\t)\t+|(?<!\s)\s{2,})(\*?[A-D][.:\)]|\*?\[[A-D]\]|\*?\([A-D]\))(?=\s+)/g) || []).length;
      if (optionCount < 2) {
        return line;
      }

      // 1. Split on 2+ spaces or tabs followed by standard options: A., B., C., D. or *A., *B., *C., *D.
      let result = line
        .replace(/(?:(?<!\t)\t+|(?<!\s)\s{2,})(\*?[A-D][.:\)])(?=\s+)/g, '\n$1')
        .replace(/(?:(?<!\t)\t+|(?<!\s)\s{2,})(\*?[a-d][.:\)])(?=\s+)/g, '\n$1');

      // 2. Split on brackets e.g. "(A)", "[A]"
      result = result
        .replace(/(?:(?<!\t)\t+|(?<!\s)\s{2,})(\*?\[[A-D]\]|\*?\([A-D]\))(?=\s+)/gi, '\n$1');

      return result;
    })
    .join('\n');
}

/**
 * Cleans PDF text artifacts such as headers, footers, page numbering,
 * standalone pagination, ligatures, and extra whitespace.
 */
export function cleanPdfExamText(rawText: string): string {
  if (!rawText) return '';

  let text = rawText;

  // 1. Normalize unicode ligatures and special quotes/dashes
  text = text
    .replace(/\uFB01/g, 'fi')
    .replace(/\uFB02/g, 'fl')
    .replace(/\uFB00/g, 'ff')
    .replace(/\uFB03/g, 'ffi')
    .replace(/\uFB04/g, 'ffl')
    .replace(/[“”]/g, '"')
    .replace(/[‘’]/g, "'")
    .replace(/[–—]/g, '-');

  // 2. Remove common PDF header/footer and page number patterns
  const lines = text.split(/\r?\n/);
  const filteredLines = lines.filter((line) => {
    const trimmed = line.trim();
    if (!trimmed) return true;

    // Filter out: "Trang 1/5", "Trang 1", "Page 1 of 5", "- 1 -"
    if (/^Trang[ \t]+\d+(?:[ \t]*\/[ \t]*\d+)?[ \t]+(?:-[ \t]*)?Mã[ \t]+đề(?:[ \t]+thi)?[ \t:.\-]*[\w-]+$/i.test(trimmed)) return false;
    if (/^Trang\s+\d+(\s*\/\s*\d+)?$/i.test(trimmed)) return false;
    if (/^Page\s+\d+(\s+of\s+\d+)?$/i.test(trimmed)) return false;
    // PDF workers and printed exam sheets can combine the page number and
    // paper code on the same footer. Never append it to the previous choice.
    if (/^[-–—]+\s*\d+\s+(?:of|\/)\s*\d+\s*[-–—]+$/i.test(trimmed)) return false;
    if (/^Mã[ \t]+đề(?:[ \t]+thi)?[ \t:.\-]*[\w-]+[ \t]+Trang[ \t]+\d+(?:[ \t]*\/[ \t]*\d+)?$/i.test(trimmed)) return false;
    if (/^-\s*\d+\s*-$/.test(trimmed)) return false;

    // Filter out lone "--- HẾT ---" or "BỘ GIÁO DỤC VÀ ĐÀO TẠO" if standalone
    if (/^[-=*~_\s]*H[EẾ]T[-=*~_\s]*$/i.test(trimmed)) return false;

    // Filter out exam metadata noise lines if they appear alone
    if (/^(?:MÃ ĐỀ|Mã đề thi|Mã đề)[\s.:]*\d+$/i.test(trimmed)) return false;
    if (/^Họ,?\s*tên\s*thí\s*sinh[\s.:_]+.*$/i.test(trimmed)) return false;
    if (/^Số\s*báo\s*danh[\s.:_]+.*$/i.test(trimmed)) return false;
    if (/^Thí sinh không được sử dụng tài liệu/i.test(trimmed)) return false;
    if (/^Cán bộ coi thi không giải thích gì thêm/i.test(trimmed)) return false;

    return true;
  });

  text = filteredLines.join('\n')
    .replace(/^[ \t]+(?=(?:Câu|Bài|Question)[ \t]*\d+[ \t.:])/gim,'')
    .replace(/^[ \t]+(?=\*?[A-Da-d][.):][ \t])/gm,'');

  // An explicitly headed answer table is data, not a sequence of questions.
  // Preserve it through numbering and inline-choice cleanup.
  const answerHeading = /(?:^|\n)[ \t]*(?:BẢNG ĐÁP ÁN|BẢNG TRẢ LỜI|ANSWER KEY)(?=[ \t.:\r\n]|$)/i.exec(text);
  const answerTail = answerHeading ? text.slice(answerHeading.index) : '';
  if (answerHeading) text = text.slice(0, answerHeading.index);

  // 3. Normalize Câu / Bài headers (e.g. "CÂU 1.", "Câu 1 :", "Bài 1.", "[Câu 1]", "Câu 1 -")
  text = text
    .replace(/(?:^|\n)\[?(?:C[AÂ]U|B[AÀ]I|QUESTION)[ \t]*(\d+)\]?(?:[ \t]*[.:\/][ \t]*|[ \t]*-[ \t]+|[ \t]*\n[ \t]*|[ \t]+)/gi, '\nCâu $1: ')
    .replace(/(?:^|\n)(?:C[AÂ]U|B[AÀ]I|QUESTION)\s*(\d+)(?=\s+[A-Z0-9À-Ỹ])/gi, '\nCâu $1: ');

  // 4. Normalize standalone numbers at start of line followed by dot/dash (e.g. "1. Cho hàm số...")
  // Only convert if it looks like a question number (1 to 200) followed by space and text
  text = text.replace(/(?:^|\n)(\d{1,3})[\.|\)]\s+(?=[A-ZÀ-Ỹ\$\"\(])/g, '\nCâu $1: ');

  // 5. Normalize inline options (A, B, C, D on the same line)
  text = normalizePdfInlineChoices(text);

  if (answerTail) text += '\n' + answerTail;

  // 6. Clean up excessive consecutive blank lines (limit to max 2)
  text = text.replace(/\n{3,}/g, '\n\n').trim();

  return text;
}
