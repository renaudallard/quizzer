/* Molecules written as the chemfig package writes them, as in
   \chemfig{H-C(-[2]H)(-[6]H)-H}, laid out the way chemfig lays them out:
   atoms and groups of atoms joined by bonds, branches in brackets, rings,
   and hooks that join distant atoms. Nothing here touches the page: the
   layout is drawn by math.js and read on one line by text.js.

   Lengths are in em. Angles are in degrees, counterclockwise from the
   horizontal, with y going up. */

/* chemfig's defaults: the distance between the centres of two atoms, the
   gap left between an atom and its bond, the space between the lines of a
   double bond, the base of a Cram wedge and the angle step of [1]. */
export const ATOM_SEP = 3;
export const BOND_OFFSET = 0.2;
export const DOUBLE_SEP = 0.2;
export const CRAM_WIDTH = 0.65;
const ANGLE_STEP = 45;
const CYCLE_RADIUS = 0.75;

/* A card is no place for a molecule without end, and a hostile backup
   could hold one: these bound the work and the size of a drawing. */
const MAX_SOURCE = 4000;
const MAX_ATOMS = 400;
const MAX_DEPTH = 32;
const MIN_SIDES = 3;
const MAX_SIDES = 20;
const MAX_COEFF = 5;

/* The bonds, in the order chemfig numbers them for a hook: 1 single,
   2 double, 3 triple, then the Cram wedges, plain, dashed and hollow. */
const BONDS = ['-', '=', '~', '>', '<', '>:', '<:', '>|', '<|'];
const ORDERS = { '-': 1, '=': 2, '~': 3 };

/* Commands an atom may hold: the ones read as a sign or as their text. */
const ATOM_COMMANDS = new Set(['phantom', 'oplus', 'ominus', 'mathrm', 'text', 'textrm', 'mathbf', 'mathit',
  'cdot', 'alpha', 'beta', 'gamma', 'delta', 'epsilon', 'varepsilon', 'zeta', 'eta', 'theta', 'vartheta',
  'iota', 'kappa', 'lambda', 'mu', 'nu', 'xi', 'omicron', 'pi', 'varpi', 'rho', 'varrho', 'sigma', 'varsigma',
  'tau', 'upsilon', 'phi', 'varphi', 'chi', 'psi', 'omega', 'Gamma', 'Delta', 'Theta', 'Lambda', 'Xi', 'Pi',
  'Sigma', 'Upsilon', 'Phi', 'Psi', 'Omega']);

const rad = (degrees) => (degrees * Math.PI) / 180;
const dir = (angle) => ({ x: Math.cos(rad(angle)), y: Math.sin(rad(angle)) });

/* A bond going right, between -90° and 90° excluded, leaves from the last
   atom of its group and reaches the first atom of the next one; any other
   bond leaves from the first and reaches the last. */
const rightward = (angle) => Math.cos(rad(angle)) > 1e-9;

