/* Answer comparison. Learners should not lose a point over a missing accent or
   a slipped key, so grading has three outcomes: correct, almost, wrong. */

import { atomLabels, chemfigCode, molecularFormula, moleculeCounts, sameElements, soleCommand } from './chemfig.js';

/* Punctuation that carries no meaning in an answer, French quotes, dashes and
   hyphens included. Symbols such as # / % & keep their meaning. */
const PUNCT = /[.,;:!?"'‘’‚‛ʼ“”„‟«»‹›()[\]{}⟦⟧¿¡…·‐‑‒–—―-]/g;
/* The letters of Chinese, Japanese and Korean, each of which may be a word. */
const CJK = '[\\p{Script=Han}\\p{Script=Hiragana}\\p{Script=Katakana}\\p{Script=Hangul}ーｰ]';
const CJK_EXCLAMATION = new RegExp('(?<=' + CJK + ')！', 'gu');
const CJK_BRACKET = new RegExp('(?<=' + CJK + ')（|（(?=' + CJK + ')', 'gu');
/* The signs of other scripts are read as the ones they stand for, so that
   你好 is right for 你好！ and a sign parts answers or items as its Latin
   form does. An enumeration comma parts digits too, as in 2、3, and after
   a letter of theirs a full-width exclamation mark is no factorial. The
   other full-width forms an input method types, digits and letters
   included, have theirs in Unicode, as do the half-width katakana. A
   full-width bracket is glued to the word before it where a Latin one
   follows a space, as in 犬（いぬ）. A text of signs alone is left as it
   is, since the sign is then what is asked. */
const SIGNS = {
  '。': '.', '｡': '.', '।': '.', '॥': '.', '、': ', ', '､': ', ', '،': ', ', '؛': ';', '؟': '?',
  '・': ' ', '･': ' ', '־': '-', '׳': "'", '״': '"', '「': '"', '」': '"', '｢': '"', '｣': '"',
  '『': '"', '』': '"', '《': '"', '》': '"', '〈': '"', '〉': '"', '【': '"', '】': '"', '〔': '"', '〕': '"',
};
const SIGN_LIST = new RegExp('[' + Object.keys(SIGNS).join('') + ']', 'g');
function latinSigns(text) {
  const value = String(text);
  if (!/[\p{L}\p{N}]/u.test(value)) return value;
  return value.replace(CJK_BRACKET, ' (').replace(CJK_EXCLAMATION, '.').replace(SIGN_LIST, (sign) => SIGNS[sign])
    .replace(/[\uFF01-\uFF9F]+/g, (run) => run.normalize('NFKC'));
}
/* The slash of ≠, ∉ or ≮ is no accent: it turns the sign into its
   opposite. The vowel points of Hebrew and Arabic go as accents do, since
   most texts leave them out, but not the hamza, which is a letter. */
const POINTS = '\\u0591-\\u05bd\\u05bf\\u05c1\\u05c2\\u05c4\\u05c5\\u05c7\\u064b-\\u0652\\u0670';
const POINTED = new RegExp('[' + POINTS + ']');
const DIACRITICS = new RegExp('[\\u0300-\\u0337\\u0339-\\u036f' + POINTS + ']', 'g');
/* Ligatures are spelling, not accents: "coeur" is how "cœur" is typed. */
const LIGATURES = { 'œ': 'oe', 'æ': 'ae', 'ß': 'ss' };
/* Letters that NFD does not split into a base and a mark. */
const STROKES = { 'ø': 'o', 'ł': 'l', 'đ': 'd', 'ı': 'i' };
/* A hyphen or dash that opens a number is a minus sign. It becomes U+2212,
   which the punctuation strip leaves alone, so "5" is not taken for "-5".
   A minus sign U+2212 reads first as the hyphen it looks like, so that one
   that opens no number is punctuation too, as in Cl−·Fe, and so does a
   raised minus typed in a text answer, as in ion chlorure Cl⁻. */
const SIGN = /(^|[^\p{L}\d])[-–](?=\d)/gu;
/* A space followed by three digits only groups them, as in "1 000", so it
   goes before the punctuation strip turns a point, comma or colon into one. */
const DIGIT_GROUP = /(\d)\s+(?=\d{3}(?!\d))/g;
/* A number that starts with its point, as .5 or -.5, is 0.5: without its
   zero the punctuation strip would leave 5. It starts the answer, or
   follows an opening bracket or quote, spaces aside, as in (.5) or « .5 »,
   so that a space alone never decides. */
const LEADING_POINT = /^([-–−+]?)\s*([.,])\s*(?=\d)/;
const STARTING_POINT = /(?<=[([{«"“‘']\s*)([-–−+]?)([.,])(?=\d)/g;

/* Superscript letters are the plain letters of an abbreviation, as in
   "1ᵉʳ" or "Mˡˡᵉ", so they fold to them. The arrows of a gas and of a
   precipitate are typed as in \ce, as in AgCl v for AgCl↓, the micro
   sign of a keyboard is the Greek letter, and the signs the editor writes,
   as → for -> or ← for <-, are right as they were typed, <=> for ⇔ as
   for ⇌, and K_{sp} or K_sp for the Kₛₚ it wrote: the underscore of an
   index and the caret of an exponent may be left out, so V_max is
   V_{max} and xe^x is xeˣ, but not between two digits, as 2^10 is no
   210. A lowered digit is a digit, so H₂O is right for a card that
   writes H2O. A minus that touches a number stays one, as in x<-1,
   while compteur <- 0 is an arrow. The dot operator ⋅, which KaTeX
   draws, and the bullet ∙ are the middle dot ·. A star beside a letter is the point of a product, N*m
   for N·m, and between two digits the times sign, as that dot is, so
   that 2*3 is 2·3 but not 2,3, except as the point of a hydrate, after a
   letter or a bracket and its digits and before a number and a letter,
   which a point may be too: CuSO4.5H2O is CuSO4·5H2O and Ni(NO3)2.6H2O is
   Ni(NO3)2·6H2O, the number a half too, as in CaSO4.1/2H2O. That point is found first and
   what stands before it looked at only there, so that a long run of
   digits is not read again from each of them. */
const KEPT_MINUS = '\uE004';
export function normalize(text, stripAccents = true) {
  let out = String(text).normalize('NFC').toLowerCase().trim();
  /* The minus of an exponent stays a minus, as in xe^-x, xe^(-x) or xe⁻ˣ,
     which are no xeˣ: it is held aside while punctuation goes. */
  out = out.replace(/\^\s*(?:([({])\s*)?[-−–⁻](?=[\p{L}\p{N}])|⁻(?=[\p{L}\p{N}])/gu, (found, bracket) => (bracket ?? '') + KEPT_MINUS);
  out = out.replace(/\p{Lm}/gu, (char) => char.normalize('NFKC')).replace(/[↑↓]/g, (char) => SPELLED[char]).replace(/µ/g, 'μ')
    .replace(/[₀-₉]/g, (digit) => SUBSCRIPTS[digit]).replace(/[⋅∙]/g, '·').replace(/[‖∥]/g, '||')
    .replace(TYPED_SIGN, (found) => TYPED[found]).replace(/<-(?![\d.,])/g, '←').replace(/⇔/g, '⇌').replace(/[_^]\s*(?=[{(\p{L}])|(?<!\d\s*)[_^]\s*(?=\d)/gu, '');
  out = out.replace(/[œæß]/g, (char) => LIGATURES[char]);
  if (stripAccents) out = out.normalize('NFD').replace(DIACRITICS, '').replace(/[øłđı]/g, (char) => STROKES[char]);
  out = out.replace(/[−⁻]/g, '-').replace(LEADING_POINT, '$10$2').replace(STARTING_POINT, '$10$2').replace(SIGN, '$1−').replace(DIGIT_GROUP, '$1')
    .replace(/[.*·](?<=[\p{L})\]]\d+\s*[.*·])\s*(?=\d+(?:[.,]\d+|\s*\/\s*\d+)?\s*\p{L})/gu, ' ').replace(/(?<=\d)\s*[*·]\s*(?=\d)/g, '×').replace(/(?<=\p{L})\s*\*\s*(?=[\p{L}\d])|(?<=\d)\s*\*\s*(?=\p{L})/gu, '·')
    .replace(PUNCT, ' ').replace(/\s+/g, ' ').trim().replaceAll(KEPT_MINUS, '−');
  return out;
}

/* Maths keeps what words may drop: brackets and minus signs decide what a
   formula means, so "2x+1" is not "2(x+1)". Text is maths when it holds an
   operator or a maths sign, a number followed by an exclamation mark, which
   is a factorial, a pi that is not part of a Greek word, a Greek letter set
   against a Latin letter or a digit, as "Δx", or when it is built only from
   single letters, digits, operators and primes, as "x-y" or "u'/u". A
   function name such as sin or ln counts as a single letter. Superscript
   letters are exponents, as in "eˣ", unless a word sits next to them, as
   in "XIXᵉ siècle", or they end an abbreviation: two or more of them, or
   a lone ᵉ, after a digit or a capital, as in "1ᵉʳ", "2ᵉ" or "Mᵐᵉ".
   Arrows and the signs of sets and logic only make a formula without
   words, so "cheval → chevaux" stays text while "x → 0" does not. A
   slash with a space beside it and a bracket after a space are no
   operators: they set alternatives and a precision apart, as in any text,
   so "y / e" and "α (Α)" are no formulas, while "u/v" and "f(x)" are, a
   prime written as a curly quote too, as in "u’/v", as phones set it,
   and a minus written as an en dash, as in "x – 1". A
   colon may stand in a formula, as in "f : ℝ → ℝ", and so may a semicolon
   between brackets or braces, as in "x ∈ [0 ; 1]" or "{1 ; 2}", where it
   reads as a comma, while one elsewhere parts two answers, as in
   "x-1 ; 1-x". */
const MATH_SIGN = /[+=<>×÷*^√∑∏∫∬∮±∓≤≥⩽⩾≠≈≡≢∝∞∂∇⇌⇄⇋′∉∄⊄≮≯⁰¹²³⁴⁵⁶⁷⁸⁹⁺⁻ⁿ₀₁₂₃₄₅₆₇₈₉₊₋₌ₐₑₕᵢⱼₖₗₘₙₒₚᵣₛₜᵤᵥₓ½¼¾⅓⅔]|\d!|(^|[^\p{Script=Greek}])π(?!\p{Script=Greek})|\p{Script=Greek}[a-z\d]|[a-z\d]\p{Script=Greek}/iu;
const FORMULA = /^[\s\p{L}\d.,:()[\]{}⟦⟧+\-−–*·⋅/^_=<>!|‖∥'’ʼ′→←⇒⇔↔∈∉⊂⊆∪∩∀∃¬∧∨⊕⊖]*$/u;
const BRACKETED = /(?:\[\[|\]\]|[[\]{⟦⟧])[^[\]{}⟦⟧]*(?:\[\[|\]\]|[[\]}⟦⟧])/g;
const bracketComma = (text) => text.replace(BRACKETED, (found) => found.replaceAll(';', ','));
/* An interval or a set of numbers is a formula too, though no letter sits
   in it, as [0 ; 1], ]-1, 1/2[, [[1 ; 10]] or {1 ; 2}, and so is a union of
   them, as [1 ; 2] ∪ [3 ; 4]. */
const SET_NUMBER = '[-−+]?(?:\\d+(?:[.,]\\d+)?|[.,]\\d+)(?:\\/\\d+)?';
const NUMBER_GROUP = '(?:\\[\\[|\\]\\]|[[\\]{⟦⟧])\\s*' + SET_NUMBER + '(?:\\s*(?:;|,(?=\\s))\\s*' + SET_NUMBER + ')+\\s*(?:\\[\\[|\\]\\]|[[\\]}⟦⟧])';
/* Numbers alone with a number glued before a fraction in brackets are a
   formula too, as 2(1/3) is the product of 2 and 1/3, while after a space
   the bracket stays a precision, as in 3 (1/2). */
const NUMBERS_ONLY = /^[\d\s.,/()+\-−*·×]*$/;
const NUMBER_FRACTION = /\d\([\d\s.,]*\/[\d\s.,]*\)/;
/* A fraction of whole numbers below one, as in a mixed number. */
const isMixed = (top, bottom) => Number(top) < Number(bottom);
const NUMBER_SET = new RegExp('^\\s*' + NUMBER_GROUP + '(?:\\s*[∪∩]\\s*' + NUMBER_GROUP + ')*\\s*$');
const OPERATOR = /[-−–*·⋅/^_=<>()[\]{}⟦⟧!|‖∥→←⇒⇔↔∈∉⊂⊆∪∩∀∃¬∧∨⊕⊖]/u;
const FUNCTIONS = 'arcsin|arccos|arctan|sinh|cosh|tanh|sin|cos|tan|cot|ln|log|exp|sqrt';
/* Operator names, whose bracket holds their argument, as in ker(f). */
const OPERATORS = 'det|var|cov|max|min|arg|lim|sup|inf|pgcd|ppcm|gcd|lcm|card|deg|ker|dim|rang|rank|sgn|re|im|id|ch|sh|th|cotan|cotg|tg|sec|cosec|csc|argsh|argch|argth|arcsinh|arccosh|arctanh|abs|erf|rg|tr|lg|coth|sech|csch|arccot|arctg|arcsec|arccsc|arsinh|arcosh|artanh|grad|rot|div|conj|ceil|erfc|gamma|ent|floor|sign';
const FORMULA_POINT = new RegExp('(^|[^\\p{L}\\d.,)\\]]|,(?=\\.)|(?<!\\p{L})(?:' + FUNCTIONS + '))(?:\\.|(?<![+-]),)(?=\\d)', 'gu');
/* A function name counts as one letter, after a digit too, as in 2ln(x),
   and after a letter that it is called on, as in xln(x), but not before
   a digit, as in log2(n). */
const FUNCTION_NAME = new RegExp('(?<!\\p{L})(\\p{L}(?=(?:' + FUNCTIONS + ')\\())?(?:' + FUNCTIONS + ')(?![\\p{L}\\d])', 'giu');
/* A word of two letters or more that is no function or operator name, so
   that a card without one, as x y, sin x or sh x, reads as maths. */
const LETTER_WORD = new RegExp('(?<!\\p{L})(?!(?:' + FUNCTIONS + '|' + OPERATORS + ')(?!\\p{L}))\\p{L}{2}', 'iu');
const FUNCTION_WORD = new RegExp('^(?:' + FUNCTIONS + ')$');
/* A function name that ends a text, as before the bracket of its call. */
const CALLED = new RegExp('(?<!\\p{L})(?:' + FUNCTIONS + ')$', 'u');
const FUNCTION_SPACE = new RegExp('(?<!\\p{L})(' + FUNCTIONS + ') (?=[\\p{L}\\d(])', 'gu');
/* Stands for a star that joins two terms once it is taken away, so that
   a call reads across it, as sin(2*x) as sin(2x), and brackets around a
   product do not pass for a lone call, as in (√2·x). */
const JOINED = '\uE005';
/* Stands for the underscore of a base of log, lowered, after an underscore
   or glued before its bracket or its argument, as in log₂(x), log_2 x,
   log2(x) or log2 x, so that it stays apart from the argument: log₂(x) is
   no log(2x), while log2 = 0,301 holds no base. */
const BASE = '\uE007';
const LOG_BASE = /log(?:([₀-₉]+)|_\s*(?:\{\s*(\d+)\s*\}|\(\s*(\d+)\s*\)|(\d+)))|(?<!\p{L}\p{L})log(\d+)(?=\s*\(|\s+[\p{L}\d(√|])/gu;
const CALL_ARGUMENT = '(?:' + JOINED + '*[\\p{L}\\d.])+' + JOINED + '*';
const FUNCTION_CALL = new RegExp('(' + FUNCTIONS + ')(\\^[\\p{L}\\d]+|' + BASE + '\\d+)?' + JOINED + '?\\((' + CALL_ARGUMENT + ')\\)', 'gu');
/* A call whose whole content is another call, as sqrt(ln(x)), loses its
   brackets too, before the inner call does, while one of a product, as
   sin(cos(x)cos(x)) or sin(x cos(x)), keeps them. The power of an inner
   function holds no function name, so that the names read one way only. */
const NESTED_CALL = new RegExp('(' + FUNCTIONS + ')(\\^[\\p{L}\\d]+|' + BASE + '\\d+)?\\(((?:(?:' + FUNCTIONS + ')(?:\\^(?:(?!(?:' + FUNCTIONS + '))[\\p{L}\\d])+|' + BASE + '\\d+)?)+\\(' + CALL_ARGUMENT + '\\))\\)', 'gu');
/* Brackets around a function and its argument alone may go as well, as in
   (ln x)/x or 1/(ln(1+x)), unless a power or another term follows them, as
   in (sin x)^2, or an argument out of brackets holds another function, as
   in 1/(sin x cos x). They go before the brackets of the call itself, so
   that those of (sin(2)x) stay. The digits of a base of log are taken all
   at once, the argument after them being any rest, so that a long run of
   them is not split each way. */
const ARGUMENT = '(?:(?!(?:' + FUNCTIONS + '))[\\p{L}\\d.])+';
const LONE_CALL = new RegExp('(?<![\\p{L}\\d)\\]\'′' + JOINED + '])\\(((?:' + FUNCTIONS + ')(?:\\^[\\p{L}\\d](?:' + ARGUMENT + '|\\([^()]*\\))|' + BASE + '\\d+(?!\\d)(?:' + ARGUMENT + '|\\([^()]*\\))?|' + ARGUMENT + '|\\([^()]*\\)))\\)(?![\\p{L}\\d(\\[^_!\'′' + JOINED + '])', 'gu');
/* Brackets around a side of a slash may go too where they change
   nothing: around a numerator that holds no sum, as in (x^2)/2, (2x)/3
   or (-1)/x^2, and a denominator that holds a single factor, a letter, a
   number or an absolute value with its powers, indices, primes or
   factorial, or a letter and its argument, as in 1/(e^x), 1/(|x+1|) or
   1/(f(x)), the letter after a ∂ too, as in (∂f)/(∂x), while a product,
   as in 1/(2x), keeps them, and so does a side with a term next to it,
   as in 1/(x^2)y. A numerator may hold the stars of a product, as in
   (n*R*T)/V, unless a function holds them too, as in (√2·x)/3, which is
   no √(2x)/3. Each piece of either can be read one way only, so a side
   that fails is not tried again. */
const FACTOR = '(?:(?:partial)?\\p{L}\\d*(?:\\([^()+\\-−]*\\))?|\\d+(?:\\.\\d+)?|\\|[^|]*\\||‖[^‖]*‖)(?:[\\^_](?:[+\\-−]?(?:\\d+|\\p{L})|\\([^()]*\\))|[\'′!])*';
const CALLED_ANYWHERE = new RegExp(FUNCTIONS);
const NUMERATOR = '[+\\-−]?(?:[\\^_][+\\-−]?|[\\p{L}\\d.\'′!' + JOINED + ']|\\([^()]*\\)|\\|[^|]*\\||‖[^‖]*‖)+';
const SIDE = new RegExp('(?<=\\/)\\((' + FACTOR + ')\\)(?![\\p{L}\\d(\\[^_!\'′|‖' + JOINED + '])|(?<![\\p{L}\\d)\\]\'′!|‖/^_' + JOINED + '])\\((' + NUMERATOR + ')\\)(?=\\/)', 'gu');
const LETTER_EXPONENTS = 'ᵃᵇᶜᵈᵉⁱᵏᵐᵖᵗᵘᵛˣʸᶻ⁼⁽⁾';
const ABBREVIATION = /(?<=[\d\p{Lu}])(?:\p{Lm}{2,}|ᵉ)(?!\p{Lm})/gu;
/* A run of spaces is taken from its first one, or a long run with no
   slash or bracket after it would be tried again from each of its spaces. */
const SET_APART = /(?<!\s)\s+\/\s*|\/\s+|(?<!\s)\s+\([^()]*\)/g;

/* A chemical formula alone that ends on a minus, as Cl- or NO3-, is an ion,
   its minus a charge: a word such as pré- or -ment holds none. The minus
   may be a minus sign, a dash or a raised minus, as in Cl−, Cl– or Cl⁻,
   but not the start of an arrow, as in ADN-> ARN. */
const ION_BODY = '(?:[A-Z][a-z]?\\d*|[()[\\]]\\d*)+';
const ION = '\\d*' + ION_BODY + '[-−–⁻](?!>)';
const ANION = new RegExp('^' + ION + '$');
/* A word is one too with punctuation around it, as (Cl-) or Cl-. */
const ION_WORD = new RegExp('^[^\\p{L}\\d()[\\]]*' + ION + '[^\\p{L}\\d\\-−–⁻]*$', 'u');
/* The elements of an ion and their numbers, as Cl in 2(Cl-). */
const ION_NAME = new RegExp('\\d*(' + ION_BODY + ')[-−–⁻]', 'u');

export function isMath(text) {
  /* A modifier apostrophe is one, as a prime, though Unicode makes it a
     letter: uʼ/u is u’/u. */
  const value = String(text).replace(ABBREVIATION, '').replaceAll('ʼ', '’');
  if (MATH_SIGN.test(value) || ANION.test(value.trim()) || NUMBER_SET.test(value)) return true;
  if (NUMBERS_ONLY.test(value) && NUMBER_FRACTION.test(value)) return true;
  const bare = value.replace(FUNCTION_NAME, (found, letter) => (letter ? letter + ' ' : '') + 'f');
  const chars = [...bare];
  if (chars.some((char) => LETTER_EXPONENTS.includes(char))
    && !/\p{L}{2}/u.test(chars.filter((char) => !LETTER_EXPONENTS.includes(char)).join(''))) return true;
  return FORMULA.test(bracketComma(bare)) && /\p{L}/u.test(bare)
    && !/\p{L}{2}/u.test(bare)
    && OPERATOR.test(bare.replace(SET_APART, ' '));
}

/* Signs a keyboard lacks, as they are typed instead: x^2 for x², H2O for
   H₂O, x_n for xₙ, sqrt for √, <= for ≤, -> for →, pi or alpha for the
   Greek letters. An exponent or an index with a sign inside holds
   together, as it is typed: xⁿ⁻¹ is x^(n-1) and uₙ₊₁ is u_(n+1). */
const SUPERSCRIPTS = {
  '⁰': '0', '¹': '1', '²': '2', '³': '3', '⁴': '4', '⁵': '5', '⁶': '6', '⁷': '7', '⁸': '8', '⁹': '9',
  '⁺': '+', '⁻': '-', '⁼': '=', '⁽': '(', '⁾': ')',
  'ᵃ': 'a', 'ᵇ': 'b', 'ᶜ': 'c', 'ᵈ': 'd', 'ᵉ': 'e', 'ⁱ': 'i', 'ᵏ': 'k', 'ᵐ': 'm', 'ⁿ': 'n', 'ᵖ': 'p',
  'ᵗ': 't', 'ᵘ': 'u', 'ᵛ': 'v', 'ˣ': 'x', 'ʸ': 'y', 'ᶻ': 'z',
};
const SUBSCRIPTS = {
  '₀': '0', '₁': '1', '₂': '2', '₃': '3', '₄': '4', '₅': '5', '₆': '6', '₇': '7', '₈': '8', '₉': '9',
  '₊': '+', '₋': '-', '₌': '=', '₍': '(', '₎': ')',
  'ₐ': 'a', 'ₑ': 'e', 'ₕ': 'h', 'ᵢ': 'i', 'ⱼ': 'j', 'ₖ': 'k', 'ₗ': 'l', 'ₘ': 'm', 'ₙ': 'n', 'ₒ': 'o',
  'ₚ': 'p', 'ᵣ': 'r', 'ₛ': 's', 'ₜ': 't', 'ᵤ': 'u', 'ᵥ': 'v', 'ₓ': 'x',
};
const run = (table) => new RegExp('[' + Object.keys(table).join('') + ']+', 'g');
const SUPERSCRIPT_RUN = run(SUPERSCRIPTS);
const SUBSCRIPT_RUN = run(SUBSCRIPTS);
/* An index after a power on its base, each raised or lowered, or typed
   after its caret or underscore, as in x²₁, x^2_1, x²_1 or v^2_max, so
   that it may go before the power, as it is drawn, and not pass for more
   digits of it. A raised run is taken from its first character, so that
   one with no index after it is read once. */
const RAISED_CHARS = Object.keys(SUPERSCRIPTS).join('');
const TYPED_GROUP = '\\([^()]*\\)|\\{[^{}]*\\}';
const POWER_INDEX = new RegExp('(?<=[\\p{L}\\d)\\]}])(?<![' + RAISED_CHARS + '])([' + RAISED_CHARS + ']+|\\^[+\\-−]?(?:\\d+(?:[.,]\\d+)?(?![.,]?\\d)|' + TYPED_GROUP + '|\\p{L}(?![\\p{L}\\d])))'
  + '([' + Object.keys(SUBSCRIPTS).join('') + ']+|_(?:' + TYPED_GROUP + '|\\d+(?![.,]?\\d)|\\p{L}+(?![\\p{L}\\d])))', 'gu');
const SPELLED = {
  '×': '*', '·': '*', '⋅': '*', '∙': '*', '÷': '/', '⁄': '/', '−': '-', '–': '-', '≤': '<=', '≥': '>=', '⩽': '<=', '⩾': '>=', '≠': '!=', '√': 'sqrt', '′': "'", '’': "'", 'ʼ': "'",
  '±': '+-', '≈': '~=', '→': '->', '←': '<-', '⇒': '=>', '⇌': '<=>', '⇔': '<=>', '↔': '<->', '⇄': '<-->', '⇋': '<<=>', '≡': '#',
  '↑': '^', '↓': 'v', '…': '...', '⋯': '...', '‖': '||', '∥': '||', '⟦': '[[', '⟧': ']]',
  '∞': 'inf', '∫': 'int', '∑': 'sum', '∏': 'prod', '∂': 'partial', '∇': 'nabla', '⊕': 'oplus', '⊖': 'ominus', '∈': 'in', 'ℕ': 'n', 'ℤ': 'z', 'ℚ': 'q', 'ℝ': 'r', 'ℂ': 'c',
  '½': '1/2', '¼': '1/4', '¾': '3/4', '⅓': '1/3', '⅔': '2/3',
  'α': 'alpha', 'β': 'beta', 'γ': 'gamma', 'δ': 'delta', 'ε': 'epsilon', 'ζ': 'zeta', 'η': 'eta',
  'θ': 'theta', 'ι': 'iota', 'κ': 'kappa', 'λ': 'lambda', 'μ': 'mu', 'µ': 'mu', 'ν': 'nu', 'ξ': 'xi', 'ο': 'omicron',
  'π': 'pi', 'ρ': 'rho', 'σ': 'sigma', 'ς': 'sigma', 'τ': 'tau', 'υ': 'upsilon', 'φ': 'phi', 'χ': 'chi',
  'ψ': 'psi', 'ω': 'omega',
};
const SPELLED_SIGN = new RegExp('[' + Object.keys(SPELLED).join('') + ']', 'g');
/* A sign that ends an exponent or a chemical formula is a charge, as in
   SO4^2- or Na+ + Cl-, spaces aside, when nothing or another operator
   follows it, or the state of a solution, as in Cu^2+(aq), and so is a
   run of pluses, as in Ca++, the longest one that ends so, spaces aside:
   in Na+ + Cl- the second plus is an operator. A minus right
   before >, or with spaces around it before >, as in x - > 0, is an
   arrow, but F- > Cl- orders two ions. The other states, (s), (l) and
   (g), could be letters in brackets in maths: only chemistry, in \ce and
   in a chemistry set, reads them after a charge. A state lowered after
   its underscore ends a charge too, as in CO3^2-_(aq). */
const STATE = '\\((?:aq|s|l|g)\\)';
const NOT_ARROW = '(?!>|(?<=\\s[\\-−])\\s+>)';
const CHARGE_SIGN = '(?:\\+(?:\\s*\\+)*|[\\-−]' + NOT_ARROW + ')';
/* Stands for the point of a hydrate after a charge, as in Fe^3+.6H2O,
   Na⁺·5H₂O or Cu²+.nH2O: it ends the charge, which then reads as Fe³⁺
   does, and its count takes no zero, as a decimal .6 would, spaces
   aside. A sign with no caret is no such charge, as H₂+.5O₂ is half an
   oxygen. A run of raised digits is taken from its first one, so that it
   is read once. */
const HYDRATE_MARK = '\uE008';
const CHARGED_HYDRATE = new RegExp('([⁺⁻]|(?<![⁰¹²³⁴-⁹])[⁰¹²³⁴-⁹]+\\s*[+\\-−]|\\^\\s*(?:\\(\\s*\\d+\\s*\\)\\s*[+\\-−]+|\\{\\s*\\d+\\s*\\}\\s*[+\\-−]+|\\(\\s*\\d*\\s*[+\\-−]+\\s*\\)|\\{\\s*\\d*\\s*[+\\-−]+\\s*\\}|(?:\\d\\s*)*[+\\-−]+))\\s*[.·⋅∙*]\\s*(?=(?:\\d+(?:[.,/]\\d+)?\\s*|[½¼¾⅓⅔]\\s*|\\p{Ll})?\\p{Lu})', 'gu');
const CHARGE_END = '(?=\\s*(?:$|[+\\-−=<>→⇌⇄⇋⇔↔' + HYDRATE_MARK + ']|\\(\\s*a\\s*q\\s*\\)|_\\s*(?:\\{\\s*)?(?:\\(\\s*)?(?:aq|s|l|g)(?![a-z])))';
const CHARGE = CHARGE_SIGN + CHARGE_END;
/* After a caret the pluses of a charge are typed together, so that in
   Mg^2+ + the last plus stands alone, as the editor writes Mg²⁺ +. */
const RAISED_SIGN = '(?:\\++|[\\-−]' + NOT_ARROW + ')';
/* The digits of a charge may sit in brackets, as in Mg^{2}+, and a
   letter may stand for them, as in M^n+ or M^{n}+. After its caret a
   charge may close a bracket too, as in [Fe^3+], read as [Fe³⁺] is. */
const EXPONENT_CHARGE = new RegExp('\\^\\s*(?:\\(\\s*((?:\\d\\s*)+|\\p{L}\\s*)\\)\\s*|((?:\\d\\s*)*|\\p{L}\\s*))(' + RAISED_SIGN + CHARGE_END + '|' + RAISED_SIGN + '(?=\\s*[)\\]]))', 'gu');
const BARE_CHARGE = new RegExp('([\\p{L}\\d)\\]])\\s*(' + CHARGE + ')', 'gu');

/* A run of superscripts or subscripts as it is typed after its caret or
   underscore, in brackets when it holds a sign after its first character,
   unless it is one sign repeated, as the charge ⁺⁺ typed ^++. */
function script(mark, plain) {
  return mark + (/.[-+=]/.test(plain) && !plain.startsWith('(') && !/^(?:\++|-+)$/.test(plain) ? '(' + plain + ')' : plain);
}

/* A charge before a state other than that of a solution, as in Na+(g)
   or Cu^2+(s), read as \ce reads it. It follows a letter or a bracket
   and its index, spaces aside, as both sides must read alike: x-(s) then
   reads as a charge too, though not after a raised group, as in
   Mg²⁻ + (s), where the plus is no charge. It is looked for once the
   raised and lowered signs are written as they are typed, so that x²-(s)
   and x^2-(s) read alike, as do NH₄+(l) and NH4+(l). Its digits may sit
   in brackets, as in Mg^{2}+(s), and the pluses after its caret are
   typed together, as in Mg^2+ + (s). Each space sits in a group that
   needs a digit or a sign after it, so that a long run of them is not
   tried in many ways. */
const SOLID_CHARGE = /((?:\p{L}|\]|\)(?<!\^\s*\([^()]*\)))(?:\s*(?:_\s*)?\d)*)\s*(?:\^\s*(?:\(\s*((?:\d\s*)+|\p{L}\s*)\)\s*([+-])|((?:\d\s*)*(?:\++|-)|\p{L}\s*[+-]))|(\+(?:\s*\+)*|-))(?=\s*\(\s*[slg]\s*\))/gu;

/* A formula is compared as written, apart from case, spaces, a decimal
   comma and the signs spelled as they are typed. Brackets around a single
   term after a function name, a caret or an underscore may go, so sin(x)
   is sin x, x^(2) is x² and 10^(-3) is 10⁻³. An index made of digits
   needs no underscore, as in H2O. A star between anything but two digits,
   and a point before a letter, is a product that may as well be left out:
   2*x is 2x, mol.L is mol·L and NH3.H2O is NH₃·H₂O. */
const NUCLIDE = '\uE001';

/* A text with a pattern replaced again until it no longer matches, as
   deep as LaTeX is read, so that nested groups go one level at a time. */
function innermost(text, pattern, replacement) {
  let out = text;
  for (let depth = 0; depth < LATEX_DEPTH; depth++) {
    const next = out.replace(pattern, replacement);
    if (next === out) break;
    out = next;
  }
  return out;
}

function formula(text) {
  const braced = String(text).normalize('NFC').replaceAll(NUCLIDE, '').replaceAll(HYDRATE_MARK, '')
    .replace(CHARGED_HYDRATE, (found, charge) => charge + HYDRATE_MARK)
    .toLowerCase()
    .replace(LOG_BASE, (found, lowered, braced, bracketed, typed, glued) => 'log' + BASE + (lowered ? [...lowered].map((char) => SUBSCRIPTS[char]).join('') : braced ?? bracketed ?? typed ?? glued))
    /* Ligatures are spelling, typed as a keyboard does: oeuf for œuf. */
    .replace(/[œæß]/g, (char) => LIGATURES[char])
    /* A nuclide is read with its atomic number first, ¹⁴₆C as ₆¹⁴C, so
       that the order of its numbers does not count, and its atomic number
       may be typed on the line, as in 6¹⁴C or ¹⁴6C, but not after a power
       of a number, as in 10² 3x. What stands before it, spaces aside, is
       no letter, bracket or raised or lowered sign. A
       mark keeps its number from a comma before it, which would make one
       decimal number of them, and goes once that is read. */
    .replace(/(?<![\p{L})\]₀-₉₋⁰¹²³⁴-⁹⁺⁻]\s*)([⁰¹²³⁴-⁹](?:\s*[⁰¹²³⁴-⁹])*)\s*([₀-₉₋](?:\s*[₀-₉₋])*|(?<!\d[⁰¹²³⁴-⁹\s]*)\d(?:\s*\d)*)(?=\s*\p{L})/gu,
      (found, raised, lowered) => NUCLIDE + (lowered + raised).replace(/\s+/g, ''))
    /* A mass number typed after a caret and an atomic number lowered, as in
       ^14₆C, are the two numbers of a nuclide too, the mass in brackets or
       braces or not, as in ^(14)₆C. */
    .replace(/(?<![\p{L})\]₀-₉₋⁰¹²³⁴-⁹⁺⁻]\s*)\^\s*(?:\(\s*(\d+)\s*\)|\{\s*(\d+)\s*\}|(\d+))\s*([₀-₉₋](?:\s*[₀-₉₋])*)(?=\s*\p{L})/gu,
      (found, bracketed, braced, mass, lowered) => '^' + (bracketed ?? braced ?? mass) + '_' + [...lowered.replace(/\s+/g, '')].map((char) => SUBSCRIPTS[char]).join(''))
    /* And so are a mass number after a caret, in brackets or braces, and
       an atomic number on the line, as in ^(14)6C or ^{14}6C, read as
       ¹⁴6C is, after no number either, as in 10^(2)3x. Without them a
       space alone would part the numbers, as in ^14 6C and ^146C. */
    .replace(/(?<![\p{L})\]₀-₉₋⁰¹²³⁴-⁹⁺⁻\d]\s*)\^\s*(?:\(\s*(\d+)\s*\)|\{\s*(\d+)\s*\})\s*(\d+)(?=\s*\p{L})/gu,
      (found, bracketed, braced, number) => '^' + (bracketed ?? braced) + '_' + number)
    /* A power before an index reads after it, as KaTeX draws x^2_1 as
       x_1^2, unless it is a charge before a state, as in Cu²⁺₍ₐq₎. */
    .replace(POWER_INDEX, (found, power, index) => (/[+\-−⁺⁻]\s*[)}]?$/.test(power) ? found : index + power))
    .replace(SUPERSCRIPT_RUN, (found) => script('^', [...found].map((char) => SUPERSCRIPTS[char]).join('')))
    .replace(SUBSCRIPT_RUN, (found) => {
      const plain = [...found].map((char) => SUBSCRIPTS[char]).join('');
      return /^\d+$/.test(plain) ? plain : script('_', plain);
    })
    .replace(SPELLED_SIGN, (char) => SPELLED[char])
    .replace(/infinity/g, 'inf')
    /* An empty group is nothing and a group of a name alone before a
       caret or an underscore is the name, as in {}^{14}C or {Fe}^{3+}, as
       \ce reads them, while {1} elsewhere is a set. */
    .replace(/\{\s*\}/g, '')
    .replace(/(?<![\^_]\s*)\{([\p{L}\d()[\]\s]+)\}(?=\s*[\^_])/gu, '$1');
  /* A group in braces after a caret or an underscore is one in brackets,
     the innermost first, as in e^{x_{0}}, a space before it aside, as in
     x^ {2}. */
  const products = innermost(braced, /([\^_])\s*\{([^{}]*)\}/g, '$1($2)')
    /* A state typed lowered, as H2O_{(l)}, is the state. */
    .replace(/_\(\s*\(\s*(aq|s|l|g)\s*\)\s*\)/g, '($1)')
    .replace(SOLID_CHARGE, (found, base, digits, after, raised, sign) => (base + script('^', digits ? digits + after : raised ?? sign)).replace(/\s+/g, ''))
    .replace(EXPONENT_CHARGE, (found, bracketed, raised, sign) => {
      const digits = (bracketed ?? raised).replace(/\s+/g, '');
      return digits ? '^(' + digits + sign + ')' : '^' + sign;
    })
    .replace(BARE_CHARGE, '$1^$2')
    .replace(/(\d),(?=\d)/g, '$1.')
    /* Between brackets or braces a semicolon is a comma, as French writes
       [0 ; 1] for [0, 1]. */
    .replace(BRACKETED, (found) => found.replaceAll(';', ','))
    .replaceAll(NUCLIDE, '')
    /* A number and a power of ten set apart are a product, as mhchem
       draws \pu{2 e3 g/L} as 2 10³ g/L, rather than one number once the
       spaces go. */
    /* A point after a number that has its decimal mark already is a times
       sign, as French writes 6,02.10^23 for 6,02·10²³, spaces aside, an
       index being no such number, as in CaSO4.0.5H2O. It is read while the
       spaces still part a word from the number, as in environ 6,02.10^23. */
    .replace(/(?<![\p{L}\d)\]_^])(\d+\.\d+)\s*\.\s*(?=\d)/gu, '$1*')
    .replace(/(\d)\s+(?=10\^)/g, '$1*')
    .replace(/\s+/g, '')
    /* A point before a letter or a bracket is a product, as in mol.L,
       NH3.H2O or J.mol^-1.K^-1, after a letter, a digit or a bracket, but
       not after the bracket of a charge, as in Na^(+).nH2O, read as
       Na⁺.nH2O is. */
    .replace(/([\p{L}\d\]]|(?<!\^\([^()]*[+\-−])\))\.(?=[\p{L}([])/gu, '$1*')
    /* The equilibrium \ce writes <=>>, which reads ⇌, is typed either way. */
    .replace(/<=>>/g, '<=>');
  /* The brackets go before the stars, so that a^(2)*3 keeps its star
     as a^2*3 does. An index typed inside, as in e^(-k_1 t), reads as
     one lowered, as in e^(-k₁t), and brackets inside go first, as in
     x_(n_(1)). A star that joins two terms may sit inside, as in e^(2*x),
     but not a times sign between two digits, as in 10^(2*3). */
  const out = innermost(products, /([\^_])\(([+-]?(?:[\p{L}\d]|_(?=\d)|\*(?=\p{L})|(?<!\d)\*(?=\d)|(?<=\d)\.(?=\d))+|\++|-+)\)/gu, '$1$2')
    /* A point that starts a number stands for 0.5, as in x = .5 or
       [0 ; .5], and so does a comma, read as a point above, as in x = ,5,
       after a function name too, as in ln .5 or √.5, once the brackets after a caret are
       gone, so that Na^(+).5H2O reads as Na^+.5H2O. A comma after a sign
       parts two formulas instead, as in OH⁻, 2H⁺. */
    .replace(FORMULA_POINT, '$10.')
    .replace(/\^\(\*\)|\^\*/g, '*');
  /* A star between two digits is a times sign and stays, and so does one
     that ends a term rather than joining two, as in ℕ*, z* + 1 or ℕ* → ℝ,
     a star after a caret reading as one on the line, while a run of them
     is markup, as in **x**. It joins two terms only when one starts right
     after it, as in 2*x, 2*(x+1) or 2*|x|, the bar opening an absolute
     value, and so 2*-3 keeps it. */
  const starred = out.replace(/\*/g, (star, at) => ((/\d/.test(out[at - 1] || '') && /\d/.test(out[at + 1] || ''))
    || (out[at - 1] !== '*' && !/^[\p{L}\d([{|*]$/u.test(out[at + 1] || '') && !/^_\d/.test(out.slice(at + 1, at + 3))) ? star : JOINED))
    /* And so is a nuclide typed, ^14_6C as _6^14C. */
    .replace(/(?<![\p{L})\]])\^(\d+)_(-?\d+)(?=\p{L})/gu, '_$2^$1')
    .replace(/_(?=\d)/g, '');
  /* Calls inside calls go too, the innermost first, as in sqrt(ln(x)). */
  return innermost(starred, NESTED_CALL, '$1$2$3').replace(LONE_CALL, '$1').replace(FUNCTION_CALL, '$1$2$3').replace(SIDE, (found, below, above) => (above !== undefined && above.includes(JOINED) && CALLED_ANYWHERE.test(above) ? found : below ?? above)).replaceAll(JOINED, '').replaceAll(BASE, '_').replaceAll(HYDRATE_MARK, '.');
}

/* Writes the notation typed on a keyboard with the signs it stands for, as
   the editor does when a field is left: x^2 is x², H_2O is H₂O,
   SO_4^(2-) is SO₄²⁻ and -> is →. A caret or an underscore takes a group
   in brackets or braces, or else a number, a single letter that no letter
   or digit follows, and a closing charge. Unicode lacks some superscript
   and subscript letters, such as q: what has no such sign is left alone. */
const TYPED = { '<-->': '⇄', '<<=>': '⇋', '<=>': '⇌', '<->': '↔', '->': '→', '=>': '⇒', '<=': '≤', '>=': '≥', '!=': '≠' };
const TYPED_SIGN = /<-->|<<=>|<=>|<->|->|=>|<=|>=|!=/g;
/* A charge as written also ends a line, and before a tab or a closing
   quote, as between the cells of pasted lines, a state, lowered in
   braces or not, a comma, a semicolon, a closing bracket, a slash or the
   point of a hydrate, as in Cu^2+(s), Cu^2+_{(aq)}, Fe^3+, Fe^2+,
   [Cu^2+], Cu^2+/Cu, Cu^2+ | Cu or Cu^2+.nH2O, where mhchem and the
   grading read one. The slash, the bar of a cell, set apart by spaces, and
   the point need a capital after them, a count before it or not, since
   10^3+/-5, x^2+|X| and 2^3-.1 hold no charge. */
const WRITTEN_CHARGE = '(?:\\++|[\\-−]+' + NOT_ARROW + ')(?=[^\\S\\n]*(?:$|[\\n\\t"]|[+\\-−=<>→⇌⇄⇋⇔↔]|(?:_\\{?\\s*|\\{\\s*)?\\(\\s*(?:aq|s|l|g)\\s*\\)|[,;·)\\]]|/\\s*[\\p{Lu}([]|(?<=\\s)\\|{1,2}\\s+\\p{Lu}|\\.(?:\\d+(?:[.,/]\\d+)?|[½¼¾⅓⅔]|\\p{Ll})?\\p{Lu}))';
const SCRIPT = new RegExp('([\\^_])(?:\\(([^()]+)\\)|\\{([^{}]+)\\}|((?:[+\\-−]?(?:\\d+(?![.,]?\\d)|(?<=_[+\\-−]?)\\d+|\\p{L}(?![\\p{L}\\d])))(?:'
  + WRITTEN_CHARGE + ')?|' + WRITTEN_CHARGE + '))', 'gu');
const invert = (table) => Object.fromEntries(Object.entries(table).map(([sign, plain]) => [plain, sign]));
const SCRIPTS = { '^': invert(SUPERSCRIPTS), '_': invert(SUBSCRIPTS) };

/* The superscripts or subscripts of text, or nothing when Unicode lacks
   one of them. */
function raise(mark, text) {
  const signs = [...text.replace(/\s+/g, '')].map((char) => SCRIPTS[mark][char === '−' ? '-' : char]);
  return !signs.length || signs.includes(undefined) ? null : signs.join('');
}

/* A charge ends an exponent, not an index: NO_3- is NO₃-, as mhchem
   draws NO₃⁻, and not NO₃₋, and so does a run of signs, as Hg_2++ is Hg₂++. A state lowered in braces is the state, as
   \ce reads it: H2O_{(l)} is H2O(l). A mass number after a caret that
   follows no number, letter or bracket, with a space and an atomic number
   before an element after it, stays as typed: ^14 6C would be raised
   into the nuclide ¹⁴ 6C, which it does not read as. */
const NUCLIDE_AFTER = /\s+\d+\p{L}/uy;
function notation(text) {
  return text.replace(TYPED_SIGN, (found) => TYPED[found])
    .replace(SCRIPT, (found, mark, bracketed, braced, bare, at, whole) => {
      if (mark === '^' && /^\d+$/.test(bare ?? '')) {
        let before = at - 1;
        while (before >= 0 && /\s/.test(whole[before])) before--;
        NUCLIDE_AFTER.lastIndex = at + found.length;
        if (!/[\p{L}\d)\]}₀-₉⁰¹²³⁴-⁹]/u.test(whole[before] ?? '') && NUCLIDE_AFTER.test(whole)) return found;
      }
      if (mark === '_' && /^\s*\(\s*(?:aq|s|l|g)\s*\)\s*$/.test(braced ?? '')) return braced.replace(/\s+/g, '');
      if (mark === '_' && bare) {
        const [, index, sign] = bare.match(/^(.*?)([+\-−]*)$/u);
        if (sign && (!index || /^[+\-−]$/.test(index))) return found;
        if (sign) return (raise('_', index) || '_' + index) + sign;
      }
      return raise(mark, bracketed || braced || bare) || found;
    });
}

