/* Create and edit a set. The draft is held in memory and written to the store
   only when the learner presses save. */

import { el, icon, toast, mount } from '../dom.js';
import { t, tn, getLocale } from '../i18n/index.js';
import * as store from '../store.js';
import { parseCards } from '../io.js';
import { isLatex } from '../tex.js';
import { currentPath, navigate, onCleanup, render, setBusy } from '../router.js';
import { notFoundPanel, toastSaved, folderTree, folderPath, switchRow, cardFileButton } from './shared.js';
import { addImage, cardImage, IMAGE_ERRORS } from '../images.js';
import { typeset, hasMath, hasEmphasis, tableSource, blocks, segments } from '../text.js';
import { clamp } from '../util.js';
import { changes, mergeLists } from '../merge.js';
import { diagramsEditor } from './diagrams.js';
import { tableEditors, focusTable } from './tables.js';
import { chemistryPanel } from './chemistry.js';
import { richText } from '../math.js';

const LANG_CODES = [
  'fr', 'en', 'es', 'de', 'it', 'pt', 'nl', 'ca', 'pl', 'ru', 'uk', 'ar', 'tr',
  'zh', 'ja', 'ko', 'la', 'el', 'sv', 'da', 'nb', 'fi', 'cs', 'he', 'hi', 'ro', 'hu', 'vi', 'id',
];

/* Signs a keyboard lacks, for maths and science cards, by group. */
const SYMBOLS = [
  ['editor.symbolsScripts', '⁰¹²³⁴⁵⁶⁷⁸⁹⁺⁻ⁿ₀₁₂₃₄₅₆₇₈₉₊₋ₙ'],
  ['editor.symbolsOperators', '±×÷·√≤≥≠≈≡∝°′½'],
  ['editor.symbolsAnalysis', '∑∏∫∬∮∂∇∞'],
  ['editor.symbolsSets', '∈∉⊂⊆∪∩∅ℕℤℚℝℂ∀∃¬∧∨⇒⇔'],
  ['editor.symbolsArrows', '→⇌↔↑↓'],
  ['editor.symbolsGreek', 'αβγδεζηθικλμνξπρστυφχψωΓΔΘΛΞΠΣΦΨΩ'],
];

/* What a draft holds of a set, of its cards and of its labelled pictures.
   The rest, such as the progress of a card, is not edited here. */
const SET_FIELDS = ['title', 'description', 'termLang', 'defLang', 'chemistry', 'folder'];
const CARD_FIELDS = ['term', 'def', 'hint', 'termImage', 'defImage'];
const DIAGRAM_FIELDS = ['image', 'caption', 'zones'];
const ZONE_FIELDS = ['x', 'y', 'w', 'h', 'text'];

/* A labelled picture is dropped without its zones, so when each side took
   off those the other kept, the draft's stay. */
function mergeZones(old, here, there) {
  const zones = mergeLists(old.zones, here.zones, there.zones, ZONE_FIELDS);
  return { zones: zones.length ? zones : here.zones };
}

/* The most columns, and rows under the header, an inserted table starts
   with. More can be typed. */
const TABLE_MAX = 10;

/* Grows a field until all of its text shows. It never shrinks one, so a
   field made taller by hand stays that way. */
function fit(field) {
  if (field.scrollHeight <= field.clientHeight) return;
  field.style.height = field.scrollHeight + field.offsetHeight - field.clientHeight + 'px';
}

function blankCard() {
  return store.normalizeCard({});
}

function languageSelect(value, onChange) {
  let names = null;
  try {
    names = new Intl.DisplayNames([getLocale()], { type: 'language' });
  } catch {
    names = null;
  }
  const options = [el('option', { value: '' }, t('editor.langNone'))];
  for (const code of LANG_CODES) {
    const label = names ? names.of(code) : code;
    options.push(el('option', { value: code }, label));
  }
  const select = el('select', { class: 'select', onchange: () => onChange(select.value) }, options);
  select.value = value || '';
  return select;
}

/* The folder of the set: none, one of the folders, or a new one, made at
   once with the name asked for. Giving no name keeps the choice as it was. */
