/* Card text as it is shown: its tables, its line breaks, its bold and
   italic and its LaTeX, drawn by KaTeX. KaTeX is fetched from vendor/katex the first time a
   card holds some, and until it is there, or if it cannot be loaded, each
   formula shows written on one line. A molecule written with \chemfig is
   drawn here, without KaTeX. */

import { el, svg } from './dom.js';
import { segments, plain, blocks, runs } from './text.js';
import { layout, chemfigCode, ATOM_SEP, DOUBLE_SEP, CRAM_WIDTH } from './chemfig.js';

const BASE = new URL('../vendor/katex/', import.meta.url);
let katex = null;
let loading = null;
const waiting = new Set();
/* How long a failure to load it stands before a formula tries again, so
   that a preview does not ask for it at every key. */
const RETRY_MS = 5000;

function script(file) {
  return new Promise((resolve, reject) => {
    const node = document.createElement('script');
    node.src = new URL(file, BASE).href;
    node.onload = resolve;
    node.onerror = (error) => {
      node.remove();
      reject(error);
    };
    document.head.appendChild(node);
  });
}

/* Resolves once KaTeX is ready, or with null when it could not be loaded,
   which a later formula tries again. Formulas drawn as text meanwhile are
   drawn again. */
export function mathReady() {
  if (!loading) {
    const sheet = document.createElement('link');
    sheet.rel = 'stylesheet';
    sheet.href = new URL('katex.min.css', BASE).href;
    document.head.appendChild(sheet);
    loading = script('katex.min.js')
      .then(() => script('contrib/mhchem.min.js'))
      .then(() => {
        katex = window.katex;
        return katex;
      }, () => null)
      .then((found) => {
        if (found) for (const job of waiting) draw(job);
        else {
          sheet.remove();
          setTimeout(() => { loading = null; }, RETRY_MS);
        }
        waiting.clear();
        return found;
      });
  }
  return loading;
}

/* KaTeX shows a mistake in the LaTeX in red rather than failing, and runs
   no command that could reach a link, a picture or the page. */
function draw({ node, tex, display, raw }) {
  try {
    katex.render(tex, node, { displayMode: display, throwOnError: false, strict: 'ignore' });
  } catch {
    node.textContent = plain(raw);
  }
}

/* A molecule as a picture that scales with the text around it: an em is
   UNIT of its units. Bonds and atoms take the colour of the text, so the
   dark theme needs nothing of its own. */
const UNIT = 20;
const STROKE = 0.06;
/* A dashed wedge has a dash every DASH_STEP em, and no more than
   MAX_DASHES: a hook may join atoms far apart, and its dashes then spread
   out rather than fill the page with lines. */
const DASH_STEP = 0.3;
const MAX_DASHES = 12;