/* What \phantom hides, a group inside it included, as \phantom{CH_{3}}. */
const PHANTOM = /\\phantom\{((?:[^{}]|\{[^{}]*\})*)\}/g;
/* An index after an underscore, a group in braces or a sign. */
const INDEX = /_(\{(?:[^{}]|\{[^{}]*\})*\}|[^{])/g;

/* An atom's width, guessed from its letters, since the layout is made
   before anything is drawn: capitals are wider than small letters, and
   what follows ^ or _ is smaller. */
function width(raw) {
  const text = raw.replace(PHANTOM, '$1').replace(/\\(?:mathrm|text|textrm|mathbf|mathit)/g, '')
    .replace(/\\[a-zA-Z]+/g, 'x').replace(/[{}\s|]/g, '');
  let size = 0;
  let small = false;
  for (const char of text) {
    if (char === '^' || char === '_') {
      small = true;
      continue;
    }
    const glyph = /[A-Z]/.test(char) ? 0.72 : /[()[\]]/.test(char) ? 0.35 : 0.55;
    size += small ? glyph * 0.7 : glyph;
    small = false;
  }
  return size;
}

/* Reads a molecule. Returns { atoms, bonds, circles } or throws an Error
   saying what is wrong with the code. */
function parse(code, step) {
  const nodes = [];
  let atomCount = 0;
  const bonds = [];
  const circles = [];
  const hooks = new Map();
  let at = 0;

  const fail = (message) => { throw new Error(message + ' (' + at + ')'); };
  const spaces = () => { while (/\s/.test(code[at] || '')) at++; };

  /* What sits between the braces that open at at, which then moves past
     them, braces nested inside included. */
  function braces() {
    const begin = at + 1;
    for (let depth = 0; at < code.length; at++) {
      if (code[at] === '\\') at++;
      else if (code[at] === '{') depth++;
      else if (code[at] === '}' && --depth === 0) {
        at++;
        return code.slice(begin, at - 1);
      }
    }
    return fail('unclosed {');
  }

  /* The same for square brackets, whose braces may hold a ]. */
  function squares() {
    const begin = at + 1;
    for (let depth = 0, i = begin; i < code.length; i++) {
      if (code[i] === '\\') i++;
      else if (code[i] === '{') depth++;
      else if (code[i] === '}') depth--;
      else if (code[i] === ']' && depth === 0) {
        at = i + 1;
        return code.slice(begin, i);
      }
    }
    return fail('unclosed [');
  }

  /* Fields split on the commas outside braces. */
  function fields(text) {
    const out = [''];
    let depth = 0;
    for (const char of text) {
      if (char === '{') depth++;
      if (char === '}') depth--;
      if (char === ',' && depth === 0) out.push('');
      else out[out.length - 1] += char;
    }
    return out.map((field) => field.trim());
  }

  /* @{name} marks an atom or a bond for arrows drawn elsewhere: there is
     nothing to draw for it here. */
  function skipName() {
    while (code[at] === '@' && code[at + 1] === '{') {
      at++;
      braces();
      spaces();
    }
  }

  /* A group of atoms, cut into atoms where a capital or | starts one, as
     chemfig does. What follows ^ or _ and what sits between braces stays
     with its atom. */
  function group() {
    const atoms = [];
    let current = '';
    /* Every command of an atom must be one drawn as text, in braces too,
       as in {\lewis{2:,X}}. */
    const take = (text) => {
      for (const [, name] of text.matchAll(/\\([a-zA-Z]+|[^]?)/g)) {
        if (/^[a-zA-Z]/.test(name) && !ATOM_COMMANDS.has(name)) fail('\\' + name + ' is not supported');
      }
      current += text;
    };
    const cut = () => {
      if (current) atoms.push(current);
      current = '';
    };
    while (at < code.length) {
      const char = code[at];
      if (/\s/.test(char)) { at++; continue; }
      if ('-=~<>()*?@!'.includes(char)) break;
      if (char === '|') { cut(); at++; continue; }
      if (/[A-Z]/.test(char)) cut();
      if (char === '{') {
        const start = at;
        braces();
        take(code.slice(start, at));
      } else if (char === '\\') {
        const name = (code.slice(at + 1).match(/^[a-zA-Z]+/) || [code[at + 1] || ''])[0];
        take(code.slice(at, at + 1 + name.length));
        at += 1 + name.length;
        /* A space ends a command word, which an empty group keeps ending,
           so that \cdot x is no \cdotx. */
        let next = at;
        while (/\s/.test(code[next] || '')) next++;
        if (/^[a-zA-Z]/.test(name) && next > at && /[a-z]/.test(code[next] || '')) {
          current += '{}';
          at = next;
        }
      } else if (char === '^' || char === '_') {
        current += char;
        at++;
        spaces();
        if (code[at] === '{') {
          const start = at;
          braces();
          take(code.slice(start, at));
        } else if (code[at] === '\\') {
          const name = (code.slice(at + 1).match(/^[a-zA-Z]+/) || [code[at + 1] || ''])[0];
          take(code.slice(at, at + 1 + name.length));
          at += 1 + name.length;
        } else if (at < code.length) current += code[at++];
      } else {
        current += char;
        at++;
      }
    }
    cut();
    return atoms;
  }

  function node(atoms, x, y, ref) {
    const list = atoms.length ? atoms : [''];
    atomCount += list.length;
    if (atomCount > MAX_ATOMS) fail('too many atoms');
    const made = {
      atoms: list.map((raw) => ({ raw, w: width(raw) })),
      empty: !atoms.length, x, y, ref: Math.min(ref, list.length - 1), arrival: undefined, aromatic: false,
    };
    nodes.push(made);
    return made;
  }

  /* Where the centre of an atom of a group is: the group is placed by the
     centre of its atom ref, the others sit beside it on its line. */
  function centre(made, index) {
    const i = Math.max(0, Math.min(index, made.atoms.length - 1));
    let shift = 0;
    for (let k = Math.min(i, made.ref); k < Math.max(i, made.ref); k++) {
      const step = (made.atoms[k].w + made.atoms[k + 1].w) / 2;
      shift += i > made.ref ? step : -step;
    }
    return { x: made.x + shift, y: made.y };
  }

  const atomIndex = (made, wanted, fallback) => {
    if (wanted === undefined) return fallback;
    if (wanted < 1 || wanted > made.atoms.length) fail('no atom ' + wanted);
    return wanted - 1;
  };

  /* A bond: its kind, then a shift for a double bond, offsets to skip,
     then its options in square brackets. */
  function bondKind() {
    let kind = code[at++];
    if ((kind === '<' || kind === '>') && (code[at] === ':' || code[at] === '|')) kind += code[at++];
    let shift = 0;
    if (kind === '=' && (code[at] === '^' || code[at] === '_')) shift = code[at++] === '^' ? 1 : -1;
    if (code[at] === '#' && code[at + 1] === '(') {
      const end = code.indexOf(')', at);
      if (end < 0) fail('unclosed #(');
      at = end + 1;
    }
    spaces();
    let options = [];
    if (code[at] === '[') {
      const inside = squares().replace(/^@\{[^{}]*\}/, '');
      options = fields(inside);
    }
    return { kind, shift, options };
  }

  /* An angle too large to be a number is no angle. */
  function angleOf(field, previous, fallback) {
    if (!field) return fallback;
    let angle = NaN;
    let found = field.match(/^::([+-]?\d+(?:\.\d+)?)$/);
    if (found) angle = previous + Number(found[1]);
    else if ((found = field.match(/^:([+-]?\d+(?:\.\d+)?)$/))) angle = Number(found[1]);
    else if ((found = field.match(/^[+-]?\d+$/))) angle = Number(found[0]) * step;
    return Number.isFinite(angle) ? angle : fail('bad angle ' + field);
  }

  function coeffOf(field, fallback) {
    if (!field) return fallback;
    const value = Number(field);
    if (!Number.isFinite(value) || value <= 0 || value > MAX_COEFF) fail('bad length ' + field);
    return value;
  }

  const numberOf = (field) => {
    if (!field) return undefined;
    if (!/^\d+$/.test(field)) fail('bad atom number ' + field);
    return Number(field);
  };

  /* The options passed to tikz come fifth in the options of a bond, as in
     [,,,,draw=none], and third in those of a hook, as in ?[a,1,draw=none]. */
  const invisible = (tikz) => tikz.some((option) => /^draw\s*=\s*none$/.test(option));

  /* Joins two atoms of two groups, from the edge of one to the edge of
     the other, as chemfig leaves a gap between an atom and its bond. */
  function join(from, fromIndex, to, toIndex, kind, extra) {
    bonds.push({ from, to, fromIndex, toIndex, kind, ...extra });
  }

  /* Defaults a molecule or a branch may start with, as [:30,1.5]. */
  function defaults(scope) {
    spaces();
    if (code[at] !== '[') return scope.defaults;
    const options = fields(squares());
    const base = scope.defaults;
    return {
      angle: angleOf(options[0], scope.angle, base.angle),
      coeff: coeffOf(options[1], base.coeff),
      from: numberOf(options[2]) ?? base.from,
      to: numberOf(options[3]) ?? base.to,
      hidden: invisible(options.slice(4)) || base.hidden,
    };
  }

  /* A hook: the first ? of a name marks its atom, each later one joins
     its own atom to the marked one, with the bond it names. */
  function hook(current) {
    at++;
    let options = [];
    if (code[at] === '[') options = fields(squares());
    const name = options[0] || 'a';
    const marked = hooks.get(name);
    if (!marked) {
      hooks.set(name, current);
      return;
    }
    let kind = '-';
    const type = options[1] || '';
    if (/^[1-9]$/.test(type)) kind = BONDS[Number(type) - 1];
    else if (/^\{.+\}$/.test(type)) kind = type.slice(1, -1);
    if (!BONDS.includes(kind)) fail('bad bond ' + type);
    const a = centre(marked, marked.ref);
    const b = centre(current, current.ref);
    const right = rightward(Math.atan2(b.y - a.y, b.x - a.x) * 180 / Math.PI);
    join(marked, right ? marked.atoms.length - 1 : 0, current, right ? 0 : current.atoms.length - 1, kind,
      { shift: 0, hidden: invisible(options.slice(2)) });
  }

  /* A ring attached to current: ring holds the ring current is a vertex
     of, when it is one, for a ring fused onto it. */
  function ring(scope, current, depth) {
    const circle = code[at + 1] === '*';
    at += circle ? 2 : 1;
    let arc = null;
    if (circle) {
      arc = [0, 360];
      if (code[at] === '[') {
        const options = fields(squares());
        arc = [options[0] ? Number(options[0]) : 0, options[1] ? Number(options[1]) : 360];
        if (!arc.every(Number.isFinite)) fail('bad arc');
      }
    }
    const sides = (code.slice(at).match(/^\d+/) || [''])[0];
    at += sides.length;
    const n = Number(sides);
    if (!sides || n < MIN_SIDES || n > MAX_SIDES) fail('bad ring size ' + sides);
    if (code[at] !== '(') fail('ring without code');
    at++;
    let first;
    let max = n;
    if (scope.ring) {
      /* Fused onto the side that leaves this vertex, which the two rings
         share: the new one has a side less to draw. */
      first = scope.ring.first + scope.ring.done * 360 / scope.ring.n + 180 + 360 / n;
      max = n - 1;
    } else if (current.arrival !== undefined) {
      /* The bond arriving at the ring halves the angle of its first and
         last sides. */
      first = current.arrival - 90 + 180 / n;
    } else {
      /* A ring that starts a molecule stands on its attachment atom, at
         its south west, its last side falling straight onto it. */
      first = scope.defaults.angle - 90 + 360 / n;
    }
    const inner = { n, first, done: 0, max, start: current };
    if (arc) {
      const radius = ATOM_SEP / (2 * Math.sin(Math.PI / n));
      const towards = dir(first + 90 - 180 / n);
      const origin = centre(current, rightward(first) ? current.atoms.length - 1 : 0);
      circles.push({
        x: origin.x + towards.x * radius, y: origin.y + towards.y * radius,
        r: CYCLE_RADIUS * ATOM_SEP / (2 * Math.tan(Math.PI / n)), from: arc[0], to: arc[1],
      });
    }
    chain({ ...scope, ring: inner, angle: first - 360 / n }, current, depth + 1, arc !== null);
    if (code[at] !== ')') fail('unclosed ring');
    at++;
  }

  /* What is left of a ring once all its sides are drawn is ignored, as
     chemfig ignores it. */
  function skipRest() {
    let depth = 0;
    for (; at < code.length; at++) {
      if (code[at] === '\\') at++;
      else if (code[at] === '(' || code[at] === '{') depth++;
      else if (code[at] === ')' || code[at] === '}') {
        if (depth === 0) return;
        depth--;
      }
    }
  }

  /* A chain of bonds and groups. scope.angle is the angle of the bond that
     came before, for relative angles, scope.defaults the values of a bond
     whose options are left out, and scope.ring the ring being drawn. */
  function chain(outer, start, depth, aromatic = false) {
    if (depth > MAX_DEPTH) fail('too deep');
    const scope = { ...outer };
    scope.defaults = scope.ring ? scope.defaults : defaults(scope);
    let current = start;
    for (;;) {
      spaces();
      skipName();
      const char = code[at];
      if (char === undefined || char === ')') return current;
      if (BONDS.some((bond) => bond[0] === char)) {
        if (!current) current = node([], 0, 0, 0);
        const ringBond = scope.ring;
        if (ringBond && ringBond.done >= ringBond.max) {
          skipRest();
          return current;
        }
        const { kind, shift, options } = bondKind();
        const angle = ringBond
          ? ringBond.first + ringBond.done * 360 / ringBond.n
          : angleOf(options[0], scope.angle, scope.defaults.angle);
        const coeff = ringBond ? 1 : coeffOf(options[1], scope.defaults.coeff);
        const right = rightward(angle);
        const fromIndex = atomIndex(current, numberOf(options[2]) ?? scope.defaults.from,
          right ? current.atoms.length - 1 : 0);
        const hidden = invisible(options.slice(4)) || scope.defaults.hidden;
        spaces();
        skipName();
        /* The last side of a whole ring comes back to where it started. */
        const closing = ringBond && ringBond.done === ringBond.n - 1;
        const atoms = closing ? [] : group();
        let next;
        let toIndex;
        if (closing) {
          next = ringBond.start;
          toIndex = atomIndex(next, numberOf(options[3]) ?? scope.defaults.to, right ? 0 : next.atoms.length - 1);
        } else {
          const origin = centre(current, fromIndex);
          const step = dir(angle);
          const list = atoms.length ? atoms : [''];
          toIndex = atomIndex({ atoms: list }, numberOf(options[3]) ?? scope.defaults.to, right ? 0 : list.length - 1);
          next = node(atoms, origin.x + step.x * ATOM_SEP * coeff, origin.y + step.y * ATOM_SEP * coeff, toIndex);
          next.arrival = angle;
        }
        /* In a ring a double bond is drawn inside, unless =_ says
           otherwise. */
        const side = kind === '=' && ringBond && shift === 0 ? 1 : shift;
        join(current, fromIndex, next, toIndex, kind, { shift: side, hidden, ring: Boolean(ringBond) });
        if (ringBond) {
          ringBond.done++;
          if (aromatic) {
            current.aromatic = true;
            next.aromatic = true;
          }
        }
        scope.angle = angle;
        current = next;
        if (closing) {
          skipRest();
          return current;
        }
        continue;
      }
      if (char === '(') {
        at++;
        if (!current) current = node([], 0, 0, 0);
        let branch;
        if (scope.ring) {
          /* A branch leaves a ring vertex halfway between its sides,
             outwards, and its relative angles start from the side that
             arrived there. */
          const { n, first, done } = scope.ring;
          const arrived = first + (done - 1) * 360 / n;
          branch = { angle: arrived, defaults: { ...scope.defaults, angle: arrived + 180 / n - 90 }, ring: null };
        } else {
          branch = { angle: scope.angle, defaults: scope.defaults, ring: null };
        }
        chain(branch, current, depth + 1);
        if (code[at] !== ')') fail('unclosed branch');
        at++;
        continue;
      }
      if (char === '*') {
        if (!current) current = node([], 0, 0, 0);
        ring(scope, current, depth);
        continue;
      }
      if (char === '?') {
        if (!current) current = node([], 0, 0, 0);
        hook(current);
        continue;
      }
      if (char === '!') fail('submolecules are not supported');
      const before = at;
      const atoms = group();
      if (current || at === before) fail('unexpected ' + char);
      current = node(atoms, 0, 0, 0);
    }
  }

  const base = { angle: 0, coeff: 1, from: undefined, to: undefined, hidden: false };
  chain({ angle: 0, defaults: base, ring: null }, null, 0);
  if (at < code.length) fail('unexpected ' + code[at]);
  return { nodes, bonds, circles, centre };
}

/* The argument of a command \name filling tex alone, with its options in
   square brackets, as { options, code }, or null when tex is anything
   else, such as two commands side by side. */
export function soleCommand(tex, name) {
  const text = String(tex).trim();
  if (!text.startsWith('\\' + name) || /[a-zA-Z]/.test(text[name.length + 1] || '') || !text.endsWith('}')) return null;
  let at = name.length + 1;
  while (/\s/.test(text[at] || '')) at++;
  let options = '';
  if (text[at] === '[') {
    const end = text.indexOf(']', at);
    if (end < 0) return null;
    options = text.slice(at + 1, end);
    at = end + 1;
    while (/\s/.test(text[at] || '')) at++;
  }
  if (text[at] !== '{') return null;
  const code = text.slice(at + 1, -1);
  let depth = 0;
  for (let i = 0; i < code.length; i++) {
    if (code[i] === '\\') i++;
    else if (code[i] === '{') depth++;
    else if (code[i] === '}' && --depth < 0) return null;
  }
  return depth === 0 ? { options, code } : null;
}

export const chemfigCode = (tex) => soleCommand(tex, 'chemfig');

/* The molecule of a \chemfig command read, or { error }. */
function read(tex) {
  const source = chemfigCode(tex);
  if (!source) return { error: 'not a \\chemfig command' };
  if (source.code.length > MAX_SOURCE) return { error: 'molecule too long' };
  const found = source.options.match(/angle increment\s*=\s*([+-]?\d+(?:\.\d+)?)/);
  const step = found ? Number(found[1]) : ANGLE_STEP;
  if (!Number.isFinite(step)) return { error: 'bad angle increment' };
  try {
    return parse(source.code, step);
  } catch (error) {
    return { error: error.message };
  }
}

/* The molecule laid out: its atoms where they are drawn, with their
   width, and its bonds between the edges of their atoms. Returns
   { error } when the code cannot be read. */
export function layout(tex) {
  const parsed = read(tex);
  if (parsed.error) return parsed;
  const { nodes, bonds, circles, centre } = parsed;
  const atoms = [];
  for (const made of nodes) {
    made.atoms.forEach((atom, i) => {
      if (!made.empty) atoms.push({ ...centre(made, i), raw: atom.raw, w: atom.w });
    });
  }
  const lines = [];
  for (const bond of bonds) {
    if (bond.hidden) continue;
    const a = centre(bond.from, bond.fromIndex);
    const b = centre(bond.to, bond.toIndex);
    const length = Math.hypot(b.x - a.x, b.y - a.y);
    if (length < 1e-6) continue;
    const ux = (b.x - a.x) / length;
    const uy = (b.y - a.y) / length;
    /* The distance from the centre of an atom to the edge of its box
       along the bond, and the gap after it. */
    const edge = (made, index) => {
      if (made.empty) return 0;
      const half = made.atoms[index].w / 2;
      const tall = 0.5;
      return Math.min(Math.abs(ux) > 1e-9 ? half / Math.abs(ux) : Infinity,
        Math.abs(uy) > 1e-9 ? tall / Math.abs(uy) : Infinity) + BOND_OFFSET;
    };
    const start = edge(bond.from, bond.fromIndex);
    const end = edge(bond.to, bond.toIndex);
    if (start + end >= length) continue;
    lines.push({
      x1: a.x + ux * start, y1: a.y + uy * start, x2: b.x - ux * end, y2: b.y - uy * end,
      kind: bond.kind, shift: bond.shift, ring: bond.ring,
    });
  }
  return { atoms, lines, circles };
}

/* The labels of the atoms, for a molecule that holds no element, as
   \chemfig{\alpha} or \chemfig{e^-}: an empty group sets two atoms of
   one vertex apart, so that \cdot does not take the letter after it, and
   a control space two vertices, which no letter before it takes either. */
export function atomLabels(tex) {
  const parsed = read(tex);
  if (parsed.error) return null;
  return parsed.nodes.filter((made) => !made.empty)
    .map((made) => made.atoms.map((atom) => atom.raw).join('{}')).join('\\ ');
}

/* The molecular formula of a molecule, in Hill's order: carbon, then
   hydrogen, then the other elements in alphabetical order, or all of them
   alphabetically without carbon. An empty vertex is a carbon with the
   hydrogens its four bonds leave room for, a vertex of a ring with a
   circle in it sharing one more unless a double bond is written there. A
   labelled atom counts as written, its charge aside. Null when the code
   cannot be read. */
export function molecularFormula(tex) {
  const counts = moleculeCounts(tex);
  if (!counts) return null;
  const order = [...counts.keys()].sort();
  const hill = counts.has('C') ? ['C', ...(counts.has('H') ? ['H'] : []), ...order.filter((s) => s !== 'C' && s !== 'H')] : order;
  return hill.map((symbol) => symbol + (counts.get(symbol) > 1 ? '_' + counts.get(symbol) : '')).join('');
}

/* How many atoms of each element a molecule holds, or null. */
export function moleculeCounts(tex) {
  const parsed = read(tex);
  if (parsed.error) return null;
  const { nodes, bonds, centre } = parsed;
  /* A vertex left empty where another atom stands, as the last vertex of
     a ring fused onto another, is that atom. */
  const points = nodes.map((made) => centre(made, made.ref));
  const owner = nodes.map((made, i) => i);
  /* Each vertex goes to the first one found where it stands, a labelled
     atom first, so that any number of them standing together are one. */
  const sorted = nodes.map((made, i) => i).sort((a, b) => Number(nodes[a].empty) - Number(nodes[b].empty));
  sorted.forEach((i, k) => {
    if (!nodes[i].empty) return;
    const found = sorted.slice(0, k).find((j) => owner[j] === j
      && Math.hypot(points[i].x - points[j].x, points[i].y - points[j].y) < 0.05);
    if (found !== undefined) owner[i] = found;
  });
  const index = new Map(nodes.map((made, i) => [made, i]));
  const same = (made) => nodes[owner[index.get(made)]];
  /* The circle stands for the double bonds of a ring: a vertex that has
     one written already shares nothing more. */
  const valence = new Map();
  const multiple = new Set();
  const aromatic = new Set();
  for (const made of nodes) if (made.aromatic) aromatic.add(same(made));
  for (const bond of bonds) {
    if (bond.hidden) continue;
    const order = ORDERS[bond.kind] || 1;
    for (const end of [same(bond.from), same(bond.to)]) {
      valence.set(end, (valence.get(end) || 0) + order);
      if (order > 1) multiple.add(end);
    }
  }
  const counts = new Map();
  const add = (symbol, count) => counts.set(symbol, (counts.get(symbol) || 0) + count);
  /* Groups told apart by a number or a prime, as R_1 and R_2, R^1 and R^2
     or R and R', make no one formula, wherever they stand, as in
     R_1-C(=O)-OR_2 or R1-O-R2: R_{1}, R_1 and R1 are one. */
  const forms = new Set();
  for (const made of nodes) {
    for (const atom of made.atoms) {
      const group = atom.raw.match(/^R(?:_?\{?(\d+)\}?|\^\{?(\d+)\}?|('+))?$/);
      if (group) forms.add(group[1] ? '_' + group[1] : group[2] ? '^' + group[2] : group[3] ?? '');
    }
  }
  if (forms.size > 1) return null;
  for (const made of new Set(nodes.map(same))) {
    if (made.empty) {
      add('C', 1);
      const hydrogens = 4 - (valence.get(made) || 0) - (aromatic.has(made) && !multiple.has(made) ? 1 : 0);
      if (hydrogens > 0) add('H', hydrogens);
    } else {
      /* A group drawn alone is one, whatever number tells it apart, as
         R_1, while one in a label keeps its count, as in NR_2. */
      const label = made.atoms.map((atom) => atom.raw).join('');
      if (/^R(?:_?\{?\d+\}?|\^\{?\d+\}?|'+)?$/.test(label)) {
        add('R', 1);
        continue;
      }
      if (/R'/.test(label)) return null;
      /* Atoms are set apart, so that a command ending one, as \cdot, does
         not take the capital that starts the next. */
      const found = elements(made.atoms.map((atom) => atom.raw).join(' '));
      if (!found) return null;
      for (const [symbol, count] of found) add(symbol, count);
    }
  }
  /* An element counted none, as in H_0, is no part of the formula. */
  for (const [symbol, count] of counts) if (!count) counts.delete(symbol);
  return counts;
}

/* Longer answers are not tried, as an answer read in any case may split
   into elements in many ways, and the search gives up after so many of
   them, the answer then being graded as written. */
const MAX_ELEMENTS_TEXT = 40;
const MAX_ELEMENT_STEPS = 1000;

/* Whether a typed formula holds the elements of counts, in any order and
   any case: HCl and hcl for ClH, NH3 or NH₃ for H₃N. A group the molecule
   is drawn with, as R, counts as an element, and a bond typed between
   two atoms, as in CH3-CH2-OH, is left out, and a dot may part a hydrate,
   as in CuSO4·5H2O or CuSO4.5H2O. A count has no leading zero, and may
   sit in braces or brackets after its underscore, as in NH_{3}. Each way
   of reading it as elements and their counts is tried, once for each
   count reached. */
export function sameElements(text, counts) {
  const value = String(text).toLowerCase()
    .replace(/_\s*(?:\{\s*(\d+)\s*\}|\(\s*(\d+)\s*\))/g, (found, braced, bracketed) => braced ?? bracketed)
    .replace(/[\s_]+/g, '')
    .replace(/[₀-₉]/g, (digit) => String(digit.charCodeAt(0) - 0x2080))
    .replace(/(?<=[a-z\d])[-=≡#](?=[a-z])/g, '').replace(/[·⋅*]/g, '.');
  if (value.length > MAX_ELEMENTS_TEXT || !/^[a-z][a-z\d]*(?:\.(?:[1-9]\d*)?[a-z][a-z\d]*)*$/.test(value)) return false;
  /* Past a dot, each count is taken as many times as the count after it,
     as the five waters of CuSO4·5H2O. */
  const times = [];
  for (let at = 0, factor = 1; at < value.length; at++) {
    if (value[at] === '.') factor = Number(value.slice(at + 1).match(/^\d*/)[0] || 1);
    times.push(factor);
  }
  const want = new Map([...counts].map(([symbol, n]) => [symbol.toLowerCase(), n]));
  const have = new Map();
  const tried = new Set();
  const search = (at) => {
    if (at === value.length) return [...want].every(([symbol, n]) => have.get(symbol) === n);
    if (value[at] === '.') return search(at + 1 + value.slice(at + 1).match(/^\d*/)[0].length);
    const key = at + ' ' + [...have].join();
    if (tried.has(key) || tried.size >= MAX_ELEMENT_STEPS) return false;
    tried.add(key);
    for (const size of [1, 2]) {
      const symbol = value.slice(at, at + size);
      if (symbol.length < size || !want.has(symbol)) continue;
      const digits = value.slice(at + size).match(/^\d*/)[0];
      if (digits.startsWith('0')) continue;
      const n = (digits ? Number(digits) : 1) * times[at];
      const total = (have.get(symbol) || 0) + n;
      if (total > want.get(symbol)) continue;
      have.set(symbol, total);
      const found = search(at + size + digits.length);
      have.set(symbol, total - n);
      if (found) return true;
    }
    return false;
  };
  return search(0);
}

/* The elements written in a label and how many of each, its brackets
   multiplied out: H_3C is three H and a C, C(CH_3)_3 four C and nine H.
   What follows ^ is a charge, and \phantom holds nothing. A count after
   a dot counts what follows it as many times, as the five waters of
   CuSO_4\cdot5H_2O or CuSO_4.5H_2O, a point after an element or its
   index being one, and only a whole one does: with a count that is no
   whole number, as in 0.5H_2O, 1/2H_2O, xH_2O or C_nH_{2n+1}, the label
   has no formula, and null is returned. */
function elements(raw) {
  const read = raw.replace(PHANTOM, '').replace(/\^(\{[^{}]*\}|\\[a-zA-Z]+|.)/g, '')
    .replace(/\\cdot(?![a-zA-Z])/g, '·').replace(/\\[a-zA-Z]+/g, '')
    .replace(/(?<=[\p{L})\]}]|_\{?\d+\}?)\s*\.(?=\s*\d*(?:[.,]\d+)?\s*\p{Lu})/gu, '·');
  if (/·[\s{}]*\p{Ll}/u.test(read) || [...read.matchAll(INDEX)].some(([, index]) => !/^\d+$/.test(index.replace(/[{}\s]/g, '')))) return null;
  const text = read.replace(/[{}|\s_]/g, '');
  const total = new Map();
  const parts = text.split('·');
  for (let i = 0; i < parts.length; i++) {
    const digits = i ? parts[i].match(/^\d*/)[0] : '';
    if (digits.startsWith('0') || (i && /^\d*[.,/]\d/.test(parts[i]))) return null;
    for (const [symbol, n] of counted(parts[i].slice(digits.length))) total.set(symbol, (total.get(symbol) || 0) + n * Number(digits || 1));
  }
  return total;
}

function counted(text) {
  const stack = [new Map()];
  const count = (at) => {
    const digits = (text.slice(at).match(/^\d+/) || [''])[0];
    return { size: digits ? Number(digits) : 1, length: digits.length };
  };
  for (let at = 0; at < text.length;) {
    const char = text[at];
    if (char === '(' || char === '[') {
      stack.push(new Map());
      at++;
    } else if ((char === ')' || char === ']') && stack.length > 1) {
      const inner = stack.pop();
      const { size, length } = count(at + 1);
      for (const [symbol, n] of inner) stack[stack.length - 1].set(symbol, (stack[stack.length - 1].get(symbol) || 0) + n * size);
      at += 1 + length;
    } else if (/[A-Z]/.test(char)) {
      const symbol = char + (/[a-z]/.test(text[at + 1] || '') ? text[at + 1] : '');
      const { size, length } = count(at + symbol.length);
      const top = stack[stack.length - 1];
      top.set(symbol, (top.get(symbol) || 0) + size);
      at += symbol.length + length;
    } else at++;
  }
  while (stack.length > 1) {
    const inner = stack.pop();
    for (const [symbol, n] of inner) stack[0].set(symbol, (stack[0].get(symbol) || 0) + n);
  }
  return stack[0];
}
