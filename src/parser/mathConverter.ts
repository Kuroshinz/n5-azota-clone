import {splitMarkdownImages} from './markdownImages';
import { Question } from '../types/exam';

/**
 * Universal Math, Physics, and Chemistry Formula Normalizer
 * Standardizes LaTeX math delimiters, converts raw Vietnamese shorthand notations
 * (căn, pi, v_0, m/s^2, 10^-3) into valid KaTeX expressions,
 * and fixes chemical formulas and equations across all subjects.
 */

/**
 * Formats a raw chemical formula string (e.g. "CO2", "H2SO4", "Fe3O4")
 * into valid KaTeX markup using \mathrm{...} (Roman math mode)
 * e.g. "CO2" -> "\mathrm{CO_2}"
 * e.g. "H2SO4" -> "\mathrm{H_2SO_4}"
 * e.g. "Fe3O4" -> "\mathrm{Fe_3O_4}"
 */
export function formatChemicalFormula(formula: string): string {
  const latexSub = formula.replace(/([A-Za-z\(\)])(\d+)/g, (_m, elem, num) =>
    num.length > 1 ? `${elem}_{${num}}` : `${elem}_${num}`
  );
  return `\\mathrm{${latexSub}}`;
}


const SUPERSCRIPTS: Record<string, string> = {
  '⁰':'0','¹':'1','²':'2','³':'3','⁴':'4','⁵':'5','⁶':'6','⁷':'7','⁸':'8','⁹':'9','⁺':'+','⁻':'-',
};
const SYMBOLS: Record<string, string> = {
  'π':'pi','ω':'omega','λ':'lambda','Δ':'Delta','Ω':'Omega','μ':'mu','α':'alpha',
  'β':'beta','θ':'theta','φ':'varphi','ϕ':'phi','γ':'gamma','ε':'epsilon','ρ':'rho',
  'σ':'sigma','τ':'tau','×':'times','÷':'div','≤':'le','≥':'ge','≠':'ne','±':'pm','∞':'infty',
};
function unicodeMath(formula: string): string {
  return formula
    .replace(/[₀-₉]+/g, run => '_{' + Array.from(run,c => UNICODE_SUB_MAP[c]).join('') + '}')
    .replace(/[⁰¹²³⁴⁵⁶⁷⁸⁹⁺⁻]+/g, run => '^{' + Array.from(run,c => SUPERSCRIPTS[c]).join('') + '}')
    .replace(/[πωλΔΩμαβθφϕγερστ×÷≤≥≠±∞]/g, c => '\\' + SYMBOLS[c] + ' ')
    .replace(/−/g, '-')
    .replace(/(?<![A-Za-z\\])(sin|cos|tan|cot|log|ln)(?=\s*\()/g, '\\$1');
}

// Repair the legacy greedy wrapper when a Vietnamese sentence follows an
// equation. Do not split inside a group or intentional \text{} content.
function repairLegacyInlineMath(formula: string): string {
  if (!/[=\\]/.test(formula)) return '$'+sanitizeLatexFormula(formula)+'$';
  let depth = 0;
  for (let i = 0; i < formula.length; i++) {
    const c = formula[i];
    if (c === '\\') { if (/[{}]/.test(formula[i+1] || '')) i++; continue; }
    if (c === '{') depth++;
    else if (c === '}') depth--;
    else if (depth === 0 && /[.;?!]/.test(c) && /[ \t]/.test(formula[i+1] || '')) {
      const suffix = formula.slice(i+1);
      if (/[ĂăĐđĨĩŨũƠơƯưÀ-ÖØ-öø-ÿ\u1EA0-\u1EF9]/.test(suffix)) {
        return '$'+sanitizeLatexFormula(formula.slice(0,i).trimEnd())+'$'+formula.slice(i);
      }
    }
  }
  return '$'+sanitizeLatexFormula(formula)+'$';
}

// Wrap bounded bare TeX commands, skipping already-delimited expressions.
function wrapBareCommands(text: string): string {
  return text.replace(/\$\$[\s\S]*?\$\$|\$[^$\n]+\$|(?:\d+(?:[.,]\d+)?)?\\(?:pi|omega|lambda|Delta|Omega|mu|alpha|beta|theta|varphi|phi|gamma|epsilon|rho|sigma|tau)\b|\\(?:frac|sqrt|text|mathrm)\b(?:\{(?:[^{}]|\{(?:[^{}]|\{[^{}]*\})*\})*\}){0,2}/g, token => {
    if (token.startsWith('$')) return token;
    if (/^\\frac\b/.test(token) && !/^\\frac\{.*\}\{.*\}$/.test(token)) return token;
    if (/^\\(?:sqrt|text|mathrm)\b/.test(token) && !token.includes('{')) return token;
    return '$'+sanitizeLatexFormula(token)+'$';
  });
}

/** All IUPAC element symbols, used to validate chemistry candidates. */
const NON_CHEMICAL_ACRONYMS = new Set([
  'USB', 'DNA', 'RNA', 'COVID', 'CPU', 'RAM', 'SIM', 'PDF',
  'GDPT', 'THPT', 'THCS', 'VND', 'USD', 'RGB', 'CMYK', 'HTML', 'CSS', 'SQL',
  'WWW', 'API', 'URL', 'HTTP', 'HTTPS', 'JSON', 'REST', 'WIFI', 'GPS',
]);

const UNICODE_SUB_MAP: Record<string, string> = {
  '\u2080': '0', '\u2081': '1', '\u2082': '2', '\u2083': '3', '\u2084': '4',
  '\u2085': '5', '\u2086': '6', '\u2087': '7', '\u2088': '8', '\u2089': '9',
};

const CHEMICAL_ELEMENTS = new Set([
  'H', 'He', 'Li', 'Be', 'B', 'C', 'N', 'O', 'F', 'Ne', 'Na', 'Mg', 'Al', 'Si', 'P', 'S',
  'Cl', 'Ar', 'K', 'Ca', 'Sc', 'Ti', 'V', 'Cr', 'Mn', 'Fe', 'Co', 'Ni', 'Cu', 'Zn', 'Ga',
  'Ge', 'As', 'Se', 'Br', 'Kr', 'Rb', 'Sr', 'Y', 'Zr', 'Nb', 'Mo', 'Tc', 'Ru', 'Rh', 'Pd',
  'Ag', 'Cd', 'In', 'Sn', 'Sb', 'Te', 'I', 'Xe', 'Cs', 'Ba', 'La', 'Ce', 'Pr', 'Nd', 'Pm',
  'Sm', 'Eu', 'Gd', 'Tb', 'Dy', 'Ho', 'Er', 'Tm', 'Yb', 'Lu', 'Hf', 'Ta', 'W', 'Re', 'Os',
  'Ir', 'Pt', 'Au', 'Hg', 'Tl', 'Pb', 'Bi', 'Po', 'At', 'Rn', 'Fr', 'Ra', 'Ac', 'Th', 'Pa',
  'U', 'Np', 'Pu', 'Am', 'Cm', 'Bk', 'Cf', 'Es', 'Fm', 'Md', 'No', 'Lr', 'Rf', 'Db', 'Sg',
  'Bh', 'Hs', 'Mt', 'Ds', 'Rg', 'Cn', 'Nh', 'Fl', 'Mc', 'Lv', 'Ts', 'Og',
]);

/** A single-element molecule that still deserves a subscript. */
const SINGLE_ELEMENT_MOLECULES = /^(?:H2|O2|N2|Cl2|F2|O3)$/;

/**
 * Matches chemistry candidates written with plain digits (CO2), LaTeX subscripts
 * (CO_2) or braces (CO_{2}, H_{2}SO_{4}, Ca(OH)_{2}).
 */
const CHEMICAL_FORMULA_TOKEN =
  /(?<![A-Za-z0-9_\\])((?:[A-Z][a-z]?(?:\d+|_\d+|_\{[0-9]+\})?|\((?:[A-Z][a-z]?(?:\d+|_\d+|_\{[0-9]+\})?)+\)(?:\d+|_\d+|_\{[0-9]+\})?)+)(?![A-Za-z0-9_])/g;

/** Removes LaTeX subscript markup: "CO_{2}" -> "CO2", "H_2SO_4" -> "H2SO4". */
function stripSubscriptMarkup(formula: string): string {
  return formula.replace(/_\{\s*(\d+)\s*\}/g, '$1').replace(/_(\d+)/g, '$1');
}

/**
 * Validates that a candidate string is a real chemical formula made only of
 * known element symbols, digits and balanced parentheses.
 */
function isChemicalFormula(formula: string): boolean {
  if (!formula) return false;
  const normalized = stripSubscriptMarkup(formula);
  if (!/^[A-Za-z0-9()]+$/.test(normalized) || !/\d/.test(normalized)) return false;

  // Rejects known non-chemical acronyms with numbers e.g. USB3, COVID19
  const upperLetters = normalized.replace(/[^A-Za-z]/g, '').toUpperCase();
  if (NON_CHEMICAL_ACRONYMS.has(upperLetters)) return false;

  const tokens = normalized.match(/[A-Z][a-z]?|\d+|[()]/g);
  if (!tokens || tokens.join('') !== normalized) return false;

  let elementCount = 0;
  let balance = 0;

  for (const token of tokens) {
    if (/^\d+$/.test(token)) {
      continue;
    }
    if (token === '(') {
      balance++;
      continue;
    }
    if (token === ')') {
      balance--;
      if (balance < 0) return false;
      continue;
    }
    if (!CHEMICAL_ELEMENTS.has(token)) return false;
    elementCount++;
  }

  if (balance !== 0) return false;
  return elementCount >= 2 || SINGLE_ELEMENT_MOLECULES.test(normalized);
}

/** Walk the original source once across ascending regex match offsets.
 * Re-scanning every prefix for dollars and a trailing LaTeX command made
 * long imports with many ordinary chemistry tokens quadratic.
 */
function formulaContext(text: string) {
  const openings = new Set<number>();
  const command=/\\[A-Za-z]+\*?\s*/y, whitespace=/\s*/y;
  let slash=-1,lastBracketClose=-1,afterBracket=-1;
  while((slash=text.indexOf('\\',slash+1))!==-1){
    command.lastIndex=slash;
    if(!command.test(text))continue;
    let end=command.lastIndex;
    if(text[end]==='['){
      // Several nested/overlapping command candidates may share the same
      // optional argument terminator. Cache it so malformed text is bounded.
      if(end>=lastBracketClose){
        const close=text.indexOf(']',end+1);
        lastBracketClose=close===-1?Infinity:close;
        whitespace.lastIndex=close+1;
        afterBracket=close===-1?-1:(whitespace.test(text),whitespace.lastIndex);
      }
      if(afterBracket<0)continue;
      end=afterBracket;
    }
    if(text[end]==='{')openings.add(end);
  }
  let cursor=0,oddDollar=false,insideCommand=false;
  return (offset:number)=>{
    for (;cursor<offset;cursor++) {
      const char=text[cursor];
      if(char==='$')oddDollar=!oddDollar;
      if(char==='{')insideCommand=openings.has(cursor);
      else if(char==='}')insideCommand=false;
    }
    return {oddDollar,insideCommand};
  };
}

/**
 * Wraps every unwrapped chemical formula in math delimiters.
 * e.g. "CO_{2}" -> "$\mathrm{CO_2}$", "H_{2}SO_{4}" -> "$\mathrm{H_2SO_4}$"
 */
function convertChemistryOutsideMath(text: string): string {
  const context=formulaContext(text);
  return text.replace(CHEMICAL_FORMULA_TOKEN, (match, _group, offset: number) => {
    const {oddDollar,insideCommand}=context(offset);
    // Preserve the existing dollar parity and command-argument semantics.
    if (oddDollar||insideCommand) return match;
    if (!isChemicalFormula(match)) return match;
    return `$${formatChemicalFormula(stripSubscriptMarkup(match))}$`;
  });
}

/**
 * Sanitizes LaTeX formulas before rendering in KaTeX.
 * Resolves KaTeX parse error: "Expected 'EOF', got '_' at position ... \text{CO_2}"
 * by converting invalid text-mode subscripts \text{..._...} into valid Roman math \mathrm{..._...}
 * and also formats chemical formulas written inside math mode (CO_{2}, H_2SO_4).
 */
export function sanitizeLatexFormula(formula: string): string {
  if (!formula) return '';
  let f = unicodeMath(formula);

  // Convert chemical formulas inside \text{...} (e.g. \text{CO_{2}}) into \mathrm{...}
  f = f.replace(/\\text\{((?:[^{}]|\{[0-9]+\})+)\}/g, (match, inner: string) => {
    const normalized = stripSubscriptMarkup(inner);
    if (!/^[A-Za-z0-9()]+$/.test(normalized) || !/\d/.test(normalized)) return match;
    return isChemicalFormula(normalized) ? formatChemicalFormula(normalized) : match;
  });

  // Convert any \text{..._...} or \text{...^...} into \mathrm{...}
  f = f.replace(/\\text\{([A-Za-z0-9_\^\(\)]*[_^][A-Za-z0-9_\^\(\)]*)\}/g, '\\mathrm{$1}');

  // Bare chemical formulas inside math mode (e.g. $CO_{2}$, $H_2SO_4$) -> \mathrm{...}
  const context=formulaContext(f);
  f = f.replace(CHEMICAL_FORMULA_TOKEN, (match, _group, offset: number) => {
    if (context(offset).insideCommand) return match;
    if (!isChemicalFormula(match)) return match;
    return formatChemicalFormula(stripSubscriptMarkup(match));
  });

  return f;
}

/**
 * Normalizes LaTeX math formulas, delimiters, physics shorthand, and chemistry formulas.
 */
export function normalizeMathFormulas(rawText: string): string {
  if (!rawText) return '';
  return splitMarkdownImages(rawText).map(part=>part.kind==='image'?part.value:normalizeDelimitedMath(part.value)).join('');
}

/** Explicit math is already structured; never insert new delimiters inside it. */
function normalizeDelimitedMath(text:string):string {
  const explicit = /(?<!\\)(\$\$[\s\S]*?\$\$|\$(?!\$)(?:\\.|[^$\n\\])+?(?<!\\)\$|\\\[[\s\S]*?\\\]|\\\([\s\S]*?\\\)|\\begin\{equation\*?\}[\s\S]*?\\end\{equation\*?\})/g;
  let result='',cursor=0;
  for(const match of text.matchAll(explicit)){
    const value=match[0],start=match.index!;
    result+=normalizeMathText(text.slice(cursor,start));
    if(value.startsWith('$$'))result+='$$'+sanitizeLatexFormula(value.slice(2,-2))+'$$';
    else if(value.startsWith('$'))result+=repairLegacyInlineMath(value.slice(1,-1));
    else if(value.startsWith('\\('))result+='$'+sanitizeLatexFormula(value.slice(2,-2))+'$';
    else if(value.startsWith('\\['))result+='$$'+sanitizeLatexFormula(value.slice(2,-2))+'$$';
    else {
      const formula=value.replace(/^\\begin\{equation\*?\}/,'').replace(/\\end\{equation\*?\}$/,'');
      result+='$$'+sanitizeLatexFormula(formula)+'$$';
    }
    cursor=start+value.length;
  }
  return result+normalizeMathText(text.slice(cursor));
}

// Conservative raw notation support: wrap complete formula-only options, and
// bounded trigonometric equations embedded in prose. Never absorb the stem.
function wrapPhysicsNotation(text: string): string {
  text = text.replace(/(?<![\p{L}\d_\\])([A-Za-z]\d?)[ \t]*=[ \t]*([A-Za-z0-9.,]*)(sin|cos|tan|cot)\(([0-9A-Za-zπωλΔΩμαβθφϕγερστ₀-₉⁰¹²³⁴⁵⁶⁷⁸⁹⁺⁻+*/^., \t-]{1,180})\)/gu,
    (match: string) => '$'+sanitizeLatexFormula(match)+'$');
  return text.split(/\r?\n/).map(line => {
    const prefix = line.match(/^[ \t]*(?:\*?[A-D][.):][ \t]+)?/)?.[0] ?? '';
    const rest = line.slice(prefix.length);
    const boundary = /[,;](?=[ \t])|[ \t]+(?:với|trong đó|khi|nếu)(?=[ \t])|\.(?=[ \t]+\p{L})/u.exec(rest);
    const end = boundary?.index ?? rest.length;
    const candidate = rest.slice(0,end).replace(/[.?!; \t]+$/,'');
    if (/\b(?:m|cm|km|rad|kg)[ \t]*\/[ \t]*s\b/.test(candidate) || !candidate.includes('=') || !/[πωλΔΩμαβθφϕγερστ₀-₉⁰¹²³⁴⁵⁶⁷⁸⁹]/u.test(candidate) ||
        !/^[A-Za-z0-9πωλΔΩμαβθφϕγερστ₀-₉⁰¹²³⁴⁵⁶⁷⁸⁹⁺⁻=+*/^(),. \t-]{3,220}$/u.test(candidate)) return line;
    if ((candidate.match(/[A-Za-z]+/g) ?? []).some(word =>
      !/^(?:[A-Za-z]|x[st]|[a-z][A-Z]|[A-Z]{2}|sin|cos|tan|cot)$/u.test(word))) return line;
    let depth=0;
    for (const c of candidate) {
      if(c==='(')depth++;
      if(c===')'&&--depth<0)return line;
    }
    if(depth!==0)return line;
    const latex=candidate.replace(/(?<!\d)1\/2(?!\d)/g,'\\frac{1}{2}')
      .replace(/(?<=[A-Za-zπωλ])\.(?=[A-Za-zπωλ])/g,'\\cdot ');
    return prefix+'$'+sanitizeLatexFormula(latex)+'$'+rest.slice(candidate.length);
  }).join('\n');
}