const NEW_FOLDER = 'new';

function folderSelect(value, onChange) {
  const select = el('select', { class: 'select' });
  const fill = (chosen) => {
    mount(select,
      el('option', { value: '' }, t('editor.folderNone')),
      folderTree().map((folder) => el('option', { value: folder.id }, folderPath(folder.id))),
      el('option', { value: NEW_FOLDER }, t('editor.folderNew')));
    select.value = chosen;
  };
  let current = value;
  select.addEventListener('change', () => {
    if (select.value === NEW_FOLDER) {
      const name = prompt(t('folder.namePrompt'), '');
      const folder = name === null ? null : store.createFolder(name);
      if (folder) current = folder.id;
      fill(current);
    } else current = select.value;
    onChange(current);
  });
  fill(current);
  return select;
}

/* folder is the folder a new set starts in. */
export function editorView(id, folder = '') {
  /* A copy, since the store changes its own set in place and a save has to
     know what the draft began from. */
  const existing = id ? structuredClone(store.getSet(id)) : null;
  if (id && !existing) return notFoundPanel(t('set.notFound'));

  const draft = existing
    ? structuredClone(existing)
    : {
        title: '', description: '', termLang: '', defLang: '', chemistry: false,
        folder: store.getFolder(folder) ? folder : '',
        cards: [blankCard(), blankCard(), blankCard()],
        diagrams: [],
      };

  let dirty = false;
  const markDirty = () => { dirty = true; };
  /* Pictures still being shrunk and stored, which a save waits for. */
  const arriving = new Set();
  const changed = () => dirty || arriving.size > 0;

  /* Keeps a picture and hands its id to use. One that cannot be kept is
     reported and changes nothing. */
  function takePicture(file, use) {
    const job = addImage(file).then((image) => {
      use(image);
      markDirty();
      return true;
    }, (error) => {
      toast(t(IMAGE_ERRORS[error.message] || 'editor.imageFailed'));
      return false;
    }).finally(() => arriving.delete(job));
    arriving.add(job);
  }

  /* A side is filled by its text or its picture. A row nobody used is a
     blank starter row, never a stored card, which would take its progress
     with it. Only such rows are dropped without a word. */
  const filled = (text, image) => Boolean(text.trim() || image);
  const complete = (card) => filled(card.term, card.termImage) && filled(card.def, card.defImage);
  const stored = new Set(existing ? existing.cards.map((card) => card.id) : []);
  const unused = (card) => !stored.has(card.id) && !card.hint.trim()
    && !filled(card.term, card.termImage) && !filled(card.def, card.defImage);

  const guard = (event) => { if (changed()) { event.preventDefault(); event.returnValue = ''; } };
  window.addEventListener('beforeunload', guard);
  /* Whether the page was left, and whether the set was there then. */
  let gone = false;
  let left = false;
  onCleanup(() => {
    window.removeEventListener('beforeunload', guard);
    gone = true;
    left = Boolean(existing && store.getSet(existing.id));
  });
  setBusy(changed);

  const list = el('div', { class: 'card-list' });

  function focusRow(index) {
    const input = list.querySelectorAll('.editor-row [data-role="term"]')[index];
    if (input) input.focus();
  }

  /* For each side of each card, how many pictures it was given or lost, the
     rank of the last of these that counts, so that an earlier picture still
     on its way never replaces it, and what draws the side on the page now,
     since moving a card builds its row anew. */
  const sides = new Map();

  /* The picture of one side: a thumbnail with a way to take it off, or a
     button to pick one. attach() also serves pasted and dropped pictures. */
  function imagePicker(card, key, label) {
    const side = sides.get(card.id + key) || { turn: 0, last: 0 };
    sides.set(card.id + key, side);
    side.show = show;
    const holder = el('div', { class: 'editor-image' });
    const file = el('input', { type: 'file', accept: 'image/*', class: 'sr-only', tabindex: '-1', 'aria-hidden': 'true' });
    file.addEventListener('change', () => {
      if (file.files && file.files[0]) attach(file.files[0]);
      file.value = '';
    });
    function attach(picture) {
      const turn = ++side.turn;
      takePicture(picture, (image) => {
        if (turn < side.last) return;
        side.last = turn;
        card[key] = image;
        side.show();
      });
    }
    function show() {
      mount(holder, file, card[key]
        ? [cardImage(card[key], '', 'thumb'), el('button', {
            type: 'button', class: 'icon-btn', 'aria-label': t('editor.removeImage'),
            onclick: () => { side.last = ++side.turn; card[key] = ''; markDirty(); show(); },
          }, icon('close'))]
        : el('button', {
            type: 'button', class: 'btn btn-ghost btn-image', 'aria-label': label, onclick: () => file.click(),
          }, icon('image'), t('editor.image')));
    }
    show();
    return { root: holder, attach };
  }

  /* A side of a card, or its hint, wraps its text and grows with it, so
     nothing needs a sideways scroll, and its corner makes it taller. Enter
     starts a new line, which the card keeps. */
  function cardField(card, role, label, placeholder, lang) {
    const field = el('textarea', {
      class: 'input card-field', rows: '1', dataset: { role },
      placeholder, 'aria-label': label, lang: lang || null,
      oninput: () => { card[role] = field.value; markDirty(); fit(field); },
    });
    field.value = card[role];
    return field;
  }

  /* Under a field: its tables as grids to type in, then what its LaTeX,
     its bold and its italic look like while they are typed. */
  function preview(field) {
    const box = el('div', { class: 'math-preview', 'aria-hidden': 'true' });
    const show = () => mount(box, hasMath(field.value) || hasEmphasis(field.value) ? richText(field.value) : null);
    field.addEventListener('input', show);
    show();
    return [tableEditors(field), box];
  }

  /* A picture pasted in a side's field, or dropped on the side, goes there. */
  function takesPictures(field, side, picker) {
    const picture = (files) => [...(files || [])].find((one) => /^image\//.test(one.type));
    field.addEventListener('paste', (event) => {
      const found = picture(event.clipboardData && event.clipboardData.files);
      if (!found) return;
      event.preventDefault();
      picker.attach(found);
    });
    side.addEventListener('dragover', (event) => {
      if (event.dataTransfer && [...event.dataTransfer.types].includes('Files')) event.preventDefault();
    });
    side.addEventListener('drop', (event) => {
      const found = picture(event.dataTransfer && event.dataTransfer.files);
      if (!found) return;
      event.preventDefault();
      picker.attach(found);
    });
  }

  function cardRow(card, index) {
    const term = cardField(card, 'term', t('common.term'), t('editor.termPlaceholder'), draft.termLang);
    const def = cardField(card, 'def', t('common.definition'), t('editor.defPlaceholder'), draft.defLang);
    const hint = cardField(card, 'hint', t('common.hint'), t('editor.hintPlaceholder'), '');

    const move = (delta) => {
      const target = index + delta;
      if (target < 0 || target >= draft.cards.length) return;
      const [moved] = draft.cards.splice(index, 1);
      draft.cards.splice(target, 0, moved);
      markDirty();
      paint();
      focusRow(target);
    };

    const termPicker = imagePicker(card, 'termImage', t('editor.addTermImage'));
    const defPicker = imagePicker(card, 'defImage', t('editor.addDefImage'));
    const termSide = el('div', { class: 'editor-fields' },
      term, preview(term), hint, preview(hint), termPicker.root);
    const defSide = el('div', { class: 'editor-fields' }, def, preview(def), defPicker.root);
    takesPictures(term, termSide, termPicker);
    takesPictures(def, defSide, defPicker);

    return el('div', { class: 'editor-row' },
      el('span', { class: 'idx' }, String(index + 1)),
      termSide,
      defSide,
      el('div', { class: 'editor-row-tools' },
        el('button', {
          type: 'button', class: 'icon-btn', 'aria-label': t('common.moveUp'),
          disabled: index === 0, onclick: () => move(-1),
        }, icon('up')),
        el('button', {
          type: 'button', class: 'icon-btn', 'aria-label': t('common.moveDown'),
          disabled: index === draft.cards.length - 1, onclick: () => move(1),
        }, icon('down')),
        el('button', {
          type: 'button', class: 'icon-btn', 'aria-label': t('editor.removeCard'),
          onclick: () => {
            draft.cards.splice(index, 1);
            if (!draft.cards.length) draft.cards.push(blankCard());
            markDirty();
            paint();
          },
        }, icon('trash'))));
  }

  /* The fields can only be measured once they are on the page, which
     happens after this when the editor is first built. */
  function paint() {
    mount(list, draft.cards.map(cardRow));
    queueMicrotask(() => { for (const field of list.querySelectorAll('.card-field')) fit(field); });
  }
  paint();

  const bulkText = el('textarea', {
    class: 'textarea', placeholder: t('editor.bulkPlaceholder'),
    'aria-label': t('editor.bulk'),
  });
  const bulkButton = el('button', { type: 'button', class: 'btn' }, icon('plus'), t('editor.bulkAdd'));
  /* A file only fills the box, as on the import page, and its lines are
     written as typed lines are once the box is left. */
  const bulkFile = cardFileButton('bulk-file', (text) => {
    bulkText.value = text;
    bulkText.dispatchEvent(new Event('change', { bubbles: true }));
  });
  let chemText = false;
  const bulkChem = switchRow('transfer.texChemText', 'transfer.texChemTextHint', false, (value) => {
    chemText = value;
  });
  bulkButton.addEventListener('click', () => {
    const parsed = parseCards(bulkText.value, { chemText });
    if (!parsed.length) {
      toast(t('editor.bulkEmpty'));
      return;
    }
    for (const entry of parsed) draft.cards.push({ ...blankCard(), ...entry });
    draft.cards = draft.cards.filter((card) => !unused(card));
    bulkText.value = '';
    markDirty();
    paint();
    toast(tn('editor.bulkAdded', parsed.length));
  });

  const title = el('input', {
    type: 'text', class: 'input', value: draft.title, required: true,
    placeholder: t('editor.namePlaceholder'),
    oninput: () => { draft.title = title.value; markDirty(); },
  });
  /* The description wraps and grows like a card's fields. */
  const description = el('textarea', {
    class: 'input card-field', rows: '1',
    placeholder: t('editor.descriptionPlaceholder'), 'aria-label': t('editor.description'),
    oninput: () => { draft.description = description.value; markDirty(); fit(description); },
  });
  description.value = draft.description;
  queueMicrotask(() => fit(description));

  const saveButton = el('button', { type: 'button', class: 'btn btn-primary btn-lg', onclick: save }, t('common.save'));
  let waiting = false;

  function save() {
    draft.title = draft.title.trim();
    if (!draft.title) {
      toast(t('editor.needName'));
      title.focus();
      return;
    }
    /* A card is not kept without a picture still on its way. When one
       fails, which was reported, the draft stays open, unless the page was
       left meanwhile and would take the draft with it. A set deleted since
       the page was left stays deleted. */
    if (arriving.size) {
      waiting = true;
      saveButton.disabled = true;
      Promise.all(arriving).then((kept) => {
        if (!waiting) return;
        waiting = false;
        saveButton.disabled = false;
        if (left && !store.getSet(existing.id)) return;
        if (gone || kept.every(Boolean)) save();
      });
      return;
    }
    /* Unused rows are left out, but a card with one side missing, or an
       existing card that was emptied, would be dropped with its progress:
       say which one instead of saving without it. */
    const incomplete = draft.cards.findIndex((card) => !unused(card) && !complete(card));
    if (incomplete >= 0) {
      toast(t('editor.incomplete', { n: incomplete + 1 }));
      const row = list.querySelectorAll('.editor-row')[incomplete];
      const lacking = draft.cards[incomplete];
      const side = filled(lacking.term, lacking.termImage) ? 'def' : 'term';
      if (row) row.querySelector('[data-role="' + side + '"]').focus();
      return;
    }
    if (!pictures.check()) return;
    /* Another tab may have changed the set since it was opened here: only
       what this draft changed goes over the set as it is now, whose cards
       keep their progress. If the set was deleted there, the draft is kept
       whole. */
    const own = { ...draft, description: draft.description.trim(), cards: draft.cards.filter(complete) };
    const current = existing && store.getSet(existing.id);
    const payload = current ? {
      ...changes(existing, own, SET_FIELDS),
      cards: mergeLists(existing.cards, own.cards, current.cards, CARD_FIELDS),
      diagrams: mergeLists(existing.diagrams, own.diagrams, current.diagrams, DIAGRAM_FIELDS, mergeZones),
    } : own;
    if (!payload.cards.length && !payload.diagrams.length) {
      toast(t('editor.needCard'));
      return;
    }
    dirty = false;
    const saved = current ? store.updateSet(current.id, payload) : store.createSet(payload);
    toastSaved(t('editor.saved'));
    /* Of the pages reached meanwhile, only those that show the set are
       built again: another may hold something half typed. */
    if (!gone) navigate('set/' + saved.id);
    else if (['', 'set/' + saved.id].includes(currentPath())) render();
  }

  const cancel = el('button', { type: 'button', class: 'btn btn-ghost' }, t('common.cancel'));
  cancel.addEventListener('click', () => {
    if (changed() && !confirm(t('editor.discard'))) return;
    dirty = false;
    waiting = false;
    navigate(existing ? 'set/' + existing.id : '');
  });

  /* A click puts its text where the cursor was in the last field used,
     the cursor then caret characters into it. The buttons never take the
     focus, so the caret stays where it was. */
  let lastField = null;
  /* The last field of a card or cell of its tables, which a formula goes
     into even after the formula's own field was used. */
  let lastCard = null;
  function insertText(text, caret = text.length, field = lastField) {
    const at = field.selectionStart;
    field.setRangeText(text, at, field.selectionEnd);
    field.setSelectionRange(at + caret, at + caret);
    field.dispatchEvent(new Event('input', { bubbles: true }));
    field.focus();
  }
  function insertSymbol(symbol) {
    if (!lastField || !lastField.isConnected) {
      toast(t('editor.symbolsNoField'));
      return;
    }
    insertText(symbol);
  }
  /* Bold and italic go around what is selected in a card's field or in a
     cell of its tables, as two stars and as one, and come off the same
     way when the selection already has them. With nothing selected the
     cursor waits between the stars. */
  function emphasize(marker) {
    const field = lastField;
    if (!field || !field.isConnected || !field.matches('[data-role], .table-cell')) {
      toast(t('editor.cellNoField'));
      return;
    }
    const { value, selectionStart: start, selectionEnd: end } = field;
    /* The stars right before and after the selection, counted one by one:
       a pattern anchored at the end would be tried from every star. */
    let before = 0;
    while (value[start - 1 - before] === '*') before++;
    let after = 0;
    while (value[end + after] === '*') after++;
    const around = Math.min(before, after);
    const marked = marker.length === 2 ? around >= 2 : around % 2 === 1;
    const size = marker.length;
    if (marked) field.setRangeText(value.slice(start, end), start - size, end + size);
    else field.setRangeText(marker + value.slice(start, end) + marker, start, end);
    const shift = marked ? -size : size;
    field.setSelectionRange(start + shift, end + shift);
    field.dispatchEvent(new Event('input', { bubbles: true }));
    field.focus();
  }
  const formatButton = (marker, label, key, tag) => el('button', {
    type: 'button', class: 'btn btn-symbol', title: label + ' (Ctrl+' + key + ')',
    onmousedown: (event) => event.preventDefault(),
    onclick: () => emphasize(marker),
  }, el(tag, {}, label));
  const formats = el('div', { class: 'row format-tools' },
    formatButton('**', t('editor.bold'), 'B', 'strong'),
    formatButton('*', t('editor.italic'), 'I', 'em'));

  const palette = el('details', { class: 'symbol-palette' },
    el('summary', {}, t('editor.symbols')),
    el('p', { class: 'field-hint' }, t('editor.symbolsHint')),
    SYMBOLS.map(([label, symbols]) => el('div', { class: 'symbol-group' },
      el('h3', {}, t(label)),
      el('div', { class: 'symbols' }, [...symbols].map((symbol) => el('button', {
        type: 'button', class: 'btn btn-symbol',
        onmousedown: (event) => event.preventDefault(),
        onclick: () => insertSymbol(symbol),
      }, symbol))))));

  /* An empty table goes on lines of its own, and only in a card's fields:
     the title and the description are never drawn as card text, and the
     bulk lines would read it as cards. Its grid shows under the field,
     and the cursor lands in the first cell of it. */
  const tableSize = () => el('input', { type: 'number', class: 'input', min: '1', max: String(TABLE_MAX), value: '2' });
  const tableColumns = tableSize();
  const tableRows = tableSize();
  function insertTable() {
    if (!lastField || !lastField.isConnected || !lastField.dataset.role) {
      toast(t('editor.tableNoField'));
      return;
    }
    const size = (input) => clamp(Math.round(Number(input.value)) || 1, 1, TABLE_MAX);
    const empty = () => Array(size(tableColumns)).fill('');
    const table = { head: empty(), align: empty(), rows: Array.from({ length: size(tableRows) }, empty) };
    const field = lastField;
    const { value, selectionStart: start, selectionEnd: end } = field;
    const before = start > 0 && value[start - 1] !== '\n' ? '\n' : '';
    const after = end < value.length && value[end] !== '\n' ? '\n' : '';
    insertText(before + tableSource(table) + after, before.length + 2);
    focusTable(field, blocks(value.slice(0, start)).filter((block) => block.table).length);
  }
  const sizeField = (label, input) => el('label', { class: 'field table-size' }, el('span', {}, t(label)), input);
  const tablePanel = el('details', { class: 'symbol-palette' },
    el('summary', {}, t('editor.table')),
    el('p', { class: 'field-hint' }, t('editor.tableHint')),
    el('div', { class: 'row table-tools' },
      sizeField('editor.tableColumns', tableColumns),
      sizeField('editor.tableRows', tableRows),
      el('button', {
        type: 'button', class: 'btn',
        onmousedown: (event) => event.preventDefault(),
        onclick: insertTable,
      }, icon('table'), t('editor.tableInsert'))));

  /* A formula stands apart from what is around it, as a word does: a
     digit after it would also keep the dollar closing its LaTeX from
     closing it. */
  const formulas = chemistryPanel((text) => {
    if (!lastCard || !lastCard.isConnected) {
      toast(t('editor.cellNoField'));
      return false;
    }
    const { value, selectionStart: start, selectionEnd: end } = lastCard;
    const before = start > 0 && !/\s/.test(value[start - 1]) ? ' ' : '';
    const after = end < value.length && !/\s/.test(value[end]) ? ' ' : '';
    insertText(before + text + after, before.length + text.length + after.length, lastCard);
    return true;
  });

  const pictures = diagramsEditor(draft.diagrams, markDirty, takePicture);

  const addCard = el('button', { type: 'button', class: 'btn' }, icon('plus'), t('editor.addCard'));
  addCard.addEventListener('click', () => {
    draft.cards.push(blankCard());
    markDirty();
    paint();
    focusRow(draft.cards.length - 1);
  });

  const root = el('div', { class: 'container' },
    el('h1', {}, existing ? t('editor.editTitle') : t('editor.newTitle')),

    el('section', { class: 'panel stack', style: { marginBottom: '20px' } },
      el('label', { class: 'field' }, el('span', {}, t('editor.name')), title),
      el('label', { class: 'field' }, el('span', {}, t('editor.description')), description),
      el('label', { class: 'field' },
        el('span', {}, t('editor.folder')),
        folderSelect(draft.folder, (value) => {
          if (value !== draft.folder) markDirty();
          draft.folder = value;
        })),
      el('div', { class: 'row' },
        el('label', { class: 'field', style: { flex: '1 1 200px' } },
          el('span', {}, t('editor.termLang')),
          languageSelect(draft.termLang, (value) => { draft.termLang = value; markDirty(); })),
        el('label', { class: 'field', style: { flex: '1 1 200px' } },
          el('span', {}, t('editor.defLang')),
          languageSelect(draft.defLang, (value) => { draft.defLang = value; markDirty(); }))),
      el('p', { class: 'field-hint' }, t('editor.langHint')),
      switchRow('editor.chemistry', 'editor.chemistryHint', draft.chemistry, (value) => {
        draft.chemistry = value;
        markDirty();
      })),

    el('section', { style: { marginBottom: '20px' } },
      el('div', { class: 'row-between', style: { marginBottom: '12px' } },
        el('h2', {}, t('editor.cards')),
        addCard),
      formats,
      palette,
      tablePanel,
      formulas,
      list),

    pictures.root,

    el('section', { class: 'panel stack', style: { marginBottom: '20px' } },
      el('h2', {}, t('editor.bulk')),
      el('p', { class: 'field-hint' }, t('editor.bulkHint')),
      el('div', { class: 'row' }, bulkFile),
      bulkText,
      bulkChem,
      el('div', { class: 'row' }, bulkButton)),

    el('div', { class: 'sticky-actions' },
      saveButton,
      cancel));
  root.addEventListener('focusin', (event) => {
    if (event.target.matches('input[type="text"], textarea')) lastField = event.target;
    if (event.target.matches('[data-role], .table-cell')) lastCard = event.target;
  });
  /* Ctrl or Cmd with B or I, in a card's field or a cell, as the buttons. */
  root.addEventListener('keydown', (event) => {
    const marker = { b: '**', i: '*' }[event.key.toLowerCase()];
    if (!marker || !(event.ctrlKey || event.metaKey) || event.altKey || event.shiftKey) return;
    if (!event.target.matches('[data-role], .table-cell')) return;
    event.preventDefault();
    lastField = event.target;
    emphasize(marker);
  });
  /* The keyboard notation of a card, of a cell of its tables or of the
     bulk lines is written with its signs once the field is left, so x^2
     becomes x², and in a chemistry set H2SO4 becomes H₂SO₄. */
  root.addEventListener('change', (event) => {
    const field = event.target;
    if (!field.matches('[data-role], .table-cell, .textarea')) return;
    /* A LaTeX document is read as it was written. */
    if (field.matches('.textarea') && isLatex(field.value)) return;
    const value = typeset(field.value, draft.chemistry);
    if (value === field.value) return;
    /* A value set by script puts the caret at its end: it goes back to
       where it was in the text as rewritten, since a formula or a table
       may be put there next. Before or after all that changed, it keeps
       its distance from that edge. Inside, a sign of no meaning is
       rewritten with the text and shows its place; failing that, the text
       before the caret is rewritten alone, a formula as written. */
    const old = field.value;
    let same = 0;
    while (same < old.length && old[same] === value[same]) same++;
    let tail = 0;
    while (tail < old.length - same && tail < value.length - same
      && old[old.length - 1 - tail] === value[value.length - 1 - tail]) tail++;
    const MARK = '\uE000';
    const caret = (at) => {
      if (at <= same) return at;
      if (old.length - at <= tail) return value.length - (old.length - at);
      /* The sign may change how what is next to it reads, as a digit after
         a formula: put a sign or two further on, it still shows the place
         when the signs between are left as they were. */
      for (let skip = 0; skip <= 2 && at + skip <= old.length; skip++) {
        const marked = typeset(old.slice(0, at + skip) + MARK + old.slice(at + skip), draft.chemistry);
        const place = marked.indexOf(MARK);
        if (place >= skip && marked.slice(0, place) + marked.slice(place + 1) === value
          && marked.slice(place - skip, place) === old.slice(at, at + skip)) return place - skip;
      }
      let from = 0;
      for (const part of segments(old)) {
        const to = from + part.raw.length;
        if (at <= to) {
          if (part.tex !== undefined && at > from) {
            return Math.min(typeset(old.slice(0, from), draft.chemistry).length + at - from, value.length);
          }
          break;
        }
        from = to;
      }
      return Math.min(typeset(old.slice(0, at), draft.chemistry).length, value.length);
    };
    const start = caret(field.selectionStart);
    const end = field.selectionEnd === field.selectionStart ? start : caret(field.selectionEnd);
    field.value = value;
    field.setSelectionRange(start, end);
    field.dispatchEvent(new Event('input', { bubbles: true }));
  });
  return root;
}