/* A word written as a chemical formula, as H2SO4, (NH4)2SO4, CuSO4.5H2O,
   Fe^3+ or Na+: elements or brackets with their numbers, a point between
   digits joining a hydrate, which may start with a decimal number as in
   CaSO4.0.5H2O or CaSO4.0,5H2O, or with a letter as in CuSO4.nH2O, a point
   also joining a part that holds an index, as in NH3.H2O, a star as well as
   a point, as in CuSO4*5H2O, or a half, as in CaSO4.1/2H2O, a charge or a
   state before the point too, as in CuSO4(s).5H2O or N3^-.nH2O, a triple
   bond between elements, as in HC#CH, a charge at the end, its digits in
   braces or not, or all of it, as in Fe^{3}+ or Fe^{3+}, and the electron,
   e-. A word that a lowered or raised sign follows is written already, and
   so is the bond − before a point, as in Cl−.5H₂O from Cl-.5H2O. A point
   right after an opening bracket joins nothing, as in (.5H2O). What stands
   before a final charge is looked at from its first sign, so that a long
   run of pluses is not read again from each of them. */
const CHEMICAL_PART = '\\d*(?:[A-Z][a-z]?|[()[\\]])(?:[A-Z][a-z]?|[()[\\]]|\\d|#(?=[A-Z]))*';
const CHEMICAL_CHARGE = '\\^(?:(?:\\d*|\\{\\d+\\})(?:\\++|[\\-−]+(?!>))|\\{\\d*(?:\\++|[\\-−]+)\\})';
const WORD_END = '(?=$|[\\s,;:.!?…)\\]*/»”"\'’])';
const CHEMICAL_WORD = new RegExp('(?<![\\p{L}\\d_^\\\\])(?:\\d*e[\\-−]' + WORD_END + '|' + CHEMICAL_PART
  + '(?:(?:' + CHEMICAL_CHARGE + '|[+-])?(?:' + STATE + ')?(?:(?<![([])[.*](?=\\d|[a-z][A-Z]|[([]*[A-Z][a-z]?(?:[A-Z][a-z]?|[()[\\]])*\\d)|·)(?:\\d+[.,/]|[a-z](?=[A-Z]))?' + CHEMICAL_PART + ')*'
  + '(?:' + CHEMICAL_CHARGE + '|(?:\\+(?<=[\\p{L})\\]]\\d*\\+)\\+*|-(?<=[\\p{L})\\]]\\d*-)|−(?!\\.\\d)(?<=[\\p{L})\\]]\\d*−))(?=$|[\\s,;:.!?…)\\]*/»”"\'’]|' + STATE + '))?(?:' + STATE + ')?)(?![\\p{L}\\d₀-₉⁰¹²³⁴-⁹⁺⁻])', 'gu');