function normalizeMathText(rawText: string): string {
  if (!rawText) return '';

  let text = rawText;

  // 0. Supreme Artifact Cleaning & Pre-normalization
  // Strip corruption symbols from Word / question bank copy-paste:
  // \u2B0D (⬍), \u2195 (↕), \u21C5 (⇅), \u21D5 (⇕), zero-width characters \u200B-\u200D, \uFEFF
  text = text.replace(/[\u2B0D\u2195\u21C5\u21D5\u200B-\u200D\uFEFF]/g, '');

  // Normalize digit forms only inside validated chemical candidates; never
  // flatten physics subscripts (v₀, x₁) into ordinary baseline digits.
  text = text.replace(/(?<![\p{L}\d\\])(?:[A-Z][a-z]?[0-9₀-₉]*)+(?![\p{L}\d₀-₉])/gu, token => {
    if (!/[₀-₉]/.test(token)) return token;
    const normalized = token.replace(/[₀-₉]/g,c => UNICODE_SUB_MAP[c]);
    return isChemicalFormula(normalized) ? normalized : token;
  });

  // Fix space before punctuation introduced by artifact stripping (e.g. "CH4 ," -> "CH4,")
  text = text.replace(/([a-zA-Z0-9_\)\]\}])\s+([,.;?!])/g, '$1$2');

  // Reconnect fragmented organic and carbohydrate molecules split across spaces
  // e.g. "C6 H12 O6" -> "C6H12O6", "CH3 COOH" -> "CH3COOH", "Ca (OH) 2" -> "Ca(OH)2"
  text = text.replace(/\b(C[0-9₀-₉]+)[ \t]+(H[0-9₀-₉]+)[ \t]+(O[0-9₀-₉]+)(?![\p{L}\d₀-₉])/gu,
    (_match,c: string,h: string,o: string) => (c+h+o).replace(/[₀-₉]/g,d => UNICODE_SUB_MAP[d]));
  text = text.replace(/\b(CH\d*)\s+(COOH)\b/g, '$1$2');
  text = text.replace(/\b([A-Z][a-z]?\d*)\s+\((OH)\)\s*(\d+)\b/g, '$1($2)$3');

  text = text
    // Remove AI/citation artifacts such as "[cite: 14]" or "[cite: 14, 15]"
    .replace(/\[\s*cite\s*:\s*[\d,\s]+\]/gi, '')
    // Replace non-breaking spaces with standard space
    .replace(/\u00A0/g, ' ');

  // Convert conventional scientific notation before individual powers; a
  // decimal coefficient stays intact and the multiplication sign is explicit.
  text = text.replace(/(?<![\p{L}\d_\\])(\d+(?:[.,]\d+)?)[ \t]*[.·×x*][ \t]*10\^(?:\{([+-]?\d+)\}|([+-]?\d+))(?![\p{L}\d])/gu,
    (_match, coeff: string, grouped: string|undefined, exp: string|undefined) =>
      '$'+coeff.replace(',', '{,}')+' \\times 10^{'+(grouped??exp)+'}$');
  text = wrapPhysicsNotation(text);

  // Keep Greek Unicode in prose; math mode handles it structurally.

  // 2. Physics & Math: Shorthand root fractions
  text = text.replace(
    /(?:căn|√|\\sqrt)\s*(?:\(|\{)\s*([a-zA-Z0-9_\+\-\*\^\s]+)\s*\/\s*([a-zA-Z0-9_\+\-\*\^\s]+)\s*(?:\)|\})/gi,
    (_match, num, den) => `\\sqrt{\\frac{${num.trim()}}{${den.trim()}}}`
  );

  // General roots: "căn(x)" or "√(x)" -> "\sqrt{x}"
  text = text.replace(/(?:căn|√)\s*\(\s*([^()]+)\s*\)/gi, (_match, inner) => `\\sqrt{${inner.trim()}}`);
  text = text.replace(/(?:căn|√)\s+([a-zA-Z0-9_]+)/gi, (_match, inner) => `\\sqrt{${inner.trim()}}`);

  // 3. Common Physics Formula Prefix Normalization
  text = text.replace(/\b2\s*pi\b/gi, '2\\pi');
  text = text.replace(/\b1\s*\/\s*\(?2\s*pi\)?/gi, '\\frac{1}{2\\pi}');
  text = text.replace(/\b1\s*\/\s*\(?2\s*\\pi\)?/gi, '\\frac{1}{2\\pi}');
  // Retain explicit multiplication rather than deleting the source operator.
  text = text.replace(/(?<![a-zA-Z0-9$])1\/2\s*(?=[a-zA-Z\\])/g, '\\frac{1}{2}');

  // Never infer equation boundaries from an entire line.

  // 5. Scientific notation & Powers of 10: "10^-3", "10^8"
  text = text.replace(
    /(?<![0-9a-zA-Z$\\])10\^(-?\d+)(?![0-9a-zA-Z$])/g,
    (_match, exp) => `$10^{${exp}}$`
  );
  text = text.replace(
    /(?<![a-zA-Z$\\])(\d+(?:\.\d+)?)\s*[x×*]\s*\$10\^\{(-?\d+)\}\$/g,
    (_match, coeff, exp) => `$${coeff} \\times 10^{${exp}}$`
  );

  // 6. Physics Units
  text = text.replace(/(?<![a-zA-Z0-9$\\])m\/s\^2(?![a-zA-Z0-9$])/g, '$\\text{m/s}^2$');
  text = text.replace(/(?<![a-zA-Z0-9$\\])cm\/s\^2(?![a-zA-Z0-9$])/g, '$\\text{cm/s}^2$');
  text = text.replace(/(?<![a-zA-Z0-9$\\])rad\/s(?![a-zA-Z0-9$])/g, '$\\text{rad/s}$');
  text = text.replace(/(?<![a-zA-Z0-9$\\])kg\.m\/s(?![a-zA-Z0-9$])/g, '$\\text{kg}\\cdot\\text{m/s}$');
  text = text.replace(/(?<![a-zA-Z0-9$\\])\\Omega(?![a-zA-Z0-9$])/g, '$\\Omega$');
  text = text.replace(/(?<![a-zA-Z0-9$\\])k\\Omega(?![a-zA-Z0-9$])/g, '$\\text{k}\\Omega$');
  text = text.replace(/(?<![a-zA-Z0-9$\\])M\\Omega(?![a-zA-Z0-9$])/g, '$\\text{M}\\Omega$');

  // Numeric Unicode and Word scripts are preserved until math rendering.

  // 8. Chemistry Formulas: Automatic subscripts for any valid formula
  //    (CO2, CO_2, CO_{2}, H2SO4, H_2SO_4, Ca(OH)2, Fe(OH)_{3}, ...)
  text = convertChemistryOutsideMath(text);

  // 9. Fix broken \text{CO_2} / \text{CO_{2}} / \text{O_2} where the subscript sits inside \text{...}
  text = text.replace(/\\text\{((?:[^{}]|\{[0-9]+\})+)\}/g, (match, inner: string) => {
    const normalized = stripSubscriptMarkup(inner);
    if (!/^[A-Za-z0-9()]+$/.test(normalized) || !/\d/.test(normalized)) return match;
    return isChemicalFormula(normalized) ? formatChemicalFormula(normalized) : match;
  });
  text = text.replace(/\\text\{([A-Za-z0-9_\^\(\)]*[_^][A-Za-z0-9_\^\(\)]*)\}/g, '\\mathrm{$1}');

  // Render script-bearing tokens from Word and PDF without wrapping prose.
  // Skip already-delimited math, including chemistry normalized above.
  text = text.replace(/\$\$[\s\S]*?\$\$|\$[^$\n]+\$|(?<![\p{L}\d\\])(?:[A-Za-z0-9]+|[πωλΔΩμαβθφϕγερστ])(?:[₀-₉⁰¹²³⁴⁵⁶⁷⁸⁹⁺⁻]+|[_^]\{[A-Za-z0-9+\-]+\})+(?![\p{L}\d])/gu, token =>
    token.startsWith('$') ? token : '$'+sanitizeLatexFormula(token)+'$');
  text = text.replace(/\$\$[\s\S]*?\$\$|\$[^$\n]+\$|(?<![\p{L}])\d+(?:[.,]\d+)?[πωλΔΩμαβθφϕγερστ][A-Za-z]*/gu, token =>
    token.startsWith('$') ? token : '$'+sanitizeLatexFormula(token)+'$');
  text = wrapBareCommands(text);

  // Chemistry Reaction Arrows outside $
  text = text.replace(/(?<=\s)->(?=\s)/g, '$\\to$');
  text = text.replace(/(?<=\s)-->(?=\s)/g, '$\\to$');
  text = text.replace(/(?<=\s)<=>\s*(?=\s)/g, '$\\rightleftharpoons$');

  // Do not delete a dollar-space-dollar sequence: it can be the closing
  // and opening delimiter of two distinct formulas.

  return text;
}

