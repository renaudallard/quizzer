/* Cards read from a LaTeX document: the rows of its tables, as a term, a
   definition and a hint, and the items of its description lists, as
   \item[term] definition. Text commands become what a card writes, bold
   and italic between stars and accents as letters, and formulas stay
   LaTeX between dollars, \ce and \chemfig included, unless chemistry is
   asked for as text. */

import { chemicalFormula, typeset, segments, hasMath, runs } from './text.js';
import { soleCommand } from './chemfig.js';

const TABLES = ['tabular', 'tabular*', 'tabularx', 'tabulary', 'longtable'];
const ENVIRONMENT = '\\\\begin\\s*\\{(tabular\\*?|tabularx|tabulary|longtable|description)\\}';

/* A text is a LaTeX document when, blank lines and comments aside, it
   starts with a command, as a .tex file or a pasted table does, and holds
   a table or a description list. A CSV export starts with its header, so
   cards that only mention \begin{tabular} keep their lines. */
export function isLatex(text) {
  const source = String(text);
  let at = 0;
  for (;;) {
    while (/\s/.test(source[at] || '')) at++;
    if (source[at] !== '%') break;
    const end = source.indexOf('\n', at);
    if (end < 0) return false;
    at = end + 1;
  }
  return source[at] === '\\' && new RegExp(ENVIRONMENT).test(source);
}

/* The source without its comments: a % that no backslash escapes runs to
   the end of its line, which goes with it, and so do the spaces that start
   the next line, as in TeX: hydro% then gen on the next line is hydrogen.
   An empty line after it still ends the paragraph. */
/* An address keeps its per cent signs, as \url{a.b/x%20y} does. */
const LINK = /\\(?:url|href)[ \t]*\{[^{}\n]*\}/y;
/* Verbatim text, after \verb or \verb* between the character after it
   and the next one like it on the line, or after \lstinline and its
   options in braces too, a thousand characters at most, is set aside as
   it is written: nothing in it starts a comment, a cell, a row or an
   environment, as in \verb|50%| or \verb|&|. Each of its characters is
   held as one of a private plane until its cell is read. */