/* Its indices and its charge written as mhchem draws them, digits after
   an element or a bracket going down: a word with neither stays as it is. */
function chemicalWords(text) {
  return text.replace(CHEMICAL_WORD, (word) => (/[\p{L})\]]\d|[+\-−#]/u.test(word)
    ? chemistry(word.replace(/·/g, '*').replace(/−/g, '-')) : word));
}

/* LaTeX is left as it was written. In a chemistry set, chemical formulas
   get their indices too, read before the keyboard notation, which takes
   a sign before a comma for no charge, as in Fe^3+, and after it, so that
   H_2SO4 is done in one go. */
/* In chemistry, the digits after an element typed with an underscore are
   its index all the same, as in NO_3-, so that its charge is raised. This
   holds in a word that reads as a formula, which follows no letter: pKa_1
   keeps its underscore, for the keyboard notation to lower its index. An
   element after the index is read along too, as in Na_2CO_3.10H2O. */
const ELEMENT_INDEX = /(?<=[A-Z][a-z]?|[)\]])_(?:\{(\d+)\}|\((\d+)\)|(\d+))(?=[A-Z([]|[+\-−]?(?![\p{L}\d]))/gu;
const INDEXED_WORD = /(?<![\p{L}\d_^\\])\d*(?:[A-Z][a-z]?|[()[\]])(?:[A-Z][a-z]?|[()[\]]|\d|_(?:\{\d+\}|\(\d+\)|\d+))*/gu;

function elementIndices(text) {
  return text.replace(INDEXED_WORD, (word, at) => {
    /* What follows the word decides for its last index, as in NO_3- and
       NO_3x, so it is read along: no index starts in it. */
    const tail = text.slice(at + word.length, at + word.length + 3);
    const read = (word + tail).replace(ELEMENT_INDEX, '$1$2$3');
    return read.slice(0, read.length - tail.length);
  });
}

/* A state lowered in braces is the state, as \ce reads it, so that a
   chemistry set writes NO3-_{(aq)} as it writes NO3-(aq). */
const BRACED_STATE = new RegExp('_\\s*\\{\\s*(' + STATE + ')\\s*\\}', 'g');

export function typeset(text, chemical = false) {
  return segments(text).map((part) => (part.tex === undefined
    ? (chemical ? chemicalWords(notation(chemicalWords(elementIndices(part.raw.replace(BRACED_STATE, '$1'))))) : notation(part.raw)) : part.raw)).join('');
}

/* LaTeX sits between dollars, as in "$\frac{1}{2}$", or between double
   dollars for a formula set apart. As in Pandoc, an opening dollar has no
   space after it, and a closing one no space before it nor a digit after
   it, so "5 $ et 10 $" stays text; \$ is a dollar sign. Each part keeps
   its source in raw. */
export function segments(text) {
  const source = String(text);
  const parts = [];
  const plainPart = (raw) => ({ text: raw.replace(/\\\$/g, '$'), raw });
  let start = 0;
  let at = 0;
  const missing = {};
  while (at < source.length) {
    if (source[at] === '\\' && source[at + 1] === '$') {
      at += 2;
      continue;
    }
    if (source[at] === '$') {
      const fence = source[at + 1] === '$' ? '$$' : '$';
      const end = closingDollar(source, at + fence.length, fence, missing);
      if (end > 0) {
        if (at > start) parts.push(plainPart(source.slice(start, at)));
        parts.push({
          tex: source.slice(at + fence.length, end), display: fence === '$$', raw: source.slice(at, end + fence.length),
        });
        at = start = end + fence.length;
        continue;
      }
    }
    at++;
  }
  if (start < source.length) parts.push(plainPart(source.slice(start)));
  return parts;
}

/* Where the fence that opened before from closes, or -1. A backslash
   takes the character after it along, from the first one on, so the
   dollar of "$\$x$" closes nothing. The formula holds a character at
   least. missing[fence] is where a search for it once failed: a search
   from further on reads the same signs, and fails too, so it is not made,
   or many unclosed dollars would each read the rest of the text again. */
function closingDollar(source, from, fence, missing) {
  if (from >= source.length || /\s/.test(source[from])) return -1;
  if (from >= (missing[fence] ?? Infinity)) return -1;
  for (let at = from; at < source.length; at++) {
    if (source[at] === '\\') at++;
    else if (at > from && source.startsWith(fence, at) && !/\s/.test(source[at - 1])
      && !/\d/.test(source[at + fence.length] || '')) return at;
  }
  missing[fence] = from;
  return -1;
}

export function hasMath(text) {
  return segments(text).some((part) => part.tex !== undefined);
}

/* LaTeX commands and the signs they stand for. A command missing here
   reads as its name, so \sin is sin and \lim is lim. */
const LATEX = {
  alpha: 'α', beta: 'β', gamma: 'γ', delta: 'δ', epsilon: 'ε', varepsilon: 'ε', zeta: 'ζ', eta: 'η',
  theta: 'θ', vartheta: 'θ', iota: 'ι', kappa: 'κ', lambda: 'λ', mu: 'μ', nu: 'ν', xi: 'ξ', omicron: 'ο',
  pi: 'π', varpi: 'π', rho: 'ρ', varrho: 'ρ', sigma: 'σ', varsigma: 'ς', tau: 'τ', upsilon: 'υ',
  phi: 'φ', varphi: 'φ', chi: 'χ', psi: 'ψ', omega: 'ω', Gamma: 'Γ', Delta: 'Δ', Theta: 'Θ',
  Lambda: 'Λ', Xi: 'Ξ', Pi: 'Π', Sigma: 'Σ', Upsilon: 'Υ', Phi: 'Φ', Psi: 'Ψ', Omega: 'Ω',
  times: '×', cdot: '·', ast: '*', div: '÷', pm: '±', mp: '∓', le: '≤', leq: '≤', leqslant: '≤', ge: '≥', geq: '≥', geqslant: '≥',
  ne: '≠', neq: '≠', approx: '≈', equiv: '≡', propto: '∝', sim: '~', infty: '∞', sum: '∑', prod: '∏',
  int: '∫', iint: '∬', oint: '∮', partial: '∂', nabla: '∇', in: '∈', notin: '∉', subset: '⊂',
  subseteq: '⊆', supset: '⊃', supseteq: '⊇', cup: '∪', cap: '∩', setminus: '∖', emptyset: '∅',
  varnothing: '∅', forall: '∀', exists: '∃', neg: '¬', lnot: '¬', land: '∧', wedge: '∧', lor: '∨',
  vee: '∨', Rightarrow: '⇒', implies: '⇒', Leftarrow: '⇐', Leftrightarrow: '⇔', iff: '⇔', to: '→',
  rightarrow: '→', gets: '←', leftarrow: '←', leftrightarrow: '↔', mapsto: '↦', rightleftharpoons: '⇌',
  longrightarrow: '→', longleftarrow: '←', longleftrightarrow: '↔', Longrightarrow: '⇒', Longleftarrow: '⇐',
  Longleftrightarrow: '⇔', longmapsto: '↦', leftrightarrows: '⇄', rightleftarrows: '⇄', leftrightharpoons: '⇋',
  uparrow: '↑', downarrow: '↓', circ: '∘', degree: '°', prime: '′', ldots: '…', dots: '…', cdots: '⋯',
  angle: '∠', perp: '⊥', parallel: '∥', mid: '|', vert: '|', lvert: '|', rvert: '|', Vert: '‖', lVert: '‖', rVert: '‖', '|': '‖', llbracket: '⟦', rrbracket: '⟧', langle: '⟨',
  rangle: '⟩', lbrace: '{', rbrace: '}', hbar: 'ℏ', ell: 'ℓ', oplus: '⊕', ominus: '⊖',
  textbackslash: '\\', textasciicircum: '^', textasciitilde: '~', AA: 'Å',
};
const LABELLED_ARROWS = { xrightarrow: '→', xleftarrow: '←', xleftrightarrow: '↔', xrightleftharpoons: '⇌',
  xLeftrightarrow: '⇔', xRightarrow: '⇒' };
const LETTER_SPACE = /\s+(?=[\p{L}\\])/uy;
const COMMAND_WORD = /\\([a-zA-Z]+)/y;
const GREEK_LETTER = /^\p{Script=Greek}$/u;
const SCRIPT_AFTER = /\s*[\^_]/y;
const INDEX_AFTER = /\s*_/y;
const COMMAND_NAME = /[a-zA-Z]+/y;
/* Space between two terms, as TeX sets it: a space, a tilde or a spacing
   command. */
const SPACING_AFTER = /(?:\s|~|\\[,;:! ]|\\q?quad(?![a-zA-Z]))+/y;
const FRACTION_AT = /\\[dtc]?frac(?![a-zA-Z])/y;
/* One factor of a product as LaTeX reads before its scripts are raised:
   a number, a letter and its argument, a function and its own, or a group
   in brackets or bars, after a root or not, each with its powers, indices,
   primes or factorial, so that 2x, ρV or x^(2)y hold two. */
const FACTOR_READ = new RegExp('(?:(?:' + FUNCTIONS + ')(?!\\p{L})(?:[\\^_]\\([^()]*\\))*(?:\\([^()]*\\))?|√?(?:\\d+(?:[.,]\\d+)?|\\p{L}(?:\\([^()]*\\))?|\\([^()]*\\)|\\[[^\\]]*\\]|\\|[^|]*\\||‖[^‖]*‖))(?:[\\^_](?:\\([^()]*\\)|[\\p{L}\\d])|[′\'!⁰¹²³⁴-⁹₀-₉])*', 'uy');
/* How many factors a side of a fraction holds, one when it cannot tell. */
function factors(part) {
  let count = 0;
  for (let at = 0; at < part.length; count++) {
    FACTOR_READ.lastIndex = at;
    if (!FACTOR_READ.test(part)) return 1;
    at = FACTOR_READ.lastIndex;
  }
  return count;
}
const LATEX_SPACE = new Set(['quad', 'qquad', ',', ';', ':', ' ', '\\']);
const LATEX_DROP = new Set(['big', 'Big', 'bigg', 'Bigg', 'bigl', 'bigr', 'Bigl', 'Bigr', 'displaystyle',
  'textstyle', 'limits', 'nolimits', '!', 'rm', 'bf', 'it', 'sf', 'tt', 'cal']);
const LATEX_CONTENT = new Set(['text', 'textrm', 'textit', 'textbf', 'textnormal', 'mathrm', 'mathit',
  'mathbf', 'mathsf', 'mathtt', 'mathcal', 'boldsymbol', 'operatorname', 'mbox', 'vec', 'overline',
  'underline', 'hat', 'bar', 'tilde', 'dot', 'ddot', 'widehat', 'overrightarrow']);
/* What is drawn as nothing reads as nothing. */
const LATEX_HIDDEN = new Set(['phantom', 'hphantom', 'vphantom']);
/* Commands whose argument is set in text mode, where spaces count. */
const TEXT_MODE = new Set(['text', 'textrm', 'textit', 'textbf', 'textnormal', 'mbox']);
const LATEX_FRACTIONS = new Set(['frac', 'dfrac', 'tfrac', 'cfrac']);
const LATEX_BINOMIALS = new Set(['binom', 'dbinom', 'tbinom']);
/* Commands that read as a term, which a fraction before them meets. */
const TERM_COMMANDS = new Set(['sqrt', 'left', 'mathrm', 'mathbf', 'mathit', 'mathsf', 'mathcal', 'mathbb', 'operatorname', 'text', ...LATEX_FRACTIONS, ...LATEX_BINOMIALS]);
const DOUBLE_STRUCK = { N: 'ℕ', Z: 'ℤ', Q: 'ℚ', R: 'ℝ', C: 'ℂ' };

/* Groups and arguments nested deeper than this read as the text they
   hold, so that no formula, however deep, can exhaust the stack or be
   read again at every level. */
const LATEX_DEPTH = 16;

/* LaTeX written on one line, the way the rest of a card is: \frac{a+b}{2}
   is (a+b)/2, \sqrt{x} is √x and x^{n-1} is xⁿ⁻¹. depth is how deep tex
   sits in the formula. */
/* LaTeX read on one line. The strict reading sets apart, in brackets, what
   a calculator would read otherwise: a denominator of several factors, as
   \frac{1}{2x} as 1/(2x), and a fraction beside a term, as \frac{1}{2}x as
   (1/2)x, so that such forms are right too where the plain reading, 1/2x
   for both, says nothing of how it groups. Text set in text mode, as in
   \text{oui / non}, keeps the spaces that math drops. */
function latex(tex, depth = 0, strict = false, textual = false) {
  if (depth > LATEX_DEPTH) return tex.replace(/[{}]/g, '');
  let at = 0;
  let level = depth;
  /* A side of a fraction goes in brackets when it holds more than one
     term, an operator or a space outside its own brackets, as in x+1, and
     not for x^2 or [A], nor for a function and its argument, as ln x. A
     denominator goes in them too when a root or a sum in brackets follows
     a term, as in 2√x, n(n+1), x(x²+1) or 2!(n-2)!, so that 1/(2√x) is not
     read as 1/2 √x, a function called on a sum being one term, as in
     ln(1+x). */
  const wrap = (part, below = false) => {
    if (below && (product(part) || (strict && factors(part) > 1))) return '(' + part + ')';
    let open = 0;
    for (const char of part.replace(FUNCTION_SPACE, '$1')) {
      if ('([{'.includes(char)) open++;
      else if (')]}'.includes(char)) open--;
      else if (open <= 0 && /[+\-−*/×·÷=<>±∓\s]/.test(char)) return '(' + part + ')';
    }
    return part;
  };
  /* Whether a root or a sum in brackets follows a term in part, powers
     and indices aside: after a letter, a digit, a bracket, a prime, a star,
     a factorial or a bar that closes an absolute value, and not right
     after the name of the function it is the argument of. One pass keeps
     the open brackets and the last characters read, which hold any
     function name. */
  const product = (part) => {
    const open = [];
    let script = 0;
    let bars = 0;
    let tail = '';
    const term = (called) => {
      const name = called ? tail.match(CALLED) : null;
      const before = name ? tail.slice(0, -name[0].length) : tail;
      return /[\p{L}\p{N})\]′'*!]$/u.test(before) || (/[|‖]$/.test(before) && bars % 2 === 0);
    };
    for (const char of part) {
      if (script) {
        script += char === '(' ? 1 : char === ')' ? -1 : 0;
      } else if (char === '(' && /[\^_]$/.test(tail)) {
        script = 1;
        tail = tail.slice(0, -1);
      } else {
        if (char === '√' && term(false)) return true;
        if (char === '(') open.push({ after: term(true), sum: false });
        else if (char === ')') {
          const group = open.pop();
          if (group?.after && group.sum) return true;
        } else if (/[+\-−]/.test(char) && open.length) open[open.length - 1].sum = true;
        else if (/[|‖]/.test(char)) bars++;
        tail = (tail + char).slice(-8);
      }
    }
    return false;
  };
  /* The content of a root goes in brackets unless it is letters, digits
     and points alone, as √2 or √x, so that √(x²) is no (√x)², and the
     base of a power of a root unless it is a letter or a number, as
     (x²)^(1/3) or (2x)^(1/3). */
  const radical = (part) => (/^[\p{L}\p{N}.]*$/u.test(part) ? part : '(' + part + ')');
  const root = (part) => (/^(?:\p{L}|\d+(?:\.\d+)?)$/u.test(part) ? part : '(' + part + ')');
  /* Whether a term follows from, spaces and spacing commands aside, as x,
     (x+1) or \pi after a fraction, or \,mv^2, which the strict reading
     then puts in brackets. */
  const termAfter = (from) => {
    SPACING_AFTER.lastIndex = from;
    const next = SPACING_AFTER.test(tex) ? SPACING_AFTER.lastIndex : from;
    if (/^[\p{L}\p{N}([{|√]/u.test(tex.slice(next, next + 2))) return true;
    if (tex[next] !== '\\') return false;
    COMMAND_NAME.lastIndex = next + 1;
    const name = COMMAND_NAME.exec(tex)?.[0] ?? '';
    return TERM_COMMANDS.has(name) || FUNCTION_WORD.test(name) || (Object.hasOwn(LATEX, name) && /^[\p{L}∂∇]$/u.test(LATEX[name]));
  };
  /* The source of the next argument: a group in braces or one character. */
  function raw() {
    while (/\s/.test(tex[at] || '')) at++;
    if (tex[at] !== '{') return tex[at++] || '';
    const begin = at + 1;
    for (let depth = 0; at < tex.length; at++) {
      if (tex[at] === '\\') at++;
      else if (tex[at] === '{') depth++;
      else if (tex[at] === '}' && --depth === 0) break;
    }
    return tex.slice(begin, at++);
  }
  function argument(textMode = textual) {
    while (/\s/.test(tex[at] || '')) at++;
    if (level >= LATEX_DEPTH) return raw().replace(/[{}]/g, '');
    level++;
    const part = tex[at] === '\\' ? command() : latex(raw(), level, strict, textMode);
    level--;
    return part;
  }
  function command() {
    at++;
    const name = (tex.slice(at).match(/^[a-zA-Z]+/) || [tex[at] || ''])[0];
    at += name.length;
    if (Object.hasOwn(LATEX, name)) {
      /* A letter takes the letter after it as TeX does, the space between
         them aside: \Delta x is Δx, so \frac{\Delta x}{\Delta t} is Δx/Δt,
         and so do ∂ and ∇, which TeX sets as letters, \partial f as ∂f.
         Two Greek letters keep it, so that \alpha \pi, α π, reads as a
         product and not as a Greek word. */
      if (/^[\p{L}∂∇]$/u.test(LATEX[name])) {
        LETTER_SPACE.lastIndex = at;
        if (LETTER_SPACE.test(tex)) {
          COMMAND_WORD.lastIndex = LETTER_SPACE.lastIndex;
          const next = COMMAND_WORD.exec(tex);
          if (!(GREEK_LETTER.test(LATEX[name]) && next && GREEK_LETTER.test(LATEX[next[1]] || ''))) at = LETTER_SPACE.lastIndex;
        }
      }
      return LATEX[name];
    }
    if (LATEX_SPACE.has(name)) return ' ';
    if (LATEX_DROP.has(name)) {
      /* As in TeX, the spaces after a command word go with it, as in
         {\rm d}x, read dx. */
      if (/^[a-zA-Z]/.test(name)) while (/\s/.test(tex[at] || '')) at++;
      return '';
    }
    if (LATEX_HIDDEN.has(name)) {
      raw();
      return '';
    }
    if (name === 'left' || name === 'right') {
      if (tex[at] === '.') at++;
      return '';
    }
    if (name === 'begin' || name === 'end') {
      raw();
      return ' ';
    }
    if (LATEX_CONTENT.has(name)) return argument(textual || TEXT_MODE.has(name));
    if (LATEX_FRACTIONS.has(name)) {
      const top = argument();
      const fraction = wrap(top) + '/' + wrap(argument(), true);
      /* A power or an index after a fraction takes it whole, as
         \frac{a}{b}^2 reads (a/b)², not a/b². */
      SCRIPT_AFTER.lastIndex = at;
      return SCRIPT_AFTER.test(tex) || (strict && termAfter(at)) ? '(' + fraction + ')' : fraction;
    }
    /* A binomial coefficient reads as typed on one line, \binom{n}{k} as
       C(n, k), the space keeping \binom{5}{2} from the decimal C(5,2). */
    if (LATEX_BINOMIALS.has(name)) {
      const top = argument();
      return 'C(' + top + ', ' + argument() + ')';
    }
    if (name === 'sqrt') {
      let index = '';
      if (tex[at] === '[') {
        const end = tex.indexOf(']', at);
        index = latex(tex.slice(at + 1, end < 0 ? tex.length : end), level + 1, strict, textual);
        at = end < 0 ? tex.length : end + 1;
      }
      const radicand = argument();
      if (!index) return '√' + radical(radicand);
      /* A root read as a power takes a power after it whole, as
         \sqrt[3]{x}^2 reads (x^(1/3))². */
      const power = root(radicand) + '^(1/' + index + ')';
      SCRIPT_AFTER.lastIndex = at;
      return SCRIPT_AFTER.test(tex) ? '(' + power + ')' : power;
    }
    if (name === 'mathbb') return [...argument()].map((char) => DOUBLE_STRUCK[char] || char).join('');
    /* An arrow carrying a condition reads as in \ce, the condition over
       it in brackets: \xrightarrow{\Delta} is →[Δ]. */
    if (Object.hasOwn(LABELLED_ARROWS, name)) {
      let below = '';
      if (tex[at] === '[') {
        const end = tex.indexOf(']', at);
        below = latex(tex.slice(at + 1, end < 0 ? tex.length : end), level + 1, strict, textual).trim();
        at = end < 0 ? tex.length : end + 1;
      }
      const above = argument().trim();
      return LABELLED_ARROWS[name] + [above, below].filter(Boolean).map((label) => '[' + label + ']').join('');
    }
    if (name === 'ce') return chemistry(raw());
    if (name === 'pu') return physicalUnit(raw());
    if (name === 'chemfig') {
      const begin = at - name.length - 1;
      while (/\s/.test(tex[at] || '')) at++;
      if (tex[at] === '[') {
        const end = tex.indexOf(']', at);
        at = end < 0 ? tex.length : end + 1;
      }
      const code = raw();
      const source = tex.slice(begin, at);
      const formula = molecularFormula(source);
      if (formula) return formula;
      /* With no element in it, a molecule reads as its labels, and as
         nothing when none of them shows. */
      return formula === '' ? latex(atomLabels(source), level + 1, strict).trim() : code;
    }
    return name;
  }
  let out = '';
  /* Whether what is read so far ends on a digit, spaces aside, so that a
     fraction after it goes in brackets, as 2\frac{1}{x} reads 2(1/x), not
     21/x, and \frac{1}{2}\frac{1}{3} reads 1/2(1/3), unless a fraction of
     whole numbers below one follows a whole number, as in a mixed number,
     which reads as its figures, as 2\frac{1}{3} reads 21/3 and
     3\,\frac{1}{2} 3 1/2, as 2⅓ and 3 ½ do, whether it ends on a
     slash, after which a fraction goes in brackets too, as x/\frac{1}{2}
     reads x/(1/2), and whether it ends on a term, after which the strict
     reading brackets a fraction too, as x\frac{1}{2} as x(1/2). */
  let digit = false;
  let term = false;
  let slash = false;
  /* A fraction that what is read so far would run into goes in brackets,
     in braces or after \mathrm too, as 2{\frac{1}{3}} reads 2(1/3). */
  /* The brackets of a \frac read are the reader's own, which a power after
     it or the strict reading adds, while those of a group are its writer's. */
  const apart = (read, begin, command) => {
    const fraction = (command ? /^\(?(\d{1,2})\/(\d+)\)?$/ : /^(\d{1,2})\/(\d+)$/).exec(read);
    const whole = fraction && isMixed(fraction[1], fraction[2]) ? wholeBefore(begin) : '';
    if (whole) return (whole === 'spaced' ? ' ' : '') + fraction[1] + '/' + fraction[2];
    return !read.startsWith('(') && ((digit && /^\d/.test(read)) || slash || (strict && term)) ? '(' + read + ')' : read;
  };
  /* How the source ends on a whole number before end: not at all, glued
     to it, or set apart by spaces or thin spaces. The source is read, not
     what is read from it, so that each fraction looks at what stands right
     before it only. */
  const wholeBefore = (end) => {
    let at = end;
    for (;;) {
      if (at > 0 && /\s/.test(tex[at - 1])) at--;
      else if (at > 1 && tex[at - 2] === '\\' && /[,:;> ]/.test(tex[at - 1])) at -= 2;
      else break;
    }
    const spaced = at < end;
    const digits = at;
    while (at > 0 && /\d/.test(tex[at - 1])) at--;
    const thin = at > 1 && tex[at - 2] === '\\' && /[,:;> ]/.test(tex[at - 1]);
    let before = at;
    while (before > 0 && /\s/.test(tex[before - 1])) before--;
    if (at === digits || tex[before - 1] === '/' || (!thin && /[\p{L}\d.,/^_}]/u.test(tex[at - 1] || ''))) return '';
    return spaced ? 'spaced' : 'glued';
  };
  const ends = (read) => {
    if (!/\S/.test(read)) return;
    digit = /\d\s*$/.test(read);
    term = /[\p{L}\p{N})\]|!′'*]\s*$/u.test(read);
    slash = /\/\s*$/.test(read);
  };
  /* The end of a run of spaces already looked past, so that a long one is
     looked at once. */
  let spaced = -1;
  while (at < tex.length) {
    const char = tex[at];
    /* A space between a number and a fraction goes, as TeX sets none, so
       that 3\,\frac{1}{x} reads 3(1/x), as 3\frac{1}{x} does, and so does
       one between a term and a fraction in the strict reading, or one
       around a slash, so that $1 / 2$ reads 1/2, a division and not two
       answers. */
    if (at >= spaced) {
      SPACING_AFTER.lastIndex = at;
      if (SPACING_AFTER.test(tex)) {
        spaced = SPACING_AFTER.lastIndex;
        FRACTION_AT.lastIndex = spaced;
        if (((digit || (strict && term)) && FRACTION_AT.test(tex)) || (!textual && (slash || tex[spaced] === '/'))) {
          at = spaced;
          continue;
        }
      }
    }
    if (char === '\\') {
      COMMAND_NAME.lastIndex = at + 1;
      const name = COMMAND_NAME.exec(tex)?.[0];
      const begin = at;
      /* A function is set apart from what it follows, as TeX sets its
         name, so that x\ln x reads x ln x. */
      let read = command();
      if (LATEX_FRACTIONS.has(name) || (LATEX_CONTENT.has(name) && read.includes('/'))) read = apart(read, begin, LATEX_FRACTIONS.has(name));
      out += (FUNCTION_WORD.test(read) && /[\p{L}\p{N})\]]$/u.test(out.slice(-2)) ? ' ' : '') + read;
      ends(read);
    } else if (char === '{') {
      const begin = at;
      let group = latex(raw(), level + 1, strict, textual);
      /* A power or an index after a group that holds a power or a
         fraction takes it whole, as {x^2}^3 reads (x²)³ and
         {\frac{a}{b}}^2 (a/b)², while {x_1}^2 stays x₁². */
      SCRIPT_AFTER.lastIndex = at;
      if (/[\^/]/.test(group) && SCRIPT_AFTER.test(tex)) group = '(' + group + ')';
      else if (group.includes('/')) group = apart(group, begin);
      out += group;
      ends(group);
    } else if (char === '^' || char === '_') {
      digit = false;
      term = true;
      const base = at > 0 && /[\p{L}\p{N})\]}|!′']/u.test(tex[at - 1]) && tex.slice(at - 2, at) !== '{}';
      at++;
      const part = argument();
      /* Unicode raises no circle: a degree and a circled charge stand
         as they are, ^\circ as ° and N^\oplus as N⊕, and so do primes,
         which sit raised already, f^{\prime} as f′, and a star, which it
         cannot raise, \mathbb{N}^* as ℕ*. */
      if (char === '^' && part === '∘') out += '°';
      else if (char === '^' && (part === '⊕' || part === '⊖' || part === '*' || /^′+$/.test(part))) out += part;
      else {
        /* An index after a power reads before it, as KaTeX draws x^2_1
           as x_1^2: x₁². A nuclide keeps its order, as in {}^{14}_{6}C,
           and so does a charge before its state, as in Cu^{2+}_{(aq)}. */
        INDEX_AFTER.lastIndex = at;
        if (char === '^' && base && !/[+\-−]\s*$/.test(part) && INDEX_AFTER.test(tex)) {
          at = INDEX_AFTER.lastIndex;
          out += '_(' + argument() + ')';
        }
        out += char + '(' + part + ')';
      }
    } else {
      out += char === '~' || char === '&' ? ' ' : char === '}' ? '' : char;
      ends(char === '~' || char === '&' || char === '}' ? '' : char);
      at++;
    }
  }
  return out;
}