function molecule({ tex, display, raw }) {
  const drawn = layout(tex);
  if (drawn.error) {
    return el('span', { class: 'math math-error', title: drawn.error }, raw);
  }
  const shapes = [];
  const box = { left: Infinity, right: -Infinity, top: Infinity, bottom: -Infinity };
  const reach = (x, y, margin = 0) => {
    box.left = Math.min(box.left, x - margin);
    box.right = Math.max(box.right, x + margin);
    box.top = Math.min(box.top, -y - margin);
    box.bottom = Math.max(box.bottom, -y + margin);
  };
  const line = (x1, y1, x2, y2) => {
    reach(x1, y1, STROKE);
    reach(x2, y2, STROKE);
    shapes.push(svg('line', { x1: x1 * UNIT, y1: -y1 * UNIT, x2: x2 * UNIT, y2: -y2 * UNIT }));
  };
  const polygon = (points, filled) => {
    for (const [x, y] of points) reach(x, y, STROKE);
    shapes.push(svg('polygon', {
      points: points.map(([x, y]) => x * UNIT + ',' + -y * UNIT).join(' '),
      class: filled ? 'filled' : null,
    }));
  };
  for (const bond of drawn.lines) {
    const { x1, y1, x2, y2, kind, shift } = bond;
    const length = Math.hypot(x2 - x1, y2 - y1);
    /* The left of the bond, as it is drawn. */
    const nx = -(y2 - y1) / length;
    const ny = (x2 - x1) / length;
    const along = (offset, trim = 0) => {
      const tx = ((x2 - x1) / length) * trim;
      const ty = ((y2 - y1) / length) * trim;
      line(x1 + nx * offset + tx, y1 + ny * offset + ty, x2 + nx * offset - tx, y2 + ny * offset - ty);
    };
    if (kind === '-') along(0);
    else if (kind === '=' && !shift) {
      along(DOUBLE_SEP / 2);
      along(-DOUBLE_SEP / 2);
    } else if (kind === '=') {
      /* A double bond shifted to one side, as in a ring: its second line
         is shorter, so that it stays inside. */
      along(0);
      along(DOUBLE_SEP * shift, bond.ring ? Math.min(0.3, length / 6) : 0);
    } else if (kind === '~') {
      along(0);
      along(DOUBLE_SEP);
      along(-DOUBLE_SEP);
    } else {
      /* A Cram bond widens from its tip to its base, at the end it points
         to: > to the arrival atom, < to the departure atom. */
      const towards = kind[0] === '>';
      const [tx, ty, bx, by] = towards ? [x1, y1, x2, y2] : [x2, y2, x1, y1];
      const half = CRAM_WIDTH / 2;
      if (kind.length === 1 || kind[1] === '|') {
        polygon([[tx, ty], [bx + nx * half, by + ny * half], [bx - nx * half, by - ny * half]], kind.length === 1);
      } else {
        const dashes = Math.min(MAX_DASHES, Math.max(2, Math.round(length / DASH_STEP)));
        for (let i = 1; i <= dashes; i++) {
          const k = i / dashes;
          const cx = tx + (bx - tx) * k;
          const cy = ty + (by - ty) * k;
          line(cx + nx * half * k, cy + ny * half * k, cx - nx * half * k, cy - ny * half * k);
        }
      }
    }
  }
  /* An arc runs from its first angle to its second, as in TikZ:
     counterclockwise when the second is the larger, clockwise otherwise,
     so [330,30] goes the long way round. */
  for (const circle of drawn.circles) {
    reach(circle.x, circle.y, circle.r + STROKE);
    const turn = circle.to - circle.from;
    if (Math.abs(turn) >= 360) {
      shapes.push(svg('circle', { cx: circle.x * UNIT, cy: -circle.y * UNIT, r: circle.r * UNIT }));
    } else if (turn) {
      const point = (angle) => [
        (circle.x + circle.r * Math.cos((angle * Math.PI) / 180)) * UNIT,
        -(circle.y + circle.r * Math.sin((angle * Math.PI) / 180)) * UNIT,
      ];
      const [sx, sy] = point(circle.from);
      const [ex, ey] = point(circle.to);
      const large = Math.abs(turn) > 180 ? 1 : 0;
      const clockwise = turn < 0 ? 1 : 0;
      shapes.push(svg('path', { d: `M${sx} ${sy}A${circle.r * UNIT} ${circle.r * UNIT} 0 ${large} ${clockwise} ${ex} ${ey}` }));
    }
  }
  for (const atom of drawn.atoms) {
    reach(atom.x - atom.w / 2, atom.y + 0.5);
    reach(atom.x + atom.w / 2, atom.y - 0.5);
    /* An atom that reads as nothing, as \phantom{X}, takes its room but
       is not drawn. */
    const label = plain('$' + atom.raw + '$');
    if (label) shapes.push(svg('text', { x: atom.x * UNIT, y: (-atom.y + 0.35) * UNIT }, label));
  }
  if (!shapes.length) reach(0, 0, ATOM_SEP / 4);
  const pad = 0.15;
  const left = box.left - pad;
  const top = box.top - pad;
  const wide = box.right - box.left + 2 * pad;
  const high = box.bottom - box.top + 2 * pad;
  const round = (value) => Math.round(value * 1000) / 1000;
  return svg('svg', {
    class: display ? 'chemfig chemfig-display' : 'chemfig',
    viewBox: [left, top, wide, high].map((value) => round(value * UNIT)).join(' '),
    width: round(wide) + 'em', height: round(high) + 'em',
    role: 'img', 'aria-label': plain(raw),
    'stroke-width': STROKE * UNIT, 'font-size': UNIT,
  }, shapes);
}

/* Text with its line breaks. */
function lines(text) {
  return text.split('\n').flatMap((line, i) => (i ? [document.createElement('br'), line] : [line]));
}

/* Text with its line breaks, in bold or in italic where it is marked so. */
function styled(text) {
  return runs(text).flatMap((run) => {
    const slanted = run.italic ? [el('em', {}, lines(run.text))] : lines(run.text);
    return run.bold ? [el('strong', {}, slanted)] : slanted;
  });
}

/* Text with its line breaks, its bold and italic and its LaTeX drawn. */
function inline(text) {
  return segments(text).flatMap((part) => {
    if (part.tex === undefined) return styled(part.text);
    if (chemfigCode(part.tex)) return molecule(part);
    const job = { node: document.createElement('span'), ...part };
    job.node.className = 'math';
    if (katex) draw(job);
    else {
      job.node.textContent = plain(part.raw);
      waiting.add(job);
      mathReady();
    }
    return job.node;
  });
}

/* A table written on a card. A header left empty is no header at all. */
function table({ head, align, rows }) {
  const cell = (tag, text, i) => el(tag, { style: align[i] ? { textAlign: align[i] } : null }, inline(text));
  return el('span', { class: 'card-table-wrap' },
    el('table', { class: 'card-table' },
      head.some(Boolean) ? el('thead', {}, el('tr', {}, head.map((text, i) => cell('th', text, i)))) : null,
      el('tbody', {}, rows.map((row) => el('tr', {}, row.map((text, i) => cell('td', text, i)))))));
}

/* Text with its tables, its line breaks and its LaTeX drawn, as nodes for
   el(). */
export function richText(text) {
  return blocks(text).flatMap((block) => (block.table ? table(block.table) : inline(block.text)));
}