const VERBATIM_SPAN = /\\verb\*?([^a-zA-Z\s*])([^\n]{0,1000}?)\1|\\lstinline(?:\[[^\]\n]{0,256}\])?(?:\{([^}\n]{0,1000})\}|([^a-zA-Z\s[{])([^\n]{0,1000}?)\4)/y;
const VERBATIM = '\uE010';
const VERBATIM_END = '\uE011';
const HELD = 0xF0000;
const hold = (text) => text.replace(/[^]/g, (unit) => String.fromCodePoint(HELD + unit.charCodeAt(0)));
const release = (text) => text.replace(/[\u{F0000}-\u{FFFFF}]/gu, (char) => String.fromCharCode(char.codePointAt(0) - HELD));
const HELD_SPAN = /\uE010([^\uE011]*)\uE011/g;
/* Verbatim text as a card writes it, its stars and dollars escaped. */
const verbatimText = (held) => release(held).replace(/[*$]/g, '\\$&');

function uncomment(source) {
  let out = '';
  for (let at = 0; at < source.length; at++) {
    VERBATIM_SPAN.lastIndex = at;
    const verbatim = source[at] === '\\' ? VERBATIM_SPAN.exec(source) : null;
    LINK.lastIndex = at;
    const link = source[at] === '\\' && !verbatim ? LINK.exec(source) : null;
    if (verbatim) {
      out += VERBATIM + hold(verbatim[2] ?? verbatim[3] ?? verbatim[5]) + VERBATIM_END;
      at += verbatim[0].length - 1;
    } else if (link) {
      out += link[0];
      at += link[0].length - 1;
    } else if (source[at] === '\\') {
      out += source.slice(at, at + 2);
      at++;
    } else if (source[at] === '%') {
      while (at < source.length && source[at] !== '\n') at++;
      while (source[at + 1] === ' ' || source[at + 1] === '\t') at++;
      if (source[at + 1] === '\n') out += '\n';
    } else out += source[at];
  }
  return out;
}

/* Options in square brackets are short: one is looked for over this many
   characters at most, a group in braces counting as one. The label of an
   item is a term, which may run longer. */
const OPTION_REACH = 256;
const LABEL_REACH = 4096;
/* Groups nested deeper than this are read as the text they hold. */
const MAX_NESTING = 8;

/* A text with its groups found once, so that none is looked for twice:
   close(at) is where the group in braces or square brackets that opens
   at at ends, past its closing sign, and math(at) where the math that
   opens there ends, $…$, $$…$$, \(…\) or \[…\]. Both give -1 when nothing
   opens there or it never closes. */
function scanner(text) {
  /* Past the brace that closes the one at i, or 0 when none does. */
  const pairs = new Int32Array(text.length);
  const open = [];
  for (let i = 0; i < text.length; i++) {
    if (text[i] === '\\') i++;
    else if (text[i] === '{') open.push(i);
    else if (text[i] === '}' && open.length) pairs[open.pop()] = i + 1;
  }
  const close = (at, reach = OPTION_REACH) => {
    if (text[at] === '{') return pairs[at] || -1;
    if (text[at] !== '[') return -1;
    for (let i = at + 1, steps = 0; i < text.length && steps < reach; i++, steps++) {
      if (text[i] === '\\') i++;
      else if (text[i] === ']') return i + 1;
      else if (text[i] === '}') return -1;
      else if (text[i] === '{') {
        if (!pairs[i]) return -1;
        i = pairs[i] - 1;
      }
    }
    return -1;
  };
  /* Where a closing sign was looked for in vain: none comes after it, so
     no later math can close either. */
  const missing = new Map();
  const math = (at) => {
    let sign;
    let from;
    if (text[at] === '\\' && (text[at + 1] === '(' || text[at + 1] === '[')) {
      sign = text[at + 1] === '(' ? '\\)' : '\\]';
      from = at + 2;
    } else if (text[at] === '$') {
      sign = text[at + 1] === '$' ? '$$' : '$';
      from = at + sign.length;
    } else return -1;
    if (missing.has(sign) && at >= missing.get(sign)) return -1;
    for (let end = from; end < text.length; end++) {
      if (text.startsWith(sign, end)) return end + sign.length;
      if (text[end] === '\\' && sign[0] === '$') end++;
    }
    missing.set(sign, at);
    return -1;
  };
  /* The environments of the text, found in one pass, the first time they
     are asked for: where each \begin stands, where its content starts,
     and where the \end that closes it starts and ends, or -1 for both
     when none does. An environment of the same name inside it is paired
     first, and an escaped backslash begins nothing. */
  let found = null;
  let byPlace = null;
  const environments = () => {
    if (found) return found;
    found = [];
    const open = new Map();
    const token = /\\(begin|end)\s*\{([^{}]{1,32})\}/y;
    for (let i = 0; i < text.length; i++) {
      if (text[i] !== '\\') continue;
      token.lastIndex = i;
      const match = token.exec(text);
      if (!match) {
        i++;
        continue;
      }
      const [whole, kind, name] = match;
      if (kind === 'begin') {
        const entry = { at: i, name, content: i + whole.length, body: -1, after: -1 };
        found.push(entry);
        if (!open.has(name)) open.set(name, []);
        open.get(name).push(entry);
      } else {
        const entry = (open.get(name) || []).pop();
        if (entry) {
          entry.body = i;
          entry.after = i + whole.length;
        }
      }
      i += whole.length - 1;
    }
    byPlace = new Map(found.map((entry) => [entry.at, entry]));
    return found;
  };
  /* Where the environment that \begin opens at at ends, past its \end. */
  const environment = (at) => {
    if (text[at] !== '\\') return -1;
    environments();
    const entry = byPlace.get(at);
    return entry ? entry.after : -1;
  };
  return { close, math, environment, environments };
}

/* Text cut where separator stands outside braces, math and the
   environments inside it, such as a table in a cell. A separator that
   ends on a letter, as \item, is no prefix of a longer command such as
   \itemsep. */
function split(text, separator) {
  const parts = [];
  const whole = (at) => !/[a-zA-Z]$/.test(separator) || !/[a-zA-Z]/.test(text[at + separator.length] || '');
  const { math: mathEnd, environment } = scanner(text);
  let depth = 0;
  let from = 0;
  for (let at = 0; at < text.length; at++) {
    if (depth === 0 && text.startsWith(separator, at) && whole(at)) {
      parts.push(text.slice(from, at));
      at += separator.length - 1;
      from = at + 1;
      continue;
    }
    const math = mathEnd(at);
    const inner = math > 0 ? -1 : environment(at);
    if (math > 0) at = math - 1;
    else if (inner > 0) at = inner - 1;
    else if (text[at] === '\\') at++;
    else if (text[at] === '{') depth++;
    else if (text[at] === '}') depth--;
  }
  parts.push(text.slice(from));
  return parts;
}

const ACCENTS = {
  "'": '́', '`': '̀', '^': '̂', '"': '̈', '~': '̃', '=': '̄', '.': '̇',
  c: '̧', u: '̆', v: '̌', H: '̋', k: '̨', r: '̊',
};
const LETTERS = { oe: 'œ', OE: 'Œ', ae: 'æ', AE: 'Æ', ss: 'ß', o: 'ø', O: 'Ø', aa: 'å', AA: 'Å', l: 'ł', L: 'Ł', i: 'ı', j: 'ȷ' };
const SIGNS = {
  '&': '&', '%': '%', _: '_', '#': '#', '{': '{', '}': '}', $: '\\$', ',': ' ', ';': ' ', ':': ' ', ' ': ' ',
  '!': '', '-': '', '/': '', quad: ' ', qquad: ' ', enspace: ' ', enskip: ' ', thinspace: ' ', ldots: '…', dots: '…', textendash: '–', textemdash: '—',
  og: '« ', fg: ' »', guillemotleft: '«', guillemotright: '»', textdegree: '°', degree: '°', euro: '€',
  texteuro: '€', textrightarrow: '→', textleftarrow: '←', ieme: 'ᵉ', iemes: 'ᵉˢ', ier: 'ᵉʳ', iers: 'ᵉʳˢ', iere: 'ʳᵉ', ieres: 'ʳᵉˢ',
  newline: '\n', '\\': '\n', par: '\n', LaTeX: 'LaTeX', TeX: 'TeX', textasciitilde: '~', textbackslash: '\u0003',
  textasciicircum: '^', textmu: 'µ', textperthousand: '‰', textpertenthousand: '‱', pounds: '£', textsterling: '£',
  textyen: '¥', textcent: '¢', textdollar: '\\$', S: '§', textsection: '§', P: '¶', textparagraph: '¶',
  textquoteleft: '‘', textquoteright: '’', textquotedblleft: '“', textquotedblright: '”', textquotesingle: "'",
  copyright: '©', textcopyright: '©', textregistered: '®', texttrademark: '™', dag: '†', ddag: '‡',
  textdagger: '†', textdaggerdbl: '‡', textbullet: '•', textperiodcentered: '·', textonehalf: '½',
  textonequarter: '¼', textthreequarters: '¾', texttimes: '×', textdiv: '÷', textpm: '±', textminus: '−',
  textcelsius: '°C', textohm: 'Ω', textless: '<', textgreater: '>', textbar: '|', textunderscore: '_',
  textexclamdown: '¡', textquestiondown: '¿', textordfeminine: 'ª', textordmasculine: 'º',
};
/* Commands whose arguments hold no text of the card. */
const DROPPED = new Set(['label', 'ref', 'eqref', 'cite', 'footnote', 'vspace', 'rule', 'includegraphics',
  'cellcolor', 'rowcolor', 'color', 'caption', 'index', 'phantom', 'setlength']);
const MARKS = { textbf: '**', emph: '*', textit: '*', textsl: '*' };
/* How many arguments in braces a command takes, its options in square
   brackets aside. A group after them is text again, as in \emph{a} {b}
   or \color{red}{cat}. A command not listed takes one. */
/* A switch of size or style, and a command of layout, takes nothing
   after it, so that a bracket there is text, as in \small [H+] or
   \centering [H+]. */
const PLAIN_SWITCHES = new Set(['tiny', 'scriptsize', 'footnotesize', 'small', 'normalsize', 'large', 'Large', 'LARGE', 'huge', 'Huge',
  'mdseries', 'upshape', 'slshape', 'scshape', 'rmfamily', 'sffamily', 'ttfamily', 'normalfont',
  'centering', 'raggedright', 'raggedleft', 'noindent', 'indent', 'hfill', 'hfil', 'vfill', 'relax', 'protect', 'leavevmode',
  'strut', 'null', 'smallskip', 'medskip', 'bigskip', 'clearpage', 'newpage']);
const ARITY = { textcolor: 2, colorbox: 2, href: 2, setlength: 2, rule: 2, parbox: 2, raisebox: 2, multicolumn: 3, multirow: 3,
  foreignlanguage: 2, scalebox: 2, fcolorbox: 3, resizebox: 3, rotatebox: 2, hyperlink: 2, hypertarget: 2,
  SI: 2, qty: 2, SIlist: 2, qtylist: 2, SIrange: 3, qtyrange: 3, numrange: 2 };
/* The units of siunitx, as \SI{3}{\mole\per\litre} or \qty{3}{\mole}
   reads 3 mol/L, with their short forms, as \kg. Another unit command is
   kept by its name, so that what is left means what was written. */
const UNITS = {
  metre: 'm', meter: 'm', gram: 'g', kilogram: 'kg', second: 's', mole: 'mol', litre: 'L', liter: 'L',
  kelvin: 'K', celsius: '°C', degreeCelsius: '°C', joule: 'J', pascal: 'Pa', newton: 'N', watt: 'W',
  volt: 'V', ampere: 'A', hertz: 'Hz', coulomb: 'C', ohm: 'Ω', molar: 'M', bar: 'bar', hour: 'h',
  minute: 'min', percent: '%', degree: '°', electronvolt: 'eV', dalton: 'Da', tonne: 't',
  kg: 'kg', g: 'g', mg: 'mg', mol: 'mol', mmol: 'mmol', L: 'L', mL: 'mL', m: 'm', cm: 'cm', mm: 'mm',
  us: 'µs', ug: 'µg', uL: 'µL', uA: 'µA', kohm: 'kΩ', decibel: 'dB',
  km: 'km', s: 's', ms: 'ms', K: 'K', J: 'J', kJ: 'kJ', Pa: 'Pa', kPa: 'kPa', hPa: 'hPa', Hz: 'Hz',
  N: 'N', V: 'V', W: 'W', A: 'A', dm: 'dm', nm: 'nm', um: 'µm', pm: 'pm', l: 'L', ml: 'mL', ul: 'µL',
  umol: 'µmol', arcminute: '′', arcsecond: '″', tesla: 'T', farad: 'F', becquerel: 'Bq', gray: 'Gy',
  sievert: 'Sv', weber: 'Wb', henry: 'H', siemens: 'S', lux: 'lx', lumen: 'lm', candela: 'cd', radian: 'rad',
  steradian: 'sr', katal: 'kat', angstrom: 'Å', day: 'd', hectare: 'ha', astronomicalunit: 'au',
};
const PREFIXES = {
  yocto: 'y', zepto: 'z', atto: 'a', femto: 'f', pico: 'p', nano: 'n', micro: 'µ', milli: 'm', centi: 'c', deci: 'd',
  deca: 'da', deka: 'da', hecto: 'h', kilo: 'k', mega: 'M', giga: 'G', tera: 'T', peta: 'P', exa: 'E', zetta: 'Z', yotta: 'Y',
};
/* Commands of a unit that only change how it is printed. */
const UNIT_LOOKS = new Set(['highlight', 'cancel']);
/* The accents and letters of a unit written out, as entit\'es, which are
   read as in text, but for \l and \L, the litre. */
const escaped = (name) => name.replace(/[\\^\]\-.]/g, '\\$&');
const TEXT_LETTER = new RegExp('\\\\(?:['
  + Object.keys(ACCENTS).filter((name) => !/[a-z]/i.test(name)).map(escaped).join('')
  + '](?:\\{[^{}]*\\}|\\\\[ij](?![a-zA-Z])|[^\\\\{}])|(?:'
  + Object.keys(ACCENTS).filter((name) => /[a-z]/i.test(name)).join('|')
  + ')(?![a-zA-Z])\\s*(?:\\{[^{}]*\\}|[^\\\\{}\\s])|(?:'
  + Object.keys(LETTERS).filter((name) => !Object.hasOwn(UNITS, name)).join('|')
  + ')(?![a-zA-Z]) *)', 'g');
