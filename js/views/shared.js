/* Panels reused by several views. */

import { el, icon, toast } from '../dom.js';
import { t, getLocale } from '../i18n/index.js';
import * as store from '../store.js';
import { shareUrl, copyText, readText } from '../io.js';
import { cardImage } from '../images.js';
import { richText } from '../math.js';

/* A button that opens a file of cards, CSV or LaTeX, and gives its text
   and its name to use(text, name). */
const CARD_FILES = '.csv,.tsv,.txt,.tex,text/csv,text/tab-separated-values,text/plain,text/x-tex,application/x-tex';

export function cardFileButton(id, use) {
  const file = el('input', { type: 'file', accept: CARD_FILES, class: 'sr-only', id });
  file.addEventListener('change', async () => {
    const chosen = file.files && file.files[0];
    if (!chosen) return;
    try {
      use(await readText(chosen), chosen.name);
    } catch {
      toast(t('transfer.fileFailed'));
    } finally {
      file.value = '';
    }
  });
  return [file, el('label', { class: 'btn', for: id }, icon('upload'), t('transfer.csvFile'))];
}

/* A checkbox with its label and, under it, what it does. */
export function switchRow(key, hintKey, checked, onChange) {
  const box = el('input', { type: 'checkbox', checked, onchange: () => onChange(box.checked) });
  return el('label', { class: 'checkbox' }, box,
    el('span', { class: 'checkbox-text' },
      el('span', {}, t(key)),
      el('small', {}, t(hintKey))));
}

/* True when the set holds a picture, which a link or a CSV file leaves
   behind. */
export function hasPictures(set) {
  return set.diagrams.length > 0 || set.cards.some((card) => card.termImage || card.defImage);
}

/* Some messaging apps cut links around this length. */
const LONG_LINK = 8000;

/* The share button, the field that shows the link when the clipboard refuses
   it, and the notes for very long links and for pictures, which a link
   cannot carry. The link is built on click from getSet(), so it carries the
   set as it is then. The copy result goes to the toast and the warnings to
   the notes, so neither hides the other. */
export function shareControls(getSet, { label, primary = false }) {
  const field = el('input', {
    type: 'text', class: 'input', readonly: true, hidden: true, 'aria-label': t('transfer.shareTitle'),
  });
  const long = el('p', { class: 'field-hint', hidden: true }, t('transfer.shareLong'));
  const pictures = el('p', { class: 'field-hint', hidden: true }, t('transfer.shareNoImages'));
  const notice = el('div', {}, long, pictures);
  const button = el('button', { type: 'button', class: primary ? 'btn btn-primary' : 'btn' }, icon('share'), label);
  button.addEventListener('click', async () => {
    const set = getSet();
    if (!set) return;
    /* A link of no card would open on nothing. */
    if (!set.cards.some((card) => card.term && card.def)) {
      toast(t('transfer.shareNoText'));
      return;
    }
    const url = shareUrl(set);
    long.hidden = url.length <= LONG_LINK;
    pictures.hidden = !hasPictures(set);
    field.value = url;
    if (await copyText(url)) {
      toast(t('transfer.shareCopied'));
    } else {
      field.hidden = false;
      field.select();
      toast(t('transfer.shareFailed'));
    }
  });
  return { button, field, notice };
}

/* Confirms a change that the store has just written. While writing fails,
   the alert at the top of the page says so, and no success is announced. */
export function toastSaved(message) {
  if (!store.unsaved()) toast(message);
}

/* The way out defaults to the home page; a caller sending the learner
   elsewhere names that place too, so the button says where it goes. */
export function messagePanel(title, message, back = { href: '#/', label: t('error.goHome') }) {
  return el('div', { class: 'container container-narrow' },
    el('div', { class: 'empty' },
      el('h2', {}, title),
      el('p', {}, message),
      el('div', { class: 'empty-actions' },
        el('a', { class: 'btn btn-primary', href: back.href }, back.label))));
}

/* A small picture for lists, announced only when it stands without text. */
function thumbnail(image, text) {
  return image ? cardImage(image, text ? '' : t('image.alt'), 'thumb') : null;
}

/* One card as a row: the term with its hint and the definition, each marked
   with its language when the set declares one, so read aloud and screen
   readers pronounce them right, and each with its picture when it has one.
   tools, when given, fills the last column. */
export function cardRow(card, { termLang, defLang } = {}, tools) {
  return el('div', { class: 'card-row' },
    el('div', { class: 'term' },
      thumbnail(card.termImage, card.term),
      card.term ? el('span', { lang: termLang || null }, richText(card.term)) : null,
      card.hint ? el('span', { class: 'hint' }, richText(card.hint)) : null),
    el('div', { class: 'def' },
      thumbnail(card.defImage, card.def),
      card.def ? el('span', { lang: defLang || null }, richText(card.def)) : null),
    tools === undefined ? null : el('div', { class: 'card-row-tools' }, tools));
}

/* The folders held by the folder of that id, or those in no folder, in
   the order of their names. */
export function foldersIn(parent = '') {
  return store.getFolders().filter((folder) => folder.parent === parent)
    .sort((a, b) => a.name.localeCompare(b.name, getLocale()));
}

/* Every folder, each followed by those it holds. */
export function folderTree(parent = '') {
  return foldersIn(parent).flatMap((folder) => [folder, ...folderTree(folder.id)]);
}

/* The name of a folder after the names of those it sits in. */
export function folderPath(id) {
  return store.folderLineage(id).reverse().map((folder) => folder.name).join(' / ');
}

export function notFoundPanel(message) {
  return messagePanel(t('error.notFoundTitle'), message);
}