/* A quantity as mhchem writes it in \pu{}: 1.2e3 kJ is 1.2·10³ kJ,
   1.2E3 kJ and 1.2x10^3 kJ are 1.2×10³ kJ, an exponent keeps its sign,
   as in 1.0·10⁺³, +- or +/- that opens it or follows a number or an
   exponent is ±, the signed number after a unit is its power, K-1 as
   K⁻¹ or m2 as m², and a point or a star between units their product,
   m.s-2 as m·s⁻². Its commands read as in LaTeX, which drops the spaces
   after a command word, so \mu mol is μmol and 25 ^\circ C is 25 °C,
   and a tilde is a space. */
/* Stands after a command read as a letter, so that the number after it
   is no power, as mhchem draws \pu{1 \Omega-1}: Ω−1. What stands right
   before the command makes a unit of it, as mhchem draws them: a letter,
   as the prefix of \pu{1 k\Omega-1}, drawn kΩ⁻¹, a group, as in
   {k}\Omega-1, the raised power of a unit, as in mol^2\Omega-1, or a
   spacing, as in 1\,\Omega-1 or 1~\Omega-1, but not a number on the
   line, as in mol2\Omega-1, nor a power after no unit, as in 2^2\Omega-1. A command word glued before it passes on what stands
   before itself, so \pu{1 \mu\Omega-1} keeps Ω−1 while mol\mu\Omega-1
   gives μΩ⁻¹, and a command that takes a group makes a unit, as in
   \mathrm{m}2, drawn m². */