const POWERS = { squared: '²', cubed: '³', square: '²', cubic: '³' };
/* The signs of a number in siunitx, as in \num{9.81 \pm 0.01}, and the
   comparators that may open it, as in \num{\approx 3} or \num{<= 3}. */
const NUMBER_SIGNS = { pm: '±', mp: '∓', times: '×', cdot: '·', approx: '≈', sim: '∼', le: '≤', leq: '≤',
  ge: '≥', geq: '≥', ll: '≪', gg: '≫' };
const COMPARATORS = { '<=': '≤', '>=': '≥', '<<': '≪', '>>': '≫' };

/* A number of siunitx, 6.02e23 or 6.02 \times 10^{23} written 6.02×10²³,
   with its short forms: +- for ±, x for ×, d as well as e for the
   exponent and e3 alone for 10³, an
   uncertainty in brackets before its exponent, as in 1.23(4)e5, and the
   zero of .5 written. */
function quantity(source, chemText, depth) {
  /* siunitx leaves out the spaces typed between digits, as in 3.141 59,
     and sets its own: the number is its digits alone. */
  let text = source.replace(/(?<=\d)(?:\s|\\[,;: ]|~)+(?=\d)/g, '')
    .replace(/\\(pm|mp|times|cdot|approx|sim|leq?|geq?|ll|gg)(?![a-zA-Z])/g, (found, name) => ' ' + NUMBER_SIGNS[name] + ' ')
    .replace(/^\s*(<=|>=|<<|>>)/, (found, sign) => COMPARATORS[sign] + ' ')
    .replace(/\+-|-\+/g, (found) => ' ' + (found === '+-' ? '±' : '∓') + ' ')
    /* A sign that opens a number keeps to it across spaces, as siunitx
       reads \num{- 5} as -5. */
    .replace(/(^\s*|[(<=>≈∼≤≥≪≫×]\s*)([+\-−])\s+(?=[\d.,])/g, '$1$2')
    /* As siunitx prints a number by default, a zero uncertainty, a plus
       sign, the minus of a zero, a decimal mark that ends the digits, the
       zeros that open the digits, the exponent or the uncertainty and a
       zero exponent go, as in \num{12.3(0)}, \num{+345}, \num{-0},
       \num{10.}, \num{007}, \num{1e-05} or \num{444e0}. */
    .replace(/(?<=\d)\s*(?:\(0+\)|±\s*(?:0+(?:[.,]0*)?|[.,]0+)(?![\d.,]))/g, '')
    .replace(/(^|[\s(])(?:\+|[-−](?=(?:0+(?:[.,]0*)?|[.,]0+)(?![\d.,])))(?=[\d.,])/g, '$1')
    .replace(/(?<=\d)[.,](?=\s*[eEdD]|\s*$)/g, '')
    .replace(/(^|[\s(+\-−±×eEdD])0+(?=\d)/g, '$1')
    .replace(/(\d)\s*x\s*(?=\d)/g, '$1 × ')
    .replace(/^\s*(?:([-+−])\s*)?[eEdD]\+?(-?\d+)/, (found, sign, power) => (sign ?? '') + '10^' + power)
    .replace(/([\d)])\s*[eEdD]\+?(-?\d+)/g, (found, digit, power) => digit + (/^-?0+$/.test(power) ? '' : '×10^' + power));
  /* An uncertainty after a sign goes in brackets with its value before
     the exponent, as siunitx prints it: 1.5 \pm 0.2 e3 is (1.5 ± 0.2)×10³. */
  const sign = text.indexOf('±');
  const times = text.lastIndexOf('×');
  if (sign >= 0 && times > sign && /^×\s*10\^/.test(text.slice(times))) {
    const [, comparator, value] = text.slice(0, times).trim().match(/^([<=>≈∼≤≥≪≫]?)([^]*)$/);
    text = (comparator && comparator + ' ') + '(' + value.trim() + ')' + text.slice(times).replace(/^×(?=\s)/, ' ×');
  }
  /* A number that starts with its point has its zero, as siunitx prints it. */
  text = text.replace(/(?=[.,]\d)(?<!\d\s*)/g, '0')
    .replace(/\^\s*(?:\{\s*)?([-+]?\d+)\s*\}?/g, (found, power) => raised('^', power));
  return cardText(text, chemText, depth).replace(/\s+/g, ' ').trim();
}

/* A unit written as it is printed, as m/s^2 or m.s^{-1}, gets its powers
   and its points: m/s², m·s⁻¹. */
function literalUnit(text) {
  return text.replace(/\^\s*(?:\{\s*)?([-+]?\d+)\s*\}?/g, (found, power) => raised('^', power.replace(/^\+/, '')))
    .replace(/(?<=[\p{L}⁰¹²³⁴-⁹⁺⁻])\.(?=\p{L})/gu, '·');
}

/* The power of a unit under the line: per m is m⁻¹, per m² is m⁻², and
   per m⁻² is m², as is a power Unicode cannot raise, per m^(0.5) being
   m^(-0.5). */
const unitPower = (text) => {
  const power = raised('^', text);
  return power === text && text ? '^(' + text + ')' : power;
};
function inverted(power) {
  if (!power) return '⁻¹';
  if (power.startsWith('⁻')) return power.slice(1);
  if (power.startsWith('^(-')) return '^(' + power.slice(3);
  if (power.startsWith('^(')) return '^(-' + power.slice(2);
  return '⁻' + power;
}

function units(written, chemText, depth) {
  if (!written.includes('\\')) return literalUnit(cardText(written, chemText, depth));
  const source = written.replace(TEXT_LETTER, (found) => cardText(found, chemText, depth));
  /* Each unit with its power, and whether a \per or a slash put it under
     the line: \per takes the next unit only. */
  const parts = [];
  let power = '';
  /* A prefix waits for its unit, and goes with it when none follows. */
  let prefix = '';
  let inverse = false;
  /* A slash before a bracket puts every unit inside it under the line,
     as in J/(\mole\kelvin). */
  let under = false;
  const add = (unit) => {
    parts.push({ unit: prefix + unit, power, inverse: inverse || under });
    prefix = '';
    power = '';
    inverse = false;
  };
  const after = (raise) => {
    if (parts.length) parts[parts.length - 1].power = raise;
  };
  /* An argument may hold one group of braces, as in \of{\ce{H2O}}. */
  for (const [, name, argument, literal] of source.matchAll(/\\([a-zA-Z]+)(?:\s*\{((?:[^{}]|\{[^{}]*\})*)\})?|([^\\]+)/g)) {
    if (literal !== undefined) {
      /* Written among the commands, a power or a slash is one, as in
         \metre^{2} or \metre/\second, while a point, a star, a spacing
         or a bracket only sets units apart, as in m\,s^{-2}. */
      for (const [, raise, slash, group, closing, letters] of literal.matchAll(/\^\s*(?:\{\s*)?([-+]?\d+)\s*\}?|(\/)\s*(\()?|(\))|([^\s{}^/.*~,;:!()]+)/g)) {
        if (raise !== undefined) after(unitPower(raise.replace(/^\+/, '')));
        else if (slash && group) under = true;
        else if (slash) inverse = true;
        else if (closing) under = false;
        else if (letters) add(literalUnit(letters));
      }
    } else if (name === 'per') {
      inverse = true;
    } else if (name === 'squared' || name === 'cubed') {
      after(POWERS[name]);
    } else if (name === 'square' || name === 'cubic') {
      power = POWERS[name];
    } else if (name === 'tothe' || name === 'raiseto') {
      const raise = unitPower(argument ?? '');
      if (name === 'tothe') after(raise);
      else power = raise;
    } else if (Object.hasOwn(PREFIXES, name)) {
      prefix += PREFIXES[name];
    } else if (Object.hasOwn(UNITS, name)) {
      add(UNITS[name]);
    } else if (name === 'text' || name === 'mathrm' || name === 'ce') {
      /* A formula of \ce in a unit is written as text, as in \gram\of{\ce{H2O}}. */
      const held = name === 'ce' ? '\\ce{' + (argument ?? '') + '}' : argument ?? '';
      const read = literalUnit(cardText(held, true, depth)).trim();
      if (read) add(read);
    } else if (name === 'of') {
      /* A qualifier goes in brackets after its unit, as mm(Hg). */
      const read = cardText(argument ?? '', true, depth).trim();
      if (read && parts.length) parts[parts.length - 1].unit += '(' + read + ')';
    } else if (!UNIT_LOOKS.has(name)) {
      add(name);
    }
  }
  /* The units under the line follow a slash when they all come after
     the others, as in J/mol/K, and otherwise take their power below
     zero, as in mol⁻¹ or J·mol⁻¹·K, which \joule\per\mole\kelvin is. A
     \per with no unit after it is left out. */
  const above = parts.filter((part) => !part.inverse);
  const slashed = above.length > 0 && parts.findIndex((part) => part.inverse) >= above.length;
  /* Units under the line go in brackets when there are several of them,
     as siunitx sets them: J/(mol·K). */
  const below = (under) => {
    const written = under.map((part) => part.unit + part.power).join('·');
    return under.length > 1 ? '(' + written + ')' : written;
  };
  const out = slashed
    ? above.map((part) => part.unit + part.power).join('·') + '/' + below(parts.slice(above.length))
    : parts.map((part) => part.unit + (part.inverse ? inverted(part.power) : part.power)).join('·');
  /* A dollar is written as a card needs it, so that it opens no formula. */
  return out.replace(/\$/g, '\\$');
}

/* What a siunitx command gives, or null for any other command: \SI{3}{\gram}
   gives 3 g, \SIrange{1}{2}{\metre} 1–2 m, \SIlist{1;2}{\metre} 1 m, 2 m
   and \ang{90} 90°. */
function siunitx(name, args, chemText, depth) {
  const number = (source) => quantity(source, chemText, depth);
  const unit = (source) => units(source, chemText, depth);
  /* An angle's unit sits against its number, as 90°. */
  const withUnit = (value, source) => {
    const written = unit(source);
    return written ? value + (/^[°′″]$/.test(written) ? '' : ' ') + written : value;
  };
  if (name === 'num') return number(args[0]);
  if (name === 'si' || name === 'unit') return unit(args[0]);
  /* A value with its uncertainty goes in brackets before its unit, as
     siunitx prints it: (3 ± 0.1) g. */
  if (name === 'SI' || name === 'qty') {
    const value = number(args[0]);
    if (args.length < 2) return value;
    return withUnit(/[±∓]/.test(value) && !value.startsWith('(') ? '(' + value + ')' : value, args[1]);
  }
  if (name === 'numrange') return number(args[0]) + '–' + number(args[1] ?? '');
  if (name === 'SIrange' || name === 'qtyrange') return withUnit(number(args[0]) + '–' + number(args[1] ?? ''), args[2] ?? '');
  if (name === 'numlist') return args[0].split(';').map(number).join(', ');
  if (name === 'SIlist' || name === 'qtylist') return args[0].split(';').map((value) => withUnit(number(value), args[1] ?? '')).join(', ');
  /* The sign of the degrees is the angle's: zero degrees give it to the
     part after them, as siunitx prints \ang{-0;1;} as -1′, and a zero
     angle has none. */
  if (name === 'ang') {
    const [degrees = '', ...rest] = args[0].split(';');
    const minus = /^\s*[-−]/.test(degrees) && /[1-9]/.test(args[0]);
    const parts = [degrees.replace(/^\s*[-+−]/, ''), ...rest].map((value, i) => (value.trim() ? number(value) + ['°', '′', '″'][i] : ''));
    if (minus && /^0+(?:[.,]0*)?°$/.test(parts[0]) && parts.slice(1).some(Boolean)) parts[0] = '';
    return (minus ? '-' : '') + parts.join('');
  }
  return null;
}
/* Commands with a starred form, which is read as the command: after any
   other command a star is text, as in \textbackslash*. */
const STARRED = new Set(['hspace', 'vspace', 'part', 'chapter', 'section', 'subsection', 'subsubsection',
  'paragraph', 'subparagraph', 'caption', 'cite']);
/* Switches such as {\bf word} mark the rest of their group. */
const SWITCHES = { bf: '**', bfseries: '**', em: '*', it: '*', itshape: '*' };

/* \textsuperscript and \textsubscript as the signs Unicode has for them,
   as in CO₂ or XIXᵉ, or as plain letters where it lacks one, as in 1er. */
function raised(sign, text) {
  const written = typeset(sign + '(' + text + ')');
  return written.includes(sign + '(') ? text : written;
}

/* Text with fn applied outside its math, which is left as written. */
const outsideMath = (text, fn) => segments(text).map((part) => (part.tex === undefined ? fn(part.raw) : part.raw)).join('');
const BOLD_MARK = /(?<!\\)\*\*/g;
const ITALIC_MARK = /(?<![\\*])\*(?![*])/g;
const unmarked = (text) => outsideMath(text, (raw) => raw.replace(/(?<!\\)\*/g, ''));

/* Text whose stars a card would show, as runs it cannot read side by
   side, loses its marks there: \textbf{a}\emph{b} gives ab. A card shows
   the stars written \* and those of the runs it cannot read, so it shows
   more of them than the first alone when a run is left unread. */
const stars = (text) => (text.match(/\*/g) || []).length;

function readable(text) {
  if (!text.includes('*')) return text;
  return outsideMath(text, (raw) => {
    const written = (raw.match(/\\\*/g) || []).length;
    const shown = runs(raw).reduce((count, run) => count + stars(run.text), 0);
    return shown > written ? raw.replace(/(?<!\\)\*/g, '') : raw;
  });
}

/* Where text starts and ends once the spaces around it are left out. */
const edges = (text) => [text.length - text.trimStart().length, text.trimEnd().length];

/* A run of bold or italic as a card writes it, the spaces at its edges
   left outside the stars. A run of the same kind inside it joins it, and
   bold inside italic, which a card cannot write, leaves the italic out. */
function mark(marker, text) {
  const [from, to] = edges(text);
  if (from >= to) return text;
  const inner = text.slice(from, to);
  let marked;
  if (marker === '**') marked = marker + outsideMath(inner, (raw) => raw.replace(BOLD_MARK, '')) + marker;
  else if (/(?<!\\)\*\*/.test(outsideMath(inner, (raw) => raw))) marked = inner;
  else marked = marker + outsideMath(inner, (raw) => raw.replace(ITALIC_MARK, '')) + marker;
  return text.slice(0, from) + marked + text.slice(to);
}

/* The arguments in braces after a command, count of them at most, its
   options in square brackets passed over, and where they end. */
function argumentsAt(text, at, close, count) {
  const args = [];
  let end = at;
  while (args.length < count) {
    let next = end;
    while (/[ \t]/.test(text[next] || '')) next++;
    if (text[next] !== '{' && text[next] !== '[') break;
    const after = close(next);
    if (after < 0) break;
    if (text[next] === '{') args.push(text.slice(next + 1, after - 1));
    end = after;
  }
  return { args, end };
}

/* Math as it goes on the card: LaTeX between dollars with no space
   inside them, as a card reads it, or with chemText a \ce formula alone
   between its dollars as text, when text can write it. */
/* The signs that text mode writes with a command, the others with a
   backslash before them. */
const TEXT_ESCAPES = { '\\': '\\textbackslash{}', '^': '\\textasciicircum{}', '~': '\\textasciitilde{}' };
const textMode = (text) => '\\text{' + text.replace(/[\\%#&_{}$^~]/g, (char) => TEXT_ESCAPES[char] || '\\' + char) + '}';
/* The commands of siunitx, which KaTeX does not know, as their text in
   math: $v = \SI{3}{\metre\per\second}$ is $v = \text{3 m/s}$. An
   argument left open ends the reading, so that nothing is read twice. */
const MEASURE = /^\\(SIrange|qtyrange|numrange|SIlist|qtylist|numlist|SI|si|qty|unit|num|ang)(?![a-zA-Z])/;

function measuresInMath(math, chemText) {
  if (!math.includes('\\')) return math;
  let out = '';
  for (let at = 0; at < math.length;) {
    if (math[at] !== '\\') {
      out += math[at++];
      continue;
    }
    const found = math.slice(at, at + 10).match(MEASURE);
    if (!found) {
      out += math.slice(at, at + 2);
      at += 2;
      continue;
    }
    const name = found[1];
    let next = at + found[0].length;
    const blank = () => {
      while (/\s/.test(math[next] || '')) next++;
    };
    blank();
    if (math[next] === '[') {
      const end = math.indexOf(']', next);
      if (end < 0) return out + math.slice(at);
      next = end + 1;
    }
    const args = [];
    while (args.length < (ARITY[name] || 1)) {
      blank();
      if (math[next] !== '{') break;
      let depth = 0;
      let end = next;
      for (; end < math.length; end++) {
        if (math[end] === '\\') end++;
        else if (math[end] === '{') depth++;
        else if (math[end] === '}' && --depth === 0) break;
      }
      if (end >= math.length) return out + math.slice(at);
      args.push(math.slice(next + 1, end));
      next = end + 1;
    }
    const measure = args.length ? siunitx(name, args, chemText, 1) : null;
    out += measure === null ? math.slice(at, next)
      : textMode(measure.replace(/\\\$/g, '$'));
    at = next;
  }
  return out;
}

/* mhchem reads the math between dollars inside \ce or \pu as it stands,
   as in \ce{$x$ H2O} or \ce{A ->[$h\nu$] B}: a group in braces, which
   reads the same and opens no formula on the card. */
function mhchemMath(text) {
  let out = '';
  let at = 0;
  for (const found of text.matchAll(/\\(?:ce|pu)\s*\{/g)) {
    if (found.index < at) continue;
    let end = found.index + found[0].length;
    for (let depth = 1; end < text.length; end++) {
      if (text[end] === '\\') end++;
      else if (text[end] === '{') depth++;
      else if (text[end] === '}' && --depth === 0) break;
    }
    out += text.slice(at, found.index) + text.slice(found.index, end)
      .replace(/(\{?)(?<!\\)\$([^$]*?)(?<!\\)\$(\}?)/g, (math, open, inner, close) => (open && close ? '' : open) + '{' + inner + '}' + (open && close ? '' : close));
    at = end;
  }
  return out + text.slice(at);
}

function formula(written, chemText) {
  /* Verbatim text set aside is text in a formula, as in $f = \\verb|x|$,
     which is $f = \\text{x}$. */
  const math = written.replace(HELD_SPAN, (span, held) => textMode(release(held)));
  const display = math.startsWith('$$') || math.startsWith('\\[');
  const fence = display ? '$$' : '$';
  /* A dollar inside \(…\) would open a formula of its own on the card:
     it is a dollar sign there. */
  const bare = mhchemMath((display || math.startsWith('\\(') ? math.slice(2, -2) : math.slice(1, -1)).trim())
    .replace(/(?<!\\)\$/g, '\\$');
  /* A control space \  at its end lost its space to the trim: its
     backslash would escape the closing dollar, so it goes too. */
  let inner = bare;
  for (;;) {
    let slashes = 0;
    while (inner[inner.length - 1 - slashes] === '\\') slashes++;
    if (slashes % 2 === 0) break;
    inner = inner.slice(0, -1).trimEnd();
  }
  if (!inner) return '';
  inner = measuresInMath(inner, chemText);
  if (chemText && soleCommand(inner, 'ce')) {
    const found = chemicalFormula(inner);
    if (found && found.text !== null) return found.text;
  }
  return fence + inner + fence;
}

/* A line break of the source is a space, as in TeX, and an empty line a
   new line. Only the spaces around a line break go with it: those at the
   edges of the text part it from what is around. */
function joinLines(source) {
  if (!source.trim()) return source ? ' ' : '';
  const lines = source.split('\n');
  let out = '';
  let blank = false;
  lines.forEach((line, i) => {
    let content = line;
    if (i > 0) content = content.trimStart();
    if (i < lines.length - 1) content = content.trimEnd();
    /* A backslash that ends a line is a control space, as in TeX: fin\
       before an empty line is fin and a new line. */
    if (i < lines.length - 1 && /(?:^|[^\\])(?:\\\\)*\\$/.test(content)) content += ' ';
    if (!content.trim()) {
      if (i > 0) blank = true;
      return;
    }
    if (i > 0 && out) out += blank ? '\\par ' : ' ';
    out += content;
    blank = false;
  });
  return out;
}

const WORD = /[\p{L}\p{N}]/u;

/* A cell or an item written as a card writes it. A line break in the
   source is a space, as in TeX, and \\ or an empty line a new line. */
function cardText(source, chemText, depth = 0) {
  const text = joinLines(source);
  const { close, math: mathEnd } = scanner(text);
  const deep = depth >= MAX_NESTING;
  /* Bold or italic inside a word would show its stars, since a card marks
     whole words only: it stays plain there. The closing stars of a run
     wait for what comes next, so that a run of the same kind right after
     joins it. */
  const parts = [];
  let pending = '';
  let last = '';
  /* The opening stars of the run whose closing stars wait, opener of them
     at the start of parts[opened]: a run that turns out to touch a word or
     a run of another kind loses its marks, and only its own. */
  let opened = -1;
  let opener = 0;
  let quoted = false;
  const unmark = () => {
    if (opened >= 0) parts[opened] = parts[opened].slice(opener);
    pending = '';
    opened = -1;
  };
  const put = (piece) => {
    if (!piece) return;
    if (pending && WORD.test(piece[0])) unmark();
    if (pending) parts.push(pending);
    pending = '';
    opened = -1;
    parts.push(piece);
    last = piece[piece.length - 1];
  };
  /* The spaces at the edges of a piece stand outside its runs, between
     them and the words around. */
  const emit = (piece, at) => {
    const [from, to] = edges(piece);
    if (from >= to) {
      put(piece);
      return;
    }
    put(piece.slice(0, from));
    const core = piece.slice(from, to);
    const after = piece.slice(to);
    const lead = (core.match(/^\*+/) || [''])[0];
    let tail = 0;
    while (core[core.length - 1 - tail] === '*' && core[core.length - 2 - tail] !== '\\') tail++;
    if (!lead && !tail) put(core);
    else if ((!pending && WORD.test(last)) || (!after && WORD.test(text[at] || '')) || hasMath(core)) {
      /* A card marks neither part of a word nor a run around a formula. */
      put(unmarked(core));
    } else if (pending && lead && pending !== lead) {
      /* Runs of two kinds side by side, as **a***b*, are read by no card. */
      unmark();
      put(unmarked(core));
    } else {
      const joined = lead && tail && pending === lead;
      const inner = core.slice(joined ? lead.length : 0, tail ? core.length - tail : core.length);
      if (joined) parts.push(inner);
      else {
        put(inner);
        opened = tail ? parts.length - 1 : -1;
        opener = lead.length;
      }
      pending = tail ? core.slice(core.length - tail) : '';
      last = '*';
    }
    put(after);
  };
  for (let at = 0; at < text.length;) {
    const math = mathEnd(at);
    if (math > 0) {
      put(formula(text.slice(at, math), chemText));
      at = math;
      continue;
    }
    const char = text[at];
    /* Verbatim text set aside reads as it was written. */
    if (char === VERBATIM) {
      const stop = text.indexOf(VERBATIM_END, at + 1);
      const end = stop < 0 ? text.length : stop;
      put(verbatimText(text.slice(at + 1, end)));
      at = end + 1;
      continue;
    }
    if (char === '\\') {
      const name = (text.slice(at + 1).match(/^[a-zA-Z]+/) || [text[at + 1] || ''])[0];
      const begin = at;
      at += 1 + name.length;
      if (STARRED.has(name) && text[at] === '*') at++;
      if (name.length === 1 && Object.hasOwn(ACCENTS, name)) {
        /* An accent takes its letter past the spaces, as TeX takes an
           argument, so caf\' e is café. */
        while (text[at] === ' ') at++;
        let letter = text[at] || '';
        if (letter === '{') {
          const end = close(at);
          letter = end < 0 ? '' : text.slice(at + 1, end - 1).trim();
          at = end < 0 ? text.length : end;
        } else if (letter === '\\' && /^\\[ij](?![a-zA-Z])/.test(text.slice(at))) {
          /* \i and \j are control words: the spaces after them go, as
             in na\"\i ve, read naïve. */
          letter = text[at + 1];
          at += 2;
          while (text[at] === ' ') at++;
        } else if (letter === '\\' && Object.hasOwn(LETTERS, text.slice(at + 1).match(/^[a-zA-Z]*/)[0])) {
          /* A letter written as a command takes the accent too, as \'\o. */
          const command = text.slice(at + 1).match(/^[a-zA-Z]*/)[0];
          letter = LETTERS[command];
          at += 1 + command.length;
          while (text[at] === ' ') at++;
        } else at++;
        /* With nothing to sit on, as in \~{} or \^{}, an accent is the sign
           itself, the way LaTeX writes a tilde or a caret in text. */
        if (!letter) put(/[~^'`"]/.test(name) ? name : '');
        else put((letter.replace(HELD_SPAN, (span, held) => verbatimText(held)).replace(/^\\([a-zA-Z]+)$/, (found, command) => (command === 'i' || command === 'j' ? command : LETTERS[command] ?? found)) + ACCENTS[name]).normalize('NFC'));
        continue;
      }
      if (Object.hasOwn(LETTERS, name) || Object.hasOwn(SIGNS, name)) {
        put(Object.hasOwn(LETTERS, name) ? LETTERS[name] : SIGNS[name]);
        if (text.startsWith('{}', at)) at += 2;
        /* As in TeX, the spaces after a command's name go with it, as in
           25~\textdegree C, read 25 °C. */
        else if (/[a-zA-Z]/.test(name)) while (text[at] === ' ') at++;
        if (name === '\\' && text[at] === '*') at++;
        /* A line break takes its option past spaces, as LaTeX does, as in
           ligne 1 \\ [2pt] ligne 2. */
        if (name === '\\') {
          let option = at;
          while (text[option] === ' ') option++;
          if (text[option] === '[') at = Math.max(option, close(option));
        }
        continue;
      }
      if (Object.hasOwn(SWITCHES, name)) {
        put('\u0001' + SWITCHES[name] + '\u0002');
        /* As in TeX, the spaces after a command's name go with it. */
        while (text[at] === ' ' || text[at] === '\t') at++;
        continue;
      }
      if (deep) continue;
      /* A list or a table inside a cell or an item gives its text, an
         entry or a row on each line. */
      if (name === 'begin' || name === 'end') {
        const environment = text.slice(at, at + 48).match(/^\s*\{([^{}]{1,32})\}/);
        if (environment) {
          at += environment[0].length;
          if (name === 'begin') at = skipArguments(text, at, environment[1], close);
        }
        put('\n');
        continue;
      }
      if (name === 'item') {
        put('\n');
        while (text[at] === ' ') at++;
        const end = text[at] === '[' ? close(at, LABEL_REACH) : -1;
        if (end > 0) {
          emit(cardText(text.slice(at + 1, end - 1), chemText, depth + 1), end);
          put(' ');
          at = end;
        }
        continue;
      }
      const { args, end } = argumentsAt(text, at, close, PLAIN_SWITCHES.has(name) ? 0 : ARITY[name] || 1);
      at = end;
      /* A molecule, a reaction or a quantity written in the text stays
         LaTeX, or a formula of \ce becomes text when asked. */
      if (name === 'ce' || name === 'pu' || name === 'chemfig') {
        if (args.length) put(formula('$' + text.slice(begin, end) + '$', chemText));
        continue;
      }
      /* A space of some width is a space, as \quad is: one taken away or
         of no width, as \hspace{-1em} or \hspace{0pt}, is none. */
      if (name === 'hspace' && args.length) {
        if (!/^(?:-|[0.]+[a-z]*$)/.test(args[0].replace(/\s+/g, ''))) put(' ');
        continue;
      }
      if (DROPPED.has(name) || !args.length) continue;
      const measure = siunitx(name, args, chemText, depth + 1);
      if (measure !== null) {
        emit(measure, at);
        continue;
      }
      /* An address is written as it stands, its tildes included, and
         with the escapes hyperref reads, as \url{a.b/\#x}. */
      if (name === 'url') {
        put(args[0].replace(/\\([%#&_~$])/g, '$1').replace(/[*$]/g, '\\$&'));
        continue;
      }
      /* The last argument is the text, as in \textcolor{red}{word} or
         \multicolumn{2}{c}{word}. */
      const inner = cardText(args[args.length - 1], chemText, depth + 1);
      if (Object.hasOwn(MARKS, name)) emit(mark(MARKS[name], inner), at);
      else if (name === 'textsuperscript') put(raised('^', inner));
      else if (name === 'textsubscript') put(raised('_', inner));
      else emit(inner, at);
      continue;
    }
    if (char === '{') {
      const end = deep ? -1 : close(at);
      if (end < 0) {
        at++;
        continue;
      }
      const inner = text.slice(at + 1, end - 1);
      at = end;
      emit(switched(cardText(inner, chemText, depth + 1)), at);
      continue;
    }
    const dashes = text.slice(at).match(/^-{2,3}/);
    if (dashes) {
      put(dashes[0].length === 3 ? '—' : '–');
      at += dashes[0].length;
      continue;
    }
    if (text.startsWith('``', at) || text.startsWith("''", at)) {
      put(text[at] === '`' ? '“' : '”');
      at += 2;
      continue;
    }
    /* A single backquote opens a quote as in TeX, `chien' as ‘chien’, and
       the straight quote after it closes it, while another one stays an
       apostrophe. */
    if (char === '`' || (char === "'" && quoted)) {
      put(char === '`' ? '‘' : '’');
      quoted = char === '`';
      at++;
      continue;
    }
    /* A dollar that opens no formula is a dollar sign, written \$ on a
       card. */
    put(char === '~' ? ' ' : char === '*' ? '\\*' : char === '$' ? '\\$' : char === '}' ? '' : char);
    at++;
  }
  if (pending) parts.push(pending);
  /* Only the whole cell loses the spaces at its edges: inside it they
     part a group from the words around. */
  /* Verbatim text that a command took as it stands, as \url does, reads
     as written too. */
  const written = switched(parts.join('').replace(HELD_SPAN, (span, held) => verbatimText(held))).replace(/[ \t]+/g, ' ').replace(/ ?\n ?/g, '\n').replace(/\n{2,}/g, '\n');
  /* Marks taken off by readable() may leave a digit right after a
     formula, so the spaces go in again after it. */
  return depth ? written : apart(readable(apart(backslashes(written.trim()))));
}

/* A backslash written \textbackslash would escape the star, the dollar
   or the pipe after it, which a card reads as signs of its own: an
   invisible space keeps them apart. It waits as \u0003 until the cell is
   written, since what comes after it is only known then. */
const backslashes = (text) => text.replace(/\u0003([*$|]?)/g, (found, next) => (next ? '\\\u200b' + next : '\\'));

/* A digit right after the closing dollar of a formula would keep the
   dollar from closing: a space sets them apart. Every dollar of a cell
   opens or closes a formula, a dollar sign being written \$, so the
   fences pair up as they come, wherever a group put them. */
function apart(text) {
  let out = '';
  let open = '';
  for (let at = 0; at < text.length; at++) {
    const char = text[at];
    /* As a card reads them: out of a formula only \$ is escaped, inside
       one a backslash takes any sign after it. */
    if (char === '\\' && (open || text[at + 1] === '$')) {
      out += text.slice(at, at + 2);
      at++;
    } else if (char !== '$') out += char;
    else if (!open) {
      open = text[at + 1] === '$' ? '$$' : '$';
      out += open;
      at += open.length - 1;
    } else if (!text.startsWith(open, at)) out += char;
    else {
      out += open;
      at += open.length - 1;
      open = '';
      if (/\d/.test(text[at + 1] || '')) out += ' ';
    }
  }
  return out;
}

/* What follows a switch in its group, marked as it says, the last switch
   first so that it lands inside the one before. A group seldom holds more
   than two: past SWITCH_LIMIT the others are dropped. */
const SWITCH_LIMIT = 4;

function switched(text) {
  let count = 0;
  let out = text.replace(/\u0001\*+\u0002/g, (found) => (++count > SWITCH_LIMIT ? '' : found));
  for (const found of [...out.matchAll(/\u0001(\*+)\u0002/g)].reverse()) {
    out = out.slice(0, found.index) + mark(found[1], out.slice(found.index + found[0].length));
  }
  return out;
}

/* The arguments after \begin{name} that hold no rows: the position and
   the columns of a table, and its width first for those that have one,
   and the options and arguments of a list, a float or a box, as in
   \begin{itemize}[nosep] or \begin{minipage}{5cm}. */
const ENVIRONMENT_ARGUMENTS = { itemize: 0, enumerate: 0, description: 0, figure: 0, table: 0, minipage: 1, multicols: 1, otherlanguage: 1 };
function skipArguments(text, at, name, close) {
  const table = TABLES.includes(name);
  const plain = name.replace(/\*$/, '');
  if (!table && !Object.hasOwn(ENVIRONMENT_ARGUMENTS, plain)) return at;
  const wanted = table ? (name === 'tabular' || name === 'longtable' ? 1 : 2) : ENVIRONMENT_ARGUMENTS[plain];
  let next = at;
  let options = 0;
  for (let taken = 0; ;) {
    while (/\s/.test(text[next] || '')) next++;
    const char = text[next];
    /* The options of a list, a float or a box come before its arguments,
       one for a list or a float, so that a bracket after them is text,
       as in \begin{minipage}{5cm}[H+], and so is one that does not close. */
    const option = char === '[' && (table ? taken < wanted : taken === 0 && (wanted > 0 || options === 0));
    if (char === '{' ? taken >= wanted : !option) break;
    const end = close(next);
    if (end < 0) return table || char === '{' ? text.length : next;
    if (char === '{') taken++;
    else options++;
    next = end;
  }
  return next;
}

/* Rules between rows draw nothing on a card, with their width, as in
   \midrule[0.5pt], and the columns they cross, as in
   \cmidrule[1pt](lr){1-2}, \hhline{|=|=|} or \Xhline{2pt}. Their
   arguments are short, so every part of the pattern is bounded, and none
   can be retried over a long run of spaces. */
const GAP = '[ \\t]{0,8}';
const WIDTH = GAP + '(?:\\[[^\\]\\n]{0,32}\\])?';
const COLUMNS = GAP + '\\{[^}\\n]{0,32}\\}';
const RULES = new RegExp([
  '\\\\(?:hline|endhead|endfirsthead|endfoot|endlastfoot|hdashline|morecmidrules)(?![a-zA-Z])',
  '\\\\(?:toprule|midrule|bottomrule|addlinespace)(?![a-zA-Z])' + WIDTH,
  '\\\\(?:cmidrule|cline)(?![a-zA-Z])' + WIDTH + GAP + '(?:\\([^)\\n]{0,16}\\))?' + WIDTH + COLUMNS,
  '\\\\specialrule(?:' + COLUMNS + '){3}',
  '\\\\arrayrulecolor(?![a-zA-Z])' + WIDTH + COLUMNS,
  '\\\\(?:hhline|Xhline|cdashline)(?![a-zA-Z])' + WIDTH + COLUMNS,
].join('|'), 'g');

/* A \midrule under the first row, or a first row all in bold, makes it
   a header. */
function tableRows(body, chemText) {
  const rows = [];
  let header = false;
  /* A longtable gives the rows it repeats at the top and the foot of its
     pages before \endfirsthead, \endhead, \endfoot or \endlastfoot: its
     cards are the rows after the last of them, with no header. */
  let start = 0;
  for (const found of body.matchAll(/\\(?:endfirsthead|endhead|endfoot|endlastfoot)(?![a-zA-Z])/g)) {
    start = found.index + found[0].length;
  }
  split(body.slice(start).replace(/\\tabularnewline(?![a-zA-Z])/g, '\\\\'), '\\\\').forEach((line, i) => {
    /* What \\ takes after it: a star, which keeps the rows on one page,
       and the space it adds under the row. The first row follows no \\,
       so a bracket or a star there is its own, as in [H+]. */
    const content = i ? line.replace(/^\s*\*?\s*(?:\[[^\]]*\])?/, '') : line;
    if (rows.length === 1 && /^\s*\\midrule/.test(content)) header = true;
    const cells = split(content.replace(RULES, ' '), '&').map((cell) => cardText(cell, chemText));
    if (cells.some(Boolean)) rows.push(cells);
  });
  if (start) return { rows, header: false };
  if (rows.length > 1 && rows[0].every((cell) => !cell || /^\*\*[^*]+\*\*$/.test(cell))) header = true;
  return { rows, header };
}

function descriptionRows(body, chemText) {
  const rows = [];
  for (const part of split(body, '\\item').slice(1)) {
    const at = part.search(/\S/);
    if (at < 0 || part[at] !== '[') continue;
    const end = scanner(part).close(at, LABEL_REACH);
    if (end < 0) continue;
    rows.push([cardText(part.slice(at + 1, end - 1), chemText), cardText(part.slice(end), chemText)]);
  }
  return { rows, header: false };
}

/* The tables and description lists of a document, in their order, as
   { rows, header }, header saying that the first row names the columns.
   options.chemText writes \ce formulas as text when it can. */
export function texBlocks(source, options = {}) {
  const text = uncomment(String(source).replace(/\r\n?/g, '\n').replace(/[\uE010\uE011]/g, ''));
  const out = [];
  const { close, environments } = scanner(text);
  let done = 0;
  for (const { at, name, content, body, after } of environments()) {
    if (at < done || (!TABLES.includes(name) && name !== 'description')) continue;
    const start = skipArguments(text, content, name, close);
    /* An environment that never ends runs to the end of the document,
       and the environments inside one are read with it. */
    const end = body < 0 ? text.length : body;
    const inner = text.slice(start, Math.max(start, end));
    out.push(TABLES.includes(name) ? tableRows(inner, options.chemText) : descriptionRows(inner, options.chemText));
    done = after < 0 ? text.length : after;
  }
  return out;
}