/**
 * Checks if a string contains known formula or character formatting issues
 * (e.g. invalid KaTeX \text{..._...}, unwrapped \text{, raw unicode subscripts, etc.)
 */
export function hasFormulaOrCharacterIssue(text: string): boolean {
  return !!text && splitMarkdownImages(text).some(part=>part.kind==='text'&&hasTextFormulaIssue(part.value));
}

function hasTextFormulaIssue(text: string): boolean {
  if (!text) return false;
  // Has corrupt artifacts \u2B0D (⬍), \u2195 (↕), \u21C5 (⇅), \u21D5 (⇕), zero-width
  if (/[\u2B0D\u2195\u21C5\u21D5\u200B-\u200D\uFEFF]/.test(text)) return true;
  // Has unicode chemical subscripts e.g. CO₂, O₂, H₁2
  if (/[\u2080-\u2089]/.test(text)) return true;
  // Has \text{..._...}
  if (/\\text\{[^\}]*_[^\}]*\}/.test(text)) return true;
  // Has unwrapped \mathrm{CO_2} or \text{CO_2}
  if (/(?<!\$)\\(?:text|mathrm)\{[A-Za-z0-9_\^\(\)]+\}(?!\$)/.test(text)) return true;
  // Has unicode chemical subscripts e.g. CO₂, O₂
  if (/\b[A-Z][A-Za-z\(\)]*[\u2080-\u2089]+/.test(text)) return true;
  // Has chemistry formulas with braces/underscores (CO_{2}, H_2SO_4) outside $
  if (convertChemistryOutsideMath(text) !== text) return true;

  // Has raw chemistry formulas e.g. CO2, H2O, O2 outside $
  const CHEM_CHECK = /\b(H2SO4|HNO3|H2O|CO2|SO2|SO3|CaCO3|Fe3O4|Fe2O3|Al2O3|O2|N2|H2|Cl2)\b/;
  if (CHEM_CHECK.test(text)) {
    const m = text.match(CHEM_CHECK);
    if (m && m.index !== undefined) {
      const before = text.slice(0, m.index);
      const dollarCount = (before.match(/\$/g) || []).length;
      if (dollarCount % 2 === 0) return true;
    }
  }
  return false;
}