const COMMAND_END = '\uE003';
/* Stands for the bar of a fraction of units, written // in \pu. */
const FRACTION = '\uE006';
const BELOW_FRACTION = new RegExp(FRACTION + '(.*)$', 's');

function unitBefore(whole, at) {
  /* A short look back is enough: what is longer, as a raised group of
     many digits, is read as a group. */
  const before = whole.slice(Math.max(0, at - 24), at);
  const raised = before.match(/(.?)\^\s*(?:\{[^{}]*\}|[+-]?\d+)$/su);
  if (raised) return /\p{L}/u.test(raised[1]);
  return /[\p{L}}]/u.test(before[before.length - 1] ?? '');
}

/* mhchem reads e3 as 10³ where it opens the quantity, as in \pu{e3 g},
   and, the units being a fraction, whose sides it reads again as
   quantities, where it opens a side: after the number and a space, as in
   1.2 e3 g/L, drawn 1.2 10³ g / L, or after the slash, as in 1 g/e3 L.
   Elsewhere it is a letter and its power, as 1.2 e3 g is drawn 1.2 e³ g. */
const TEN = '[eE](\\{[+-]?\\d+\\}|[+-]?\\d+)';
const OPENING_TEN = new RegExp('^()' + TEN);
/* The number before the units, with its sign, its uncertainty in
   brackets or after ±, as in 1.2(3) or 1.2+-0.1. */
const PU_NUMBER = '(?:\\d+(?:[.,]\\d+)?|[.,]\\d+)';
const PU_SIGN = '(?:\\+\\/?-|[+-]|\\\\pm\\s?)';
const NUMERATOR_TEN = new RegExp('^(' + PU_SIGN + '?' + PU_NUMBER + '(?:\\(' + PU_NUMBER + '\\)|\\s*' + PU_SIGN + '\\s*' + PU_NUMBER + ')?\\s+)' + TEN);
const DENOMINATOR_TEN = new RegExp('(\\/\\s*)' + TEN);

function physicalUnit(source) {
  const power = (digits) => raise('^', digits) || '^(' + digits + ')';
  const ten = (found, lead, exponent) => lead + '10' + power(exponent.replace(/[{}]/g, ''));
  let text = source.trim().replaceAll(COMMAND_END, '').replace(OPENING_TEN, ten);
  if (text.replace(/\+\/-/g, '').includes('/')) text = text.replace(NUMERATOR_TEN, ten).replace(DENOMINATOR_TEN, ten);
  let after = -1;
  let carried = false;
  return text
    /* A double slash sets a fraction, which reads on one line as a slash,
       its denominator in brackets when it holds several units, as
       \pu{4.18 J//g.K} reads 4.18 J/(g·K), once its units are read. */
    .replace('//', FRACTION)
    .replace(/\/\//g, '/')
    .replace(/\^\s*(?:\\circ(?![a-zA-Z])\s*|\{\s*\\circ\s*\})/g, '°')
    .replace(/\\(?:[a-zA-Z]+(?:(?:\{[^{}]*\})+|\s*)|.)|~/g, (command, at, whole) => {
      const read = latex(command.trim());
      const grouped = command.endsWith('}');
      const unit = at === after ? carried : unitBefore(whole, at);
      after = at + command.length;
      carried = unit || grouped || command === '~' || /^\\[,;:!]$/.test(command);
      return read + (!unit && !grouped && /[\p{L}%]$/u.test(read) && /^-?\d/.test(whole.slice(after, after + 2)) ? COMMAND_END : '');
    })
    /* A group in braces reads as what it holds, as in \pu{{n} mol}, and
       an empty one parts what is around it, as in 1.5{}e3, drawn 1.5 e³. */
    .replace(/\{\}|\{(?<![\^_]\s*\{)([^{}]*)\}/g, (found, inner) => inner ?? ' ')
    .replace(/(?:^|(?<=[\d})]))\s*\+\/?-\s*(?=[\d.])/g, '±')
    .replace(/(\d|(?<=\d\(\d+)\))(?:([eE])|\s*([*xX×·])\s*10\^)\{?([+-]?\d+)\}?/g,
      (found, digit, marker, times, exponent) => digit + (marker === 'E' || /[xX×]/.test(times ?? '') ? '×' : '·') + '10' + power(exponent))
    .replace(/\^\{?(-?\d+)\}?/g, (found, digits) => power(digits))
    .replace(/(?<=[\p{L}%])(-?\d+)(?!\d|[.,]\d)/gu, power)
    /* A point between units is a product, after a power left on the line
       too, as in \Omega-1.m-1 or \Omega2.m, drawn Ω-1·m⁻¹ and Ω2·m, a
       percent being a unit, as in \%.K-1, drawn %·K⁻¹, and spaces around
       it aside, as in m . s-1, drawn m·s⁻¹. A power is looked for over a
       few digits only, so that a long number is not read again at each
       of its digits. */
    .replace(/(?:(?<=[\p{L}⁰¹²³⁴-⁹⁻%])|(?<=[-−]\d{1,9})|(?<=\uE003\d{1,9}))\s*[.*]\s*(?=[\p{L}°%])/gu, '·')
    .replaceAll(COMMAND_END, '')
    .replace(/\s+/g, ' ')
    .replace(BELOW_FRACTION, (found, below) => '/' + (/[·\s]/.test(below.trim()) && !/^\((?:[^()]|\([^()]*\))*\)$/.test(below.trim()) ? '(' + below.trim() + ')' : below));
}

/* Chemistry as mhchem writes it in \ce{}: the digits after an element or a
   bracket are its index, a final sign or a caret starts the charge, as in
   SO4^2- or NO3-, a point joins a hydrate, and ^ or v alone is a gas given
   off or a precipitate, before a comma too. A slash, a comma, a
   semicolon or a bar ends a formula, as in Cu^2+/Cu or Zn|Zn^2+, and # is
   a triple bond. */
const CHEMISTRY_SIGNS = { '->': '→', '<-': '←', '<->': '↔', '<-->': '⇄', '<=>': '⇌', '<=>>': '⇌', '<<=>': '⇋', '^': '↑', v: '↓',
  '(^)': '↑', '(v)': '↓' };
/* The bonds of \bond{…}, as mhchem draws them. */
const BONDS = { '-': '-', 1: '-', '=': '=', 2: '=', '#': '≡', 3: '≡', '...': '⋅⋅⋅', '->': '→', '<-': '←' };

/* The parts of a hydrate, joined by a point or a star. A part may start
   with a decimal number, as in 0.5 O2, .5 O2, CaSO4.0.5H2O or (0.5 O2), a
   formula that opens on a sign too, as in +.5O2, and hold one where its
   digits follow no letter, bracket or underscore, which would make them an
   index, as in x=0.5 but not CuSO_4.5H2O, nor a caret, or a charge after an
   element, as in Fe+3.5H2O, Fe++3.5H2O, Fe^-3.5H2O or Fe^{+}3.5H2O. */
const HYDRATE_PART = /[([]*(?:\d+\.\d+|(?<!\.\.)(?:^[+\-−])?\.\d+)?(?:[^.*]|\.(?<=(?:[^\p{L}\d)\].*_^}+\-]|(?<![\p{L})\]]\^)-|(?<![\p{L})\]](?:\^(?:\{[^{}]*\})?)?\+*)\+|(?<![\p{L})\]]\^\{[^{}]*)\})\d+\.)(?=\d))*/yu;

/* A minus that no caret raises, as in X-*5H2O, is a bond before the
   point of a hydrate, and before a point and a number, as in X^2-.5H2O
   or X-.5H2O, a minus after a letter or an index, as in X_2-, ends the
   formula: the point stays a point, as mhchem draws them. The last of
   several minuses after a caret is a bond there too, as in X^--*5H2O,
   drawn X⁻−·5H₂O. */
const BOND_MINUS = /(?<=[\p{L})\]](?:_?\d*|_\{[^{}]*\})|\^\d*-+)(?<!\^\p{L})-$/u;

function compound(piece) {
  return piece.split(/(?<=[\p{L})\]](?:_?\d*|_\{[^{}]*\})(?:\^\d+|\^\{\d+\}|\^\d*-+)?-)\.(?=\d)/u).map((section, i, sections) => {
    const parts = hydrate(section);
    return parts.map((part, j) => ((j < parts.length - 1 || i < sections.length - 1) && BOND_MINUS.test(part)
      ? molecule(part.slice(0, -1)) + '−' : molecule(part))).join('·');
  }).join('.');
}

function hydrate(piece) {
  const parts = [];
  for (let at = 0; ;) {
    HYDRATE_PART.lastIndex = at;
    const [found] = HYDRATE_PART.exec(piece);
    parts.push(found);
    at += found.length + 1;
    if (at > piece.length) return parts;
  }
}

/* Stand for a condition and for a group in braces held aside while
   their formula is read. */
const HELD = '\uE000';
const LITERAL = '\uE002';

