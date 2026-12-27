/* The editor's panel for chemical formulas: one typed as on a keyboard or
   pasted from LaTeX goes into a card as text, H₂SO₄, or as LaTeX,
   $\ce{H2SO4}$, at the learner's choice. A \chemfig molecule always goes
   in as LaTeX, since only LaTeX draws it. */

import { el, isEnter, toast, mount } from '../dom.js';
import { t } from '../i18n/index.js';
import { balanced, chemicalFormula } from '../text.js';
import { richText } from '../math.js';

/* insert(text) puts the formula where the cursor was in a card, and says
   whether it could. */
export function chemistryPanel(insert) {
  const field = el('input', {
    type: 'text', class: 'input chem-input', autocomplete: 'off', spellcheck: 'false',
    placeholder: 'H2SO4', 'aria-label': t('editor.chemField'),
  });
  const choice = (value, label, checked) => el('label', { class: 'chem-choice' },
    el('input', { type: 'radio', name: 'chem-form', value, checked }), ' ', label);
  const forms = el('div', { class: 'row chem-forms', role: 'radiogroup', 'aria-label': t('editor.chemForm') },
    choice('text', t('editor.chemText'), true),
    choice('tex', t('editor.chemLatex'), false));
  const preview = el('div', { class: 'math-preview', 'aria-hidden': 'true' });
  const note = el('p', { class: 'field-hint', 'aria-live': 'polite' });

  /* What would go in, as text when that was asked for and can be done. */
  const result = () => {
    const formula = chemicalFormula(field.value);
    if (!formula) return null;
    const asText = forms.querySelector('input:checked').value === 'text';
    return { value: asText && formula.text !== null ? formula.text : formula.tex, fallback: asText && formula.text === null };
  };
  const show = () => {
    const found = result();
    mount(preview, found ? richText(found.value) : null);
    note.textContent = found && found.fallback ? t('editor.chemNoText') : '';
  };
  field.addEventListener('input', show);
  forms.addEventListener('change', show);

  const add = () => {
    const found = result();
    if (!found) {
      toast(t(balanced(field.value) ? 'editor.chemEmpty' : 'editor.chemUnread'));
      field.focus();
      return;
    }
    if (!insert(found.value)) return;
    field.value = '';
    show();
  };
  field.addEventListener('keydown', (event) => {
    if (!isEnter(event)) return;
    event.preventDefault();
    add();
  });

  return el('details', { class: 'symbol-palette' },
    el('summary', {}, t('editor.chem')),
    el('p', { class: 'field-hint' }, t('editor.chemHint')),
    el('div', { class: 'row chem-tools' },
      field,
      el('button', {
        type: 'button', class: 'btn',
        onmousedown: (event) => event.preventDefault(),
        onclick: add,
      }, t('editor.chemInsert'))),
    forms,
    preview,
    note);
}