/**
 * Fixes all formula and character issues in a string.
 */
export function fixFormulaAndCharacterErrors(text: string): { text: string; changed: boolean } {
  if (!text) return { text: '', changed: false };
  const normalized = normalizeMathFormulas(text);
  return {
    text: normalized,
    changed: normalized !== text,
  };
}

/**
 * Fixes character/formula issues across a Question object.
 */
export function fixQuestionFormulaErrors(question: Question): { question: Question; fixedCount: number } {
  let fixedCount = 0;
  const updated: Question = { ...question };

  // 1. Content
  if (updated.content) {
    const res = fixFormulaAndCharacterErrors(updated.content);
    if (res.changed) {
      updated.content = res.text;
      fixedCount++;
    }
  }

  // 2. Explanation
  if (updated.explanation) {
    const res = fixFormulaAndCharacterErrors(updated.explanation);
    if (res.changed) {
      updated.explanation = res.text;
      fixedCount++;
    }
  }

  // 3. Options
  if (updated.options && updated.options.length > 0) {
    updated.options = updated.options.map((opt) => {
      const res = fixFormulaAndCharacterErrors(opt.content);
      if (res.changed) {
        fixedCount++;
        return { ...opt, content: res.text };
      }
      return opt;
    });
  }

  // 4. SubItems (Part II)
  if (updated.subItems && updated.subItems.length > 0) {
    updated.subItems = updated.subItems.map((sub) => {
      const res = fixFormulaAndCharacterErrors(sub.content);
      if (res.changed) {
        fixedCount++;
        return { ...sub, content: res.text };
      }
      return sub;
    });
  }

  return { question: updated, fixedCount };
}

/**
 * Batch fixes character/formula issues across all questions in an exam.
 */
export function fixExamQuestionsCharacters(questions: Question[]): {
  questions: Question[];
  fixedQuestionsCount: number;
  totalErrorsFixed: number;
} {
  let fixedQuestionsCount = 0;
  let totalErrorsFixed = 0;

  const nextQuestions = questions.map((q) => {
    const res = fixQuestionFormulaErrors(q);
    if (res.fixedCount > 0) {
      fixedQuestionsCount++;
      totalErrorsFixed += res.fixedCount;
    }
    return res.question;
  });

  return {
    questions: nextQuestions,
    fixedQuestionsCount,
    totalErrorsFixed,
  };
}


/** Normalized inline/display chunks, shared by preview and review. */
export function splitNormalizedMath(text: string): string[] {
  return text.split(/(?<!\\)(\$\$[\s\S]*?\$\$|\$(?!\$)(?:\\.|[^$\n\\])+?(?<!\\)\$)/g);
}