function chemistry(source) {
  /* A condition over or under an arrow that holds LaTeX, as ->[\Delta]
     or ->[\text{cat. Pt}], stays as LaTeX reads it, its spaces and its
     points included: it is held aside while the formula is cut. */
  const held = [];
  const literal = [];
  let next = 0;
  let nextLiteral = 0;
  return source.replaceAll(HELD, '').replaceAll(LITERAL, '')
    .replace(CONDITIONS, (found, arrow, conditions) => (arrow === '<-' ? CHEMISTRY_SIGNS[arrow] : arrow.replace('<=>>', '<=>'))
      + conditions.replace(/\[([^[\]]*)\]/g, (kept, inner) => {
        if (!inner.includes('\\')) return kept;
        held.push(latex(inner).trim());
        return '[' + HELD + ']';
      }))
    /* A bond stands for its sign, as in A\bond{=}B, and another command
       elsewhere for its own, as \alpha in ^4_2\alpha. */
    .replace(/\\bond\{([^{}]*)\}/g, (found, kind) => (Object.hasOwn(BONDS, kind) ? BONDS[kind] : '-'))
    .replace(/\\[a-zA-Z]+(?:\{[^{}]*\})*/g, (command) => latex(command))
    /* A sign or a space written as a command is read as LaTeX reads it,
       as in 30\% or A\,B, and so is a tilde, a space, as in H2O~(l). */
    .replace(/\\[%&,;:! ]|(?<!\\)~/g, (command) => latex(command))
    /* An empty group is nothing, as in {}^{14}C, and another group outside
       an exponent or an index is written as it stands, as mhchem does, and
       so is a brace, an underscore or a hash after a backslash. */
    .replace(/\{\}/g, '')
    /* A radical dot in braces is the dot, as in O2^{.-} for O2^.-, and
       spaces just inside the braces of an index or an exponent count for
       nothing, as mhchem reads NO_{ 3 }- as NO_{3}-. */
    .replace(/\^\{\s*\.\s*(?:([+-])\s*)?\}/g, (found, sign) => '^.' + (sign ?? ''))
    .replace(/(?<!\\)([\^_])\{\s*([^{}\s]+)\s*\}/g, '$1{$2}')
    .replace(/\\([{}_#])|(?<!(?<!\\)[\^_])\{([^{}]*)\}/g, (found, sign, inner) => {
      literal.push(sign ?? inner);
      return LITERAL;
    })
    .trim().split(/\s+/)
    /* An arrow glued to its formulas parts them as a space does, as in
       A<-B or Na+->Na, which mhchem draws A←B and Na⁺→Na, a minus that
       no caret raises before it being a bond, as in Cl-->Cl. */
    .map((part) => (Object.hasOwn(CHEMISTRY_SIGNS, part) ? CHEMISTRY_SIGNS[part]
      : part.split(/([/,;|]|<-->|<->|<=>>|<<=>|<=>|->|<-)/).map((piece, i, pieces) => {
        if (i % 2) return CHEMISTRY_SIGNS[piece] ?? piece;
        if (piece === '^' || piece === 'v') return CHEMISTRY_SIGNS[piece];
        return Object.hasOwn(CHEMISTRY_SIGNS, pieces[i + 1] ?? '') && BOND_MINUS.test(piece) ? compound(piece.slice(0, -1)) + '−' : compound(piece);
      }).join('')))
    .join(' ')
    /* A group may hold a condition, which goes back once the group has. */
    .replaceAll(LITERAL, () => literal[nextLiteral++])
    .replaceAll(HELD, () => held[next++]);
}

const STATE_END = new RegExp(STATE + '$');
/* A state may be lowered, as in Cu^{2+}_{(aq)}. */
const LOWERED_STATE = new RegExp('_(?:\\{(' + STATE + ')\\}|(' + STATE + '))$');

function molecule(part) {
  /* A gas given off may close a formula in brackets, as in CO2(^), which
     mhchem draws CO₂(↑). */
  const gas = part.endsWith('(^)') ? '(↑)' : '';
  const [, count, written] = (gas ? part.slice(0, -3) : part).match(/^(\d*(?:[./]\d+)?)(.*)$/);
  /* A nuclide opens on its mass number and its atomic number, in either
     order, as in ^14_6C or _6^14C, which braces keep from the charge. */
  const whole = written.replace(/^(?:\^(\d+)(?:_(-?\d+))?|_(-?\d+)\^(\d+))(?=\p{L})/u,
    (found, mass, number, before, after) => '^{' + (mass ?? after) + '}' + (number ?? before ? '_{' + (number ?? before) + '}' : ''))
    .replace(LOWERED_STATE, '$1$2')
    /* An index in braces after an element is its digits, as mhchem reads
       it, so that the sign after NO_{3}- is a charge, and so is one after an
       underscore, so that CO_3^-2 reads as CO3^-2 does, and a decimal one is
       lowered with its point, as mhchem draws Na_{0.5}CoO2 as Na₀.₅CoO₂. */
    .replace(/(?<=[\p{L})\]])_\{(\d+)\}/gu, '$1')
    .replace(/(?<=[\p{L})\]])_(\d+)/gu, '$1')
    .replace(/(?<=[\p{L})\]])_\{(\d+)\.(\d+)\}/gu, (found, whole, part) => raise('_', whole) + '.' + raise('_', part));
  /* A state comes after the charge, as in Cu^2+(aq), and so does another
     word in brackets after a sign, as in Cu^2+(cr). */
  const state = (whole.match(STATE_END) || whole.match(/(?<=[+-])\(\p{Ll}{1,4}\)$/u) || [''])[0];
  /* A sign written before digits after an element or a bracket is the
     charge and the digits its index, as mhchem draws Fe+3 and Fe^+3 as
     Fe₃⁺, while after an index they stay on the line, as CO3^-2 is drawn
     CO₃⁻2. A minus without its caret stays a bond, as in Fe-3, and so
     does a second one after a caret, as mhchem draws Fe^--3 as Fe⁻−3. A
     group in braces is left whole, as the index of C_nH_{2n+2}. */
  const rest = whole.slice(0, whole.length - state.length)
    /* An index of letters, in braces or lowered already counts as one too,
       as in S_n^-2, X_{n}+3 or Na₀.₅+3, drawn Sₙ⁻2, Xₙ⁺3 and Na₀.₅⁺3. */
    .replace(/(_\{[^{}]*\}|_\p{L}|(?<![₀-₉])[₀-₉]+)(?:\^(?:\{(\++|-+)\}|(\++|-))|(\++))(\d+)/gu,
      (found, index, braced, caret, plus, digits) => index + raise('^', braced ?? caret ?? plus) + digits)
    .replace(/\{[^{}]*\}|([\p{L})\]])(\d*)(?:\^(?:\{(\++|-+)\}|(\++|-))|(\++))(\d+)/gu, (found, base, index, braced, caret, plus, digits) => {
      if (base === undefined) return found;
      const sign = braced ?? caret ?? plus;
      return base + (index ? index + raise('^', sign) + digits : digits + '^' + sign);
    });
  /* A bracket may close after a charge, as in [Fe^3+] or (H+)2, another
     formula may follow a raised one, as in Na^+Cl^- or Ca^2+(OH)2, and a
     plus between two ions is a charge too, as in Na+Cl-, after an index
     in braces or a decimal one as well, as in C_{n}+O2, and so is a sign
     before a state inside a formula, as in [Na+(aq)]. mhchem reads a
     bare minus before a round bracket as a bond, as in (OH-). A sign
     after a number alone is no charge, as in Fe(2+). */
  let body = rest.replace(/\^\{?(\d*(?:\++|-+))\}?(?=[)\]([\p{Lu}])|(?<=[\p{L})\]](?:\d*|_\{[^{}]*\}|[₀-₉][₀-₉.]*))(?:\++(?=[)\]\p{L}]|\((?:aq|s|l|g)\))|-(?=\]|\((?:aq|s|l|g)\)))/gu,
    (found, charge) => raise('^', charge ?? found));
  let charge = '';
  /* The charge follows the last caret: looking for it after every caret
     would read the rest of the formula again each time. */
  const caret = body.lastIndexOf('^');
  /* A plus may follow the braces, as in Mg^{2}+, which mhchem raises. It
     leaves a minus there on the line, as in SO4^{2}-. Without braces the
     caret takes a number or a letter and a sign, so x^n-1 ends on -1. */
  const explicit = caret < 0 ? null : body.slice(caret).match(/^\^(?:\{([^{}]*)\}(\+*)|((?:\d+|\p{L})?(?:\++|-+)?))$/u);
  /* A sign that ends the formula is its charge, after an index in braces
     too, as in C_nH_{2n+1}-, or a decimal one, as in Na_{0.5}+. */
  const bare = body.match(/(?:(?<=[\p{L})\]\d₀-₉])|(?<=[\p{L})\]]_\{[^{}]*\}))(?:\++|-)$/u);
  if (explicit) {
    charge = explicit[3] ?? explicit[1] + explicit[2];
    body = body.slice(0, caret);
  } else if (bare) {
    charge = bare[0];
    body = body.slice(0, -charge.length);
  }
  /* A raised group inside the formula is raised where Unicode can, as the
     charge is, and set in brackets after its caret where it cannot, as
     the oxidation state in Fe^{III}Cl3. */
  body = body.replace(/\^\{([^{}]*)\}/g, (found, inner) => raise('^', inner) || '^(' + inner + ')');
  /* A letter after an underscore is an index too, as n in C_nH_{2n+2}. */
  body = body.replace(/(?<=[\p{L})\]])\d+/gu, (digits) => raise('_', digits))
    .replace(/_(\p{L})/gu, (found, letter) => raise('_', letter) || found).replace(/#/g, '≡');
  return count + body + (charge ? raise('^', charge) || '^(' + charge + ')' : '') + state + gas;
}

/* A formula already written with its signs, as mhchem writes it in \ce{}:
   H₂SO₄ is H2SO4, SO₄²⁻ is SO4^{2-} and → is ->. The point of a hydrate
   is a star, which mhchem never takes for a decimal point. */
const CE_SIGNS = { '→': ' -> ', '←': ' <- ', '↔': ' <-> ', '⇄': ' <--> ', '⇌': ' <=> ', '⇋': ' <<=> ', '≡': '#', '↑': ' ^ ', '↓': ' v ', '·': '*', '−': '-' };

function mhchem(text) {
  return text
    .replace(SUBSCRIPT_RUN, (found, at, whole) => {
      const digits = [...found].map((char) => SUBSCRIPTS[char]).join('');
      /* Digits after an element or a bracket are its index, others keep
         their underscore, as the atomic number of ¹⁴₆C. */
      return /^\d+$/.test(digits) && /[\p{L})\]]/u.test(whole[at - 1] || '') ? digits : '_{' + digits + '}';
    })
    .replace(SUPERSCRIPT_RUN, (found) => '^{' + [...found].map((char) => SUPERSCRIPTS[char]).join('') + '}')
    .replace(/[→←↔⇄⇌⇋↑↓≡·−]/g, (char, at, whole) => (whole[at + 1] === '[' ? CE_SIGNS[char].trimEnd() : CE_SIGNS[char]))
    .replace(/\s+/g, ' ').trim();
}

/* An mhchem arrow that carries a condition, as ->[\Delta] or <=>[H+],
   holds it right after it, a space would part them: such a formula is
   mhchem's own and goes into \ce as written. */
const ARROW = '(?:->|<-|<->|<-->|<=>|<=>>|<<=>)';
const CONDITION = new RegExp(ARROW + '\\[');
const CONDITIONS = new RegExp('(' + ARROW + ')((?:\\[[^[\\]]*\\]){1,2})', 'g');

/* A chemical formula given in any of the ways a learner may have it, for
   a card: typed as mhchem reads it, H2SO4, Fe^3+ or CuSO4.5H2O, in the
   keyboard notation, H_2O, already written, H₂O, or in LaTeX, \ce{…},
   H_2SO_4 or \mathrm{SO_4^{2-}}, between dollars or not. Returns
   { tex, text }: the formula as $\ce{…}$, and as text, or null for text
   when no text can write it, as for an arrow with a condition. A \chemfig
   molecule is drawn and has no text. A dollar left inside means nothing in
   a formula and is dropped. Null when there is no formula. */
/* Whether the braces of LaTeX close as they open, an escaped one aside. */
export function balanced(tex) {
  let open = 0;
  for (let at = 0; at < tex.length; at++) {
    if (tex[at] === '\\') at++;
    else if (tex[at] === '{') open++;
    else if (tex[at] === '}' && --open < 0) return false;
  }
  return open === 0;
}

export function chemicalFormula(source) {
  let value = String(source).trim();
  const fenced = value.match(/^\$\$([\s\S]+)\$\$$/) || value.match(/^\$([\s\S]+)\$$/)
    || value.match(/^\\\(([\s\S]+)\\\)$/) || value.match(/^\\\[([\s\S]+)\\\]$/);
  if (fenced) value = fenced[1].trim();
  value = value.replace(/\\?\$/g, '').trim();
  if (!value || !balanced(value)) return null;
  if (chemfigCode(value)) return { tex: '$' + value + '$', text: null };
  const ce = soleCommand(value, 'ce');
  let code;
  if (ce && !ce.options) code = mhchem(ce.code);
  else if (CONDITION.test(value)) code = mhchem(value);
  else if (/\\/.test(value)) code = mhchem(plain('$' + value + '$'));
  /* The keyboard notation, H_2O, SO_{4}^(2-) or Fe^(3+), is written with
     its signs first: mhchem reads neither an underscore nor a bracketed
     charge. A group that has no such signs goes in braces, as in
     Fe^(III), which mhchem would raise with its brackets. */
  else if (/[_{}]|\^\(/.test(value)) code = mhchem(typeset(value).replace(/([\^_])\(([^()]*)\)/g, '$1{$2}'));
  else code = mhchem(value);
  if (!code || code.includes('$') || !balanced(code)) return null;
  /* A per cent sign or an ampersand would start a comment or a column in
     LaTeX: it is written as itself. */
  const tex = '$\\ce{' + code.replace(/(?<!\\)[%&]/g, '\\$&') + '}$';
  const text = plain('$\\ce{' + code.replace(/\\([%&])/g, '$1') + '}$');
  if (!text.trim()) return null;
  /* Text writes a bracket, as in [Cu(NH₃)₄]²⁺, but not a condition over
     an arrow, a sign before a bracket, as the bond in (OH-), nor a group
     or a command it could not read. */
  return { tex, text: /[\\{}_]|\^\(|[→←↔⇄⇌⇋]\[|[+\-−][)\]]/.test(text) ? null : text };
}

/* A table is written as in Markdown, a row on each line between pipes,
   and under the first row a rule of dashes that sets it apart as the
   header. A colon at the start, at both ends or at the end of the dashes
   aligns the column to the left, the centre or the right:

     | mot  | sens |
     | ---- | :--: |
     | chat | cat  |

   A pipe inside a cell is written \|. A row with too few cells is filled
   with empty ones and one with too many loses the extra ones, as in
   GitHub's Markdown. */
const TABLE_ROW = /^\s*\|/;
const TABLE_RULE = /^:?-+:?$/;

function tableCells(line) {
  const cells = line.trim().slice(1).split(/(?<!\\)\|/);
  if (cells.length > 1 && !cells[cells.length - 1].trim()) cells.pop();
  return cells.map((cell) => cell.trim().replace(/\\\|/g, '|'));
}

function alignment(rule) {
  if (rule.endsWith(':')) return rule.startsWith(':') ? 'center' : 'right';
  return rule.startsWith(':') ? 'left' : '';
}

/* Text cut into its tables, as { table: { head, align, rows } }, and the
   text around them, as { text }. The line breaks next to a table only
   set it apart, so they belong to neither. */
export function blocks(text) {
  const lines = String(text).split('\n');
  const out = [];
  let prose = [];
  const flush = () => {
    if (prose.length) out.push({ text: prose.join('\n') });
    prose = [];
  };
  for (let i = 0; i < lines.length; i++) {
    const head = TABLE_ROW.test(lines[i]) && TABLE_ROW.test(lines[i + 1] || '') ? tableCells(lines[i]) : null;
    const rule = head && tableCells(lines[i + 1]);
    if (!rule || rule.length !== head.length || !rule.every((cell) => TABLE_RULE.test(cell))) {
      prose.push(lines[i]);
      continue;
    }
    flush();
    const rows = [];
    for (i += 2; i < lines.length && TABLE_ROW.test(lines[i]); i++) {
      const cells = tableCells(lines[i]).slice(0, head.length);
      rows.push(cells.concat(Array(head.length - cells.length).fill('')));
    }
    i--;
    out.push({ table: { head, align: rule.map(alignment), rows } });
  }
  flush();
  return out;
}

const TABLE_RULES = { left: ':--', center: ':-:', right: '--:' };

/* A table written back the way blocks() reads it, for the grid of the
   editor. */
export function tableSource({ head, align, rows }) {
  const line = (cells) => '|' + cells.map((cell) => ' ' + cell.replace(/\|/g, '\\|') + ' |').join('');
  return [line(head), line(align.map((side) => TABLE_RULES[side] || '---')), ...rows.map(line)].join('\n');
}

export function hasTable(text) {
  return blocks(text).some((block) => block.table);
}

/* Bold and italic are written as in Markdown, between two stars and
   between one: "**gras**" and "*italique*", and italic may sit inside bold.
   The stars hug what they mark and stand apart from the text around: the
   opening ones come first or after a space, an opening sign or an
   apostrophe, the closing ones last or before a space or a closing sign. A star that multiplies,
   as in "2*x*y", "a * b" or "(a)*(b)*(c)", is then never taken for one.
   "\*" is a star. */
const BEFORE = '(?<![^\\s([{«“‘’"\'|])';
const AFTER = '(?![^\\s)\\]}»”’"\'|.,;:!?…])';
const STRONG = new RegExp(BEFORE + '\\*\\*(?=\\S)((?:[^*\\n]|\\*(?!\\*))*?[^\\s\\\\])\\*\\*' + AFTER, 'g');
const EMPHASIS = new RegExp(BEFORE + '\\*(?=[^\\s*])([^*\\n]*?[^\\s*\\\\])\\*' + AFTER, 'g');

/* Text cut where its weight or its slant changes, as { text, bold, italic }
   with the stars gone. */
export function runs(text) {
  const out = [];
  const push = (value, bold, italic) => {
    if (value) out.push({ text: value.replace(/\\\*/g, '*'), bold, italic });
  };
  /* marks is the sign looked for in value, and found says what to do
     with what it marks. */
  const cut = (value, marks, found, rest) => {
    let from = 0;
    for (const match of value.matchAll(marks)) {
      rest(value.slice(from, match.index));
      found(match[1]);
      from = match.index + match[0].length;
    }
    rest(value.slice(from));
  };
  const slanted = (value, bold) => cut(value, EMPHASIS,
    (marked) => push(marked, bold, true), (plainText) => push(plainText, bold, false));
  cut(String(text), STRONG, (marked) => slanted(marked, true), (plainText) => slanted(plainText, false));
  return out;
}

export function hasEmphasis(text) {
  return segments(text).some((part) => part.tex === undefined
    && runs(part.text).some((run) => run.bold || run.italic));
}

/* One line of text as it reads: its LaTeX on one line, and its bold and
   italic as plain words. */
function plainLine(text, strict = false) {
  return segments(text).map((part) => (part.tex === undefined
    ? runs(part.text).map((run) => run.text).join('')
    : notation(latex(part.tex, 0, strict)).replace(/\s+/g, ' ').trim())).join('');
}

/* Text with its LaTeX written on one line, for grading, reading aloud and
   wherever it cannot be drawn. A table reads as its cells one after the
   other, a row on each line, the empty ones left out. */
export function plain(text, strict = false) {
  return blocks(text).map((block) => (block.table
    ? [block.table.head, ...block.table.rows]
      .map((row) => row.map((cell) => plainLine(cell, strict)).filter((cell) => cell.trim()).join(' '))
      .filter(Boolean).join('\n')
    : plainLine(block.text, strict))).join('\n');
}

/* A typed answer may be LaTeX too, with or without its dollars, a command
   word or a sign written as one, as in \{1,2\} or 50\%. */
function plainTyped(text) {
  const value = String(text);
  return !value.includes('$') && /\\(?:[a-zA-Z]|[{}%&#_,;:!| ])/.test(value) ? plain('$' + value.trim() + '$') : plain(value);
}

/* Two texts are the same prompt or the same answer when they differ only by
   case or punctuation. Accents count, since "ou" and "où" are different
   words, and text made only of punctuation is compared as written. A formula
   is compared as a formula, LaTeX as it reads on one line. */
export function textKey(text) {
  /* Isomers share their formula, so a molecule is told apart by how it
     is drawn: by its code, the text around it read as any text, its bold
     and italic aside. A sign of no meaning holds each molecule's place. */
  const read = latinSigns(text);
  const codes = [];
  const held = segments(read).map((part) => {
    if (part.tex === undefined || !chemfigCode(part.tex)) return part.raw.replace(/\uE001/g, '');
    codes.push('$' + part.tex.replace(/\s+/g, '') + '$');
    return ' \uE001 ';
  }).join('');
  if (codes.length) {
    let next = 0;
    return 'chemfig ' + normalize(plain(held), false).replace(/\uE001/g, () => codes[next++]);
  }
  const value = plain(read);
  if (isMath(value)) return formula(value);
  return normalize(value, false) || value.trim();
}

/* Spaces are ignored when grading, so a dropped apostrophe or hyphen is not a
   mistake: "leau" matches "l'eau" and "pays bas" matches "Pays-Bas". A space
   left between two digits stands for the point, comma or colon that kept
   them apart, so it stays: "3,14" never reads as "314". */
/* A text as it is compared, normalized and without its spaces. The parts
   of a typed list are each held against every item of the card, so what
   was read is kept a while: a long part is read once, not once an item. */
const TEXT_KEYS = [new Map(), new Map()];
const TEXT_KEYS_KEPT = 64;

function textKeyOf(text, stripAccents) {
  const cache = TEXT_KEYS[stripAccents ? 1 : 0];
  const known = cache.get(text);
  if (known !== undefined) return known;
  if (cache.size >= TEXT_KEYS_KEPT) cache.clear();
  const key = compact(normalize(text, stripAccents));
  cache.set(text, key);
  return key;
}

function compact(text) {
  return text.replace(/(\d) (?=\d)| /g, (match, digit) => (digit ? match : ''));
}

/* Splits on the separators that sit outside brackets, as told by
   separates(text, i). An interval or a set holds its own, as in
   pour tout x de [0 ; 1] or l'ensemble {1, 2}. */
function splitOutside(text, separates) {
  const parts = [];
  const held = [...text.matchAll(BRACKETED)].map((found) => [found.index, found.index + found[0].length]);
  let next = 0;
  let depth = 0;
  let start = 0;
  for (let i = 0; i < text.length; i++) {
    while (next < held.length && held[next][1] <= i) next++;
    const inside = next < held.length && held[next][0] < i;
    const char = text[i];
    if (char === '(') depth++;
    else if (char === ')') depth = Math.max(0, depth - 1);
    else if (depth === 0 && !inside && separates(text, i)) {
      parts.push(text.slice(start, i));
      start = i + 1;
    }
  }
  parts.push(text.slice(start));
  return parts;
}

/* Alternatives are split on a semicolon, or a slash with a space beside it.
   A bare slash belongs to the answer, as in "km/h", "24/7" or
   "collègue (m/f)". */
function splitAlternatives(text) {
  return splitOutside(text, (source, i) => source[i] === ';'
    || (source[i] === '/' && (/\s/.test(source[i - 1] || '') || /\s/.test(source[i + 1] || ''))));
}

/* The items of a list are split on a comma, unless digits stand on both
   sides of it, as in "3,14". */
function listItems(text) {
  return splitOutside(text, (source, i) => source[i] === ','
    && !(/\d/.test(source[i - 1] || '') && /\d/.test(source[i + 1] || '')))
    .map((item) => item.trim()).filter(Boolean);
}

/* A definition may list alternatives with " / " or ";", and may put an
   optional precision in brackets: "voiture / auto (familier)". The whole
   definition is always accepted as well. A formula is taken whole, since
   its slashes divide and its brackets count. */
/* Words, one of three letters at least, or of a single Chinese, Japanese or
   Korean one. Two tests, as one pattern would try each place of that word
   in a long run of letters. */
const WORDS = /^[\p{L}\s'’,-]*$/u;
const WORD = new RegExp('\\p{L}{3}|' + CJK, 'u');
const FUNCTION_ALONE = new RegExp('^(?:' + FUNCTIONS + ')$', 'i');
/* An operator name before its bracket is no word either, so det (A+B)
   holds no precision, while 50 km/h (max) does. */
/* A modulus belongs to its congruence, as in a ≡ b (mod n). */
const MODULUS = /^(?:p?mod|modulo)(?![\p{L}\d])/iu;
const OPERATOR_ALONE = new RegExp('^(?:' + OPERATORS + ')$', 'i');
/* A Roman numeral, as of an oxidation state, other than the X of a plural. */
const ROMAN = /^(?!X$)[IVXLCDM]+$/;
/* Operator names that are words too, whose plural s may go. */
const WORD_OPERATOR = /^(?:sec|rang|card|rank|floor|sign)$/i;

/* A formula with a precision in brackets at its end, after a space, may
   be given without it, as any answer may: H₂O for H₂O (eau), acide
   sulfurique for acide sulfurique (H₂SO₄). The precision is words, or the
   formula of the words before it. Words may hold the numeral of a charge
   in brackets, glued or after a space, as in Fe³⁺ (ion fer(III)) or
   Fe²⁺ (ion fer (II)), so the bracket that opens the precision is found
   by depth. */
function withoutPrecision(whole) {
  if (!whole.endsWith(')')) return null;
  let open = whole.length - 1;
  for (let depth = 0; open >= 0; open--) {
    if (whole[open] === ')') depth++;
    else if (whole[open] === '(' && --depth === 0) break;
  }
  if (open < 1 || !/\s/.test(whole[open - 1])) return null;
  const inner = whole.slice(open + 1, -1).trim();
  const rest = whole.slice(0, open).trim();
  if (!rest) return null;
  const words = (part) => WORDS.test(part.replace(/(?<=\p{L}\s?)\([IVX]+\)/gu, '')) && WORD.test(part) && !FUNCTION_ALONE.test(part.trim());
  if (OPERATOR_ALONE.test(rest) || MODULUS.test(inner)) return null;
  return words(inner) || (words(rest) && isMath(inner)) ? rest : null;
}

/* A bracket that opens the text or follows a space holds a precision that
   may be left out, as in voiture (familier), unless it is a modulus, as in
   3 (mod 7). One of small letters glued to a word of two letters or more
   marks a gender or a plural, as in ami(e), directeur(-trice) or
   ami(e)(s), and so does one of capitals after a word in capitals, as in
   AMI(E) or CHEVEU(X), but not a Roman numeral, as in FER(III), and may
   go too, while f(x), P(A), ln(x), ker(f) or Fe(OH)3 keep theirs, as an
   operator name keeps its argument unless it is a word too and the bracket
   holds its plural, as in rang(s) beside rang(A), or it is written in
   capitals and the bracket holds a plural or a gender in small letters,
   as in ID(s) beside KER(f). A marker right
   after another one takes its verdict, so a run of them is read once. */
function withoutPrecisions(text) {
  let after = -1;
  let gone = false;
  return text.replace(/(^|\s)\(([^)]*)\)|(?<=[\p{L})])\((-?(?:\p{Ll}+|\p{Lu}+))\)/gu, (found, space, inner, marker, at, whole) => {
    if (marker === undefined) return MODULUS.test(inner.trim()) ? found : space + ' ';
    if (at !== after) {
      let start = at;
      while (start > 0 && /\p{L}/u.test(whole[start - 1])) start--;
      const word = whole.slice(start, at);
      gone = word.length > 1 && !FUNCTION_ALONE.test(word)
        && (!OPERATOR_ALONE.test(word) || (WORD_OPERATOR.test(word) && /^s$/i.test(marker)) || (/^\p{Lu}+$/u.test(word) && /^(?:s|e|es)$/.test(marker)))
        && (/\p{Ll}/u.test(marker) || (/^\p{Lu}+$/u.test(word) && !ROMAN.test(marker)));
    }
    after = at + found.length;
    return gone ? '' : found;
  });
}

export function acceptedAnswers(definition) {
  const whole = plain(definition).trim();
  if (isMath(whole)) {
    /* A fraction is right read strictly too, as 1/(2x) for \frac{1}{2x}. */
    const readings = new Set([whole]);
    if (/\\[dtc]?frac(?![a-zA-Z])/.test(definition)) readings.add(plain(definition, true).trim());
    return [...readings].flatMap((reading) => {
      const rest = withoutPrecision(reading);
      return rest ? [reading, rest] : [reading];
    });
  }
  const variants = new Set();
  for (const part of [whole, ...splitAlternatives(whole)]) {
    const trimmed = part.trim();
    if (!trimmed) continue;
    variants.add(trimmed);
    /* A bracket opened after the last one closed is left as it is: looking
       for its end from each of them would read the rest again each time. */
    const end = trimmed.lastIndexOf(')') + 1;
    const withoutBrackets = (withoutPrecisions(trimmed.slice(0, end)) + trimmed.slice(end)).replace(/\s+/g, ' ').trim();
    if (withoutBrackets) variants.add(withoutBrackets);
  }
  if (variants.size === 0) variants.add(whole);
  return [...variants];
}

export function levenshtein(a, b, limit = Infinity) {
  if (a === b) return 0;
  /* Past limit the distance itself is not needed: only the cells within
     limit of the diagonal can stay under it, so two long texts cost their
     length, not its square. */
  if (Math.abs(a.length - b.length) > limit) return limit + 1;
  if (!a.length) return b.length;
  if (!b.length) return a.length;
  let prev = Array.from({ length: b.length + 1 }, (_, i) => i);
  let curr = new Array(b.length + 1);
  for (let i = 1; i <= a.length; i++) {
    const from = Math.max(1, i - limit);
    const to = Math.min(b.length, i + limit);
    curr[from - 1] = from === 1 ? i : Infinity;
    let least = curr[from - 1];
    for (let j = from; j <= to; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      /* The cell above the last one of a row lies outside the band. */
      const above = j < i + limit ? prev[j] : Infinity;
      curr[j] = Math.min(curr[j - 1] + 1, above + 1, prev[j - 1] + cost);
      if (curr[j] < least) least = curr[j];
    }
    if (least > limit) return limit + 1;
    [prev, curr] = [curr, prev];
  }
  return prev[b.length];
}

/* A number is right or wrong: one digit more or less is another number. */
const NUMBER = /^−?\d+( \d+)*$/;

/* The numbers of a text, in order. Those inside words hold as well, so a
   slipped key is never a digit: "14 juillet 1790" is not "14 juillet 1789". */
function numbers(text) {
  return (text.match(/−?\d+/g) || []).join(' ');
}

function typoBudget(length) {
  if (length <= 4) return 0;
  if (length <= 8) return 1;
  return 2;
}

/* The definite articles that may be left out of an answer, by its
   language: "Maroc" is right for "Le Maroc". Only French and English, since
   the Dutch and Italian courses drill their articles, and only the definite
   one, since "a few" is not "few". A set with no language takes both. */
const ARTICLES = {
  fr: /^(?:(?:le|la|les)\s+|l['’ʼ]\s*)(?=\p{L})/iu,
  en: /^the\s+(?=\p{L})/iu,
};

/* The text without its leading article, or null when it has none. */
function withoutArticle(text, lang) {
  const patterns = lang ? (Object.hasOwn(ARTICLES, lang) ? [ARTICLES[lang]] : []) : Object.values(ARTICLES);
  for (const pattern of patterns) {
    const found = text.match(pattern);
    if (found) return text.slice(found[0].length);
  }
  return null;
}

const WRONG = Object.freeze({ verdict: 'wrong', accent: false });

/* A chemistry set raises the charge of a formula before a word or a sign
   of punctuation too, as in Na⁺ et Cl⁻ or [H⁺], where a sign typed is no
   charge. What it rewrote may still be typed as it was written: a raised
   sign after a letter or a bracket is also right as typed, Fe³⁺ et as
   Fe^3+ et, wherever a typed sign would be no charge, that is before
   anything but the end, an operator, a state or another raised or
   lowered sign, and so is the point of a hydrate, CuSO₄·5H₂O or
   CuSO₄ · 5H₂O as CuSO4.5H2O, and CuSO₄·nH₂O as CuSO4.nH2O. Only the expected answer is written this
   way, so that case and spaces still do not count in what is typed. e⁻ˣ
   stays an exponent, as a raised letter follows. */
const RAISED_LOOSE = new RegExp('((?:\\p{L}|[)\\]])[\\d₀-₉]*)([⁰¹²³⁴⁵⁶⁷⁸⁹]*)(⁺(?:\\s*⁺)*|⁻)(?=\\s*\\S)(?!\\s*(?:'
  + '[+\\-−=<>→⇌⇄⇋⇔↔⁰¹²³⁴⁵⁶⁷⁸⁹⁺⁻⁼⁽⁾₀-₉₊₋₌₍₎]|\\p{Lm}|\\(\\s*(?:aq|s|l|g)\\s*\\)))', 'giu');

const LOOSE_CHARGE = new RegExp(RAISED_LOOSE.source, 'iu');
/* A charge typed with its caret among words, as in Na^+ et Cl^-, which
   no letter follows right away: x^+y is x⁺ʸ. It is loose against a card
   that writes it so, or one that writes it without a caret, glued to its
   formula with a word or a sign of punctuation after it, as Na+ et Cl-,
   a colon or a closing bracket too, as Na+ : sodium or (Cl-), spaces
   before the sign aside, as in Ag+ / Ag or Na+ ; Cl-, so that x^+ y is
   not x+y. Its formula may end on an index, typed or lowered,
   and its charge sit in braces, as in NO_3^-, NO₃^- or Na^{+}. */
const CARET_CHARGE = /(?:\p{L}|[)\]])(?:_?\{?\d*\}?|[₀-₉]*)\^(?:[({]\d*[+-][)}]|[({]\d+[)}][+-]|\d*[+-])(?![\p{L}\d])(?=\s*\S)(?!\s*(?:[+\-−=<>→⇌⇄⇋⇔↔^_]|\(\s*(?:aq|s|l|g)\s*\)))/u;
const PLAIN_CHARGE = /(?:\p{L}|[)\]])(?:_?\{?\d*\}?|[₀-₉]*)[+-](?:\s+[\p{L}(]|\s*[,;/:)\]|])/u;

/* The point of a hydrate comes before a formula that holds an index,
   typed with an underscore or not, with its number or its letter, as
   5H2O, 5H_2O, ½H2O, nH2O or NH3, and not before a
   letter alone, even in capitals, so that 2*5t is not 2.5t. */
const HYDRATE_POINT = /([\p{L}\d₀-₉)\]}⁺⁻−+-])\s*[·⋅∙*]\s*(?=(?:\d+(?:[.,/]\d+)?\s*|[½¼¾⅓⅔]\s*|\p{Ll})?\p{Lu}+(?:_\{?)?[\d₀-₉])/gu;
/* After an element or a bracket and its index a number and a capital
   follow the point of a double salt too, as in CuCl2.2KCl,
   C2H4(NH2)2.2HCl or CuCl2(s).2KCl, as written: read in capitals,
   where any letter could pass for an element, this is not looked for. */
/* The point comes first, so that what stands before it is only looked at
   where there is one: looking back from every place would read a long
   run of digits again each time. */
const SALT_POINT = /[·⋅∙*](?<=(?:\p{Lu}\p{Ll}?|[)\]])[\d₀-₉]*\s*[·⋅∙*])\s*(?=\d+(?:[.,/]\d+)?\s*\p{Lu})/gu;
/* So do a number and a capital after a charge, raised or not, as in
   OH⁻·2H⁺ or P+.2KCl, which a chemistry set writes as mhchem draws
   OH^-.2H^+. */
const CHARGE_POINT = /[·⋅∙*](?<=(?:[⁺⁻]|\^[+\-]|\p{L}[+\-])\s*[·⋅∙*])\s*(?=\d+(?:[.,/]\d+)?\s*\p{Lu})/gu;

function asTyped(text, capitals = false) {
  /* A lone sign is typed with its caret or without it, as Cl^- or Cl-, so
     that both stand beside a charge of more than one, as in Fe^3+.6H2O et
     Cl^-.6H2O. */
  const charges = (value, caret = false) => value.replace(RAISED_LOOSE, (found, base, digits, sign) => base
    + (digits ? '^' + [...digits].map((char) => SUPERSCRIPTS[char]).join('') : caret ? '^' : '')
    + (sign === '⁻' ? '-' : sign.replace(/\s+/g, '').replace(/⁺/g, '+')));
  /* Between two digits the point joins a hydrate after an index, as in
     CuSO4·5H2O, and not after a number alone, as in 2·3x₂. */
  const points = (value) => {
    const hydrates = value.replace(HYDRATE_POINT, (found, before, at, whole) => {
      if (/\d/.test(before) && /\d/.test(whole[at + found.length] || '')) {
        let start = at;
        while (start > 0 && /\d/.test(whole[start - 1])) start--;
        if (whole[start - 1] === '_') start--;
        if (!/[\p{L})\]]/u.test(whole[start - 1] || '')) return found;
      }
      return before + '.';
    });
    return (capitals ? hydrates : hydrates.replace(SALT_POINT, '.')).replace(CHARGE_POINT, '.');
  };
  /* Either may have been typed as written, or both. */
  return [charges(text), points(text), points(charges(text)), charges(text, true), points(charges(text, true))];
}

/* Grades a typed answer against one text, taken whole. */
/* The ions of a text, held against the minuses of an answer, so that
   case and spaces do not count: co- et ex- and F-etCl- are right for
   Co- et Ex- and F- et Cl-. A slash parts ions too, as in CH3COOH/CH3COO-. */
const ions = (text) => text.split(/[\s,;/]+/).filter((word) => ION_WORD.test(word));
const minuses = (text) => text.match(/[-−–⁻]/g)?.length ?? 0;
/* A hyphen inside a word, as in mono-atomique or MONO-ATOMIQUE, is no
   ion's minus, while the minus of an ion of the card glued to a word
   is, as in F-etCl-, cl-et f- or lesionsCl-etOH-: the letters before it
   are those of the ion, case aside, or end on them as the card writes
   them, so that the o of mono-atomique is no O-, a word in capitals
   showing no case to tell them by. These are the words before them. */
const hyphens = (text, names) => {
  /* The names are looked up, not gone through, so that a card of many
     ions and an answer of many hyphens cost their length. */
  const lower = new Set(names.map((name) => name.toLowerCase()));
  const exact = new Set(names);
  const lengths = [...new Set(names.map((name) => name.length))];
  const words = [];
  for (const found of text.matchAll(/(?<=\p{L})[-−–](?=\p{L})/gu)) {
    let start = found.index;
    while (start > 0 && /\p{L}/u.test(text[start - 1])) start--;
    const word = text.slice(start, found.index);
    const capitals = word === word.toUpperCase();
    if (!lower.has(word.toLowerCase()) && (capitals || !lengths.some((length) => length <= word.length && exact.has(word.slice(-length))))) words.push(word);
  }
  return words;
};
const gluedMinus = (text) => text.replace(/(?<=[\p{L}\d)\]])\s+([-−–⁻])(?=\s*(?:$|[,;.!?)\]]))/gu, '$1');

function compare(typed, expected, options) {
  const { accents = true, typos = true } = options;
  const pointed = () => loneLetters(typed) === loneLetters(expected);
  /* A formula is right or wrong: one sign more or less is another one. */
  if (isMath(expected)) {
    /* The typed answer is read both ways too, so that a charge typed and
       one written can sit side by side, as in Na+, K⁺ et Cl-, and both
       answers in capitals as well, which the points of a hydrate look
       for: case counts for none of them. A point that ends the answer as
       it ends a sentence goes, as in L'eau a pour formule H₂O., spaces
       aside, but not an ellipsis, as in 0,333... */
    const forms = (whole) => {
      const text = whole.trimEnd().replace(/\.$(?<![.…]\s*\.)/u, '');
      return [...new Set([text, ...asTyped(text), ...asTyped(text.toUpperCase(), true)])];
    };
    const typedForms = forms(typed);
    const expectedForms = forms(expected);
    const keys = new Set(typedForms.map(formula));
    if (expectedForms.some((form) => keys.has(formula(form)))) return { verdict: 'correct', accent: false };
    /* Where the card raises a charge among words, as in Na⁺ et Cl⁻, a
       charge may be typed with its caret or without it, one way here and
       the other there: Na^+ et Cl- is right, and so is Na+ 2Cl^- (gaz),
       as Na^+ et Cl^- is for Na+ et Cl-, before a colon or a closing
       bracket too, as in Na+ : sodium, Cl^- : chlorure or (Na+) et (Cl^-). */
    const loosely = LOOSE_CHARGE.test(expected) || CARET_CHARGE.test(expected) || (CARET_CHARGE.test(typed) && PLAIN_CHARGE.test(expected));
    const loose = (key) => (loosely ? key.replace(/\^\((\d*[+-])\)(?=[\p{L}(,;/:)\]|])/gu, '^$1').replace(/\^([+-])(?=[\p{L}(,;/:)\]|])/gu, '$1') : key);
    if (loosely) {
      const looseKeys = new Set([...keys].map(loose));
      if (expectedForms.some((form) => looseKeys.has(loose(formula(form))))) return { verdict: 'correct', accent: false };
    }
    /* The accents of words beside a formula are forgiven as in any text,
       as in acide ethanoique CH3COOH, and so they are beside a charge
       typed loose, as in Na^+ et ethanoate. */
    if (!/\p{L}{2}/u.test(expected)) return WRONG;
    const bare = (text) => loose(formula(text.normalize('NFD').replace(DIACRITICS, '').normalize('NFC')));
    const bareKeys = new Set(typedForms.map(bare));
    if (expectedForms.some((form) => bareKeys.has(bare(form))) && pointed()) return { verdict: accents ? 'correct' : 'almost', accent: true };
    return WRONG;
  }
  /* An ion typed alone, as Cl-, is no answer for text, as Cl is none
     for Cl-: its minus would otherwise go as punctuation. A text that
     ends on a dash itself, punctuation aside, as ex- or Cl-., takes one.
     So each ion of a text needs its minus, as in F-, Cl- or F- et Cl-,
     where F, Cl is wrong, and in brackets too, as in chlorure (Cl-), while
     an answer types no more ions than the card has minuses, so that F-, Cl-
     is wrong for F, Cl as Cl- is for Cl. A minus typed after a caret, in
     braces or brackets or not, is the same minus, as in F^- et Cl^{-}, and
     so is one typed apart from its ion, as in Cl - or F -, Cl -. */
  typed = gluedMinus(typed.replace(/\^\s*(?:\{\s*([-−–⁻])\s*\}|\(\s*([-−–⁻])\s*\)|([-−–⁻])(?![\p{L}\p{N}]))/gu, (found, braced, bracketed, bare) => braced ?? bracketed ?? bare));
  const card = gluedMinus(expected);
  if (ION_WORD.test(typed.trim()) && !/[-−–⁻][^\p{L}\d\-−–⁻]*$/u.test(card)) return WRONG;
  /* The hyphens of words pay for no ion, so that Cl : anion mono-atomique
     is wrong for Cl- : anion mono-atomique and Cl- monoatomique for
     Cl mono-atomique. */
  const cardIons = ions(card);
  const names = cardIons.map((word) => word.match(ION_NAME)[1].replace(/[()[\]]/g, ''));
  const cardHyphens = hyphens(card, names);
  const typedMinuses = minuses(typed) - hyphens(typed, names).length;
  const cardMinuses = minuses(card) - cardHyphens.length;
  /* A hyphen of a word of the card typed with a space after it is that
     hyphen and no ion, as in X- ray for X-ray. */
  const spaced = new Set(cardHyphens.map((word) => word.toLowerCase()));
  const typedIons = ions(typed).filter((word) => !spaced.has(word.match(ION_NAME)[1].toLowerCase()));
  if (typedMinuses < cardIons.length || typedIons.length > cardMinuses) return WRONG;
  /* A sign that opens the answer before a letter, brackets aside, counts
     for a card of single letters and functions that opens on none,
     punctuation aside, as -sin x and -(sin x) are no sin x and (-x) no x,
     while for a card of words it goes as other punctuation does, as in
     -l'eau for l'eau or -ment for ment. */
  if (/^[([{\s]*[-−–+][([{]*\p{L}/u.test(typed.trim()) && !LETTER_WORD.test(expected)
    && !/^[^\p{L}\p{N}+\-−–]*[+\-−–]/u.test(expected.trim())) return WRONG;
  const strict = textKeyOf(expected, false);
  const loose = textKeyOf(expected, true);
  /* An answer made only of punctuation, such as "?", is compared as typed,
     a minus glued alike on both sides. */
  if (!strict) return typed === card ? { verdict: 'correct', accent: false } : WRONG;
  const givenLoose = textKeyOf(typed, true);
  if (textKeyOf(typed, false) === strict) return { verdict: 'correct', accent: false };
  if (givenLoose === loose) return pointed() ? { verdict: accents ? 'correct' : 'almost', accent: true } : WRONG;
  /* The allowance follows the expected answer, so padding a short answer
     cannot buy a typo and a long answer keeps its slack. */
  if (typos && Math.abs(givenLoose.length - loose.length) <= typoBudget(loose.length) && !NUMBER.test(loose) && numbers(givenLoose) === numbers(loose)
    && levenshtein(givenLoose, loose, typoBudget(loose.length)) <= typoBudget(loose.length) && pointed()) {
    return { verdict: 'almost', accent: false };
  }
  return WRONG;
}

const SEMITIC_WORD = /(?:(?=\p{Lo})[\p{Script=Hebrew}\p{Script=Arabic}]\p{M}*){2}/u;

/* The letters with a vowel point of a text that holds no whole Hebrew or
   Arabic word, as بَ, and the points alone. There a point is what the card
   asks for, so it is not forgiven. */
function loneLetters(text) {
  const value = text.normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  if (SEMITIC_WORD.test(value)) return '';
  return (value.match(/[\p{Lo}\p{Lm}\p{M}]+/gu) || []).filter((letter) => POINTED.test(letter)).join(' ');
}

/* A missing article is forgiven, on either side. When both sides have
   one, they are compared as they are, so a wrong article counts like any
   other wrong letter. */
function compareText(typed, expected, options) {
  const whole = compare(typed, expected, options);
  if (isMath(expected)) return whole;
  const typedBare = withoutArticle(typed, options.lang);
  const expectedBare = withoutArticle(expected, options.lang);
  if ((typedBare === null) === (expectedBare === null)) return whole;
  const bare = compare(typedBare ?? typed, expectedBare ?? expected, options);
  return rank(bare) > rank(whole) ? bare : whole;
}

/* A definition may list several answers separated by commas, as in
   "heureux, heureusement". All of them, in any order, are right, and
   only some of them is almost right. Each typed item is held against
   each expected one: two lists too long for that are compared whole
   only, as written. */
const MAX_LIST_PAIRS = 10000;

function compareList(typed, expected, options) {
  const items = listItems(expected);
  const parts = listItems(typed);
  if (items.length < 2 || !parts.length || isMath(expected)) return WRONG;
  if (items.length * parts.length > MAX_LIST_PAIRS) return WRONG;
  const found = new Set();
  let exact = true;
  let accent = false;
  for (const part of parts) {
    let best = WRONG;
    let at = -1;
    items.forEach((item, i) => {
      const result = compareText(part, item, options);
      if (rank(result) > rank(best)) {
        best = result;
        at = i;
      }
    });
    if (at < 0) return WRONG;
    found.add(at);
    if (best.verdict !== 'correct') exact = false;
    if (best.accent) accent = true;
  }
  if (found.size < items.length) return { verdict: 'almost', accent: false };
  return { verdict: exact ? 'correct' : 'almost', accent };
}

/* Returns { verdict, accent } where accent flags an answer that only differs by
   its diacritics, so the interface can point that out without failing anyone.
   options.lang is the language of the answer, for its articles. An answer
   is graded as written, then with the signs of other scripts read as Latin
   ones, and the better verdict holds. A sign typed alone is compared as
   written only. */
export function grade(input, expected, options = {}) {
  const typed = latinSigns(input);
  const card = latinSigns(expected);
  const asIs = gradeWritten(String(input), String(expected), options);
  if (rank(asIs) === 4 || (typed === String(input) && (card === String(expected) || !/[\p{L}\p{N}]/u.test(typed)))) return asIs;
  const latin = gradeWritten(typed, card, options);
  return rank(latin) > rank(asIs) ? latin : asIs;
}

function gradeWritten(typed, card, options) {
  /* A backslash typed may start LaTeX, as in \frac{1}{2}, or be one, as in
     A\B: both readings are tried. */
  const read = plainTyped(typed).trim();
  const written = plain(typed).trim();
  if (written !== read && written) {
    const asLatex = gradeRead(read, card, options);
    const asWritten = gradeRead(written, card, options);
    return rank(asWritten) > rank(asLatex) ? asWritten : asLatex;
  }
  return gradeRead(read, card, options);
}

function gradeRead(typed, expected, options) {
  let best = WRONG;
  if (!typed) return { ...best };
  /* A formula of \ce or a quantity of \pu alone is right typed as its
     source, as AgCl (v) for AgCl ↓, A\bond{=}B for A=B or 8.314 J K-1 for
     8.314 J K⁻¹, compared as a formula, its signs typed for their
     commands or not, as 1 μm-1 or 1 \mu m-1 for 1 μm⁻¹, a spacing as a
     space and a text command as its text, as 1 mol Ω-1 for 1 mol\,\Omega-1
     or 1 m-1 for 1 \mathrm{m}-1. A quantity is right typed as \pu reads
     it too, its notations mixed, as 6.02e23 mol^-1 for 6.02e23 mol-1. */
  const source = String(expected).trim().match(/^(\$\$?)\\(ce|pu)\{([^$]*)\}\1$/);
  if (source) {
    const key = formula(typed);
    const signs = source[3].replace(/\\([a-zA-Z]+)(?:\{([^{}]*)\})?\s*|\\([,;:! ])|~/g, (command, name, group, spacing) => {
      if (spacing === '!') return '';
      if (name === undefined || LATEX_SPACE.has(name)) return ' ';
      if (group !== undefined) return LATEX_CONTENT.has(name) ? group : command;
      return Object.hasOwn(LATEX, name) ? LATEX[name] : command;
    });
    if (key === formula(source[3]) || key === formula(signs)
      || (source[2] === 'pu' && formula(physicalUnit(typed)) === formula(physicalUnit(source[3])))) return { verdict: 'correct', accent: false };
  }
  /* A drawn molecule reads in Hill's order, ClH or H₃N, but its elements
     may be typed in any order, HCl or NH3. A precision in brackets after
     it, as (gaz), may be typed too or left out. */
  const molecule = String(expected).trim().match(/^\$(\$?)([^$]+)\1\$(?:\s*\(([^()]*)\))?$/);
  const counts = molecule && chemfigCode(molecule[2]) ? moleculeCounts(molecule[2]) : null;
  if (counts) {
    const open = molecule[3] !== undefined && typed.endsWith(')') ? typed.lastIndexOf('(') : -1;
    const noted = open < 0 || normalize(typed.slice(open + 1, -1)) === normalize(molecule[3]);
    if (noted && sameElements(open < 0 ? typed : typed.slice(0, open), counts)) return { verdict: 'correct', accent: false };
  }
  /* A formula or a quantity alone has no near miss: 100 Pa is no 100 kPa
     and NaCO no NaClO. */
  const compared = source ? { ...options, typos: false } : options;
  for (const variant of acceptedAnswers(expected)) {
    for (const result of [compareText(typed, variant, compared), compareList(typed, variant, compared)]) {
      if (rank(result) > rank(best)) best = result;
    }
    if (rank(best) === 4) break;
  }
  return { ...best };
}

/* An exact answer ranks above one that is only right once accents are
   forgiven, which ranks above a near miss on the accents alone, then any
   other near miss. */
function rank({ verdict, accent }) {
  if (verdict === 'correct') return accent ? 3 : 4;
  if (verdict === 'almost') return accent ? 2 : 1;
  return 0;
}

/* Grades against several answers that are all right, such as the terms of
   two cards that both mean "bonjour", and keeps the best verdict with the
   answer it came from. On a tie the earlier answer wins, so the one asked
   for goes first. */
export function gradeAny(input, answers, options = {}) {
  let best = null;
  for (const answer of answers) {
    const result = { ...grade(input, answer, options), answer };
    if (!best || rank(result) > rank(best)) best = result;
    if (rank(best) === 4) break;
  }
  return best || { verdict: 'wrong', accent: false, answer: '' };
}

/* Progressive hint: keeps the first letter of every word and the
   punctuation. Letters are counted as characters, not as the code units
   some of them take two of, and an accent typed apart stays on its letter.
   The letters of a formula are no words, as in C₂H₅NO₂, where each
   element alone would give the answer away: only its first letter shows,
   with its digits and signs, C₂•₅••₂, a bullet standing for each other
   letter, since a formula may hold a point of its own, as CuSO₄·5H₂O. A
   formula that holds a word, three small letters in a row as in sin or
   mol, keeps the hint of words. What would show whole, as 1789, 3 h or x²,
   shows its first letter or digit only, 1•••, and a single sign shows
   none. This goes for each part of the answer, since one is right without
   its precision, as 1789 (prise de la Bastille), or alone, as 7 / sept,
   and a precision may be the answer again, as in α (Α). */
export function maskAnswer(text) {
  const value = plain(text).normalize('NFC').trim();
  if (!isMath(value)) return value.split(PART_ENDS).map((part, i) => (i % 2 ? part : maskPart(part))).join('');
  /* Read with Latin brackets, as it is graded. */
  const read = latinSigns(value).trim();
  const rest = withoutPrecision(read) || read;
  return maskPart(rest) + maskPart(read.slice(rest.length));
}

/* What stands between two parts of an answer: a semicolon, a comma, a slash
   with a space beside it, or a bracket, with the signs after one that
   closes. One glued to a word opens no part, as in ln(x). */
const PART_ENDS = /([;；؛，、､،（]|,(?!\d)|\s[/／]|[/／]\s|(?<!\S)\(|[)）][^\p{L}\p{N}()（）]*)/u;

function maskWords(value) {
  return value.replace(/\p{L}[\p{L}\p{M}'-]*/gu, (word) => {
    const [first, ...rest] = word;
    return /\p{L}/u.test(rest.join('')) || POINTED.test(word) ? first + '·'.repeat(Math.min(rest.length, 12)) : word;
  });
}

function maskPart(value) {
  const hint = isMath(value) && !/\p{Ll}{3}/u.test(value)
    ? bullets(value, /\p{L}\p{M}*/gu, 1)
    : maskWords(value);
  if (hint !== value) return hint;
  const signs = /[\p{L}\p{N}]/u.test(value) ? /[\p{L}\p{N}]\p{M}*/gu : /\S/gu;
  return bullets(value, signs, (value.match(signs) || []).length > 1 ? 1 : 0);
}

/* A bullet for each match of pattern after the first ones, kept in
   number. */
function bullets(value, pattern, kept) {
  let left = kept;
  return value.replace(pattern, (found) => (left-- > 0 ? found : '•'));
}

/* Cut between characters, never inside one that takes two code units, such
   as an emoji. */
export function truncate(text, max) {
  const chars = [...String(text)];
  return chars.length > max ? chars.slice(0, max - 1).join('').trimEnd() + '…' : chars.join('');
}
