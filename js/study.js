/* Pieces every study mode needs. Keeping them here is what stops the modes
   from each growing a copy of the same card, banner and summary. */

import { el, icon, mount } from './dom.js';
import { t, tn, getLocale } from './i18n/index.js';
import { getSettings, recordSession } from './store.js';
import { onCleanup, setBusy } from './router.js';
import { cardRow, messagePanel } from './views/shared.js';
import { pct, formatDuration } from './util.js';
import { cardImage } from './images.js';
import { textKey, plain } from './text.js';
import { richText } from './math.js';

export function cardText(text, lang) {
  return el('span', lang ? { lang } : {}, richText(text));
}

/* One side of a card as a question is told from another: by its words, in
   key, and by its picture. */
export function sideKey(text, image) {
  return { key: text ? textKey(text) : '', image };
}

/* Whether two sides ask the same thing. Different pictures under the same
   words, as animals under "Quel est cet animal ?", ask different things,
   while a picture on one of them only does not set it apart. */
export function sameSide(a, b) {
  return a.key === b.key && (a.image === b.image || Boolean(a.key && !(a.image && b.image)));
}

/* Answers are typed or picked as text, so a card needs text on one side to
   be asked at all. */
export function askable(card) {
  return Boolean(card.term || card.def);
}

/* What a mode whose answers are typed or picked shows for a set with no
   card to ask, such as one of pictures alone, or null when it has some. */
export function nothingToAsk(set, modeKey) {
  if (set.cards.some(askable)) return null;
  return messagePanel(t(modeKey), t('set.noText'), { href: '#/set/' + set.id, label: t('common.back') });
}

/* One side of a card as it is shown: its picture, then its text. A picture
   alone is announced as an image; next to text it needs no words of its own. */
export function cardSide(text, image, lang) {
  return [
    image ? cardImage(image, text ? '' : t('image.alt')) : null,
    text ? cardText(text, lang) : null,
  ];
}

/* Drops a node into a translated sentence where its placeholder sits, so the
   answer keeps its own lang attribute and the translator keeps the wording. */
export function interpolateNode(key, name, node) {
  const [before, after] = t(key, { [name]: '\u0000' }).split('\u0000');
  return el('span', {}, before, node, after || null);
}

/* The page frame shared by every mode: back arrow, title, counter, progress.
   A study page always holds something the learner would miss, a round, its
   result or the choices made so far, so rebuilds nobody asked for, after a
   language change or a save in another tab, leave it alone. */
export function studyShell({ set, modeKey }) {
  setBusy(() => true);
  const counter = el('p', { class: 'count' });
  const fill = el('div', { class: 'progress-fill', style: { width: '0%' } });
  const bar = el('div', {
    class: 'progress', role: 'progressbar',
    'aria-valuemin': '0', 'aria-valuemax': '100', 'aria-valuenow': '0',
    'aria-label': t(modeKey),
  }, fill);
  const body = el('div');

  const root = el('div', { class: 'study' },
    el('div', { class: 'study-head' },
      el('a', { class: 'icon-btn', href: '#/set/' + set.id, 'aria-label': t('common.back') }, icon('back')),
      el('h1', {}, t(modeKey)),
      counter),
    el('p', { class: 'chart-sub' }, set.title),
    bar,
    body);

  function setProgress(done, total) {
    const percent = pct(done, total);
    fill.style.width = percent + '%';
    bar.setAttribute('aria-valuenow', String(percent));
    counter.textContent = total ? t('progress.position', { current: done, total }) : '';
  }

  return { root, body, setProgress };
}

export function speakButton(text, lang) {
  if (!getSettings().speech) return null;
  if (typeof speechSynthesis === 'undefined') return null;
  return el('button', {
    type: 'button', class: 'icon-btn', 'aria-label': t('common.speak'),
    onclick: (event) => {
      event.preventDefault();
      event.stopPropagation();
      speak(text, lang);
    },
  }, icon('sound'));
}

const hush = () => speechSynthesis.cancel();

/* Reads text aloud, in place of what was being read. Leaving the page stops
   the voice. */
export function speak(text, lang) {
  if (typeof speechSynthesis === 'undefined' || !getSettings().speech) return;
  hush();
  onCleanup(hush);
  const utterance = new SpeechSynthesisUtterance(plain(text));
  utterance.lang = lang || getLocale();
  speechSynthesis.speak(utterance);
}

/* A two sided card shared by the flashcard and spaced review modes. The card
   is a real button, so any keyboard or screen reader can turn it, and only
   the side in view is exposed: the other one stays hidden from assistive
   technology until it is turned, and the side that comes into view is
   announced. Read aloud sits under the card, since a button cannot hold
   another one, and speaks whichever side is showing. */
export function flipCard({ onFlip } = {}) {
  const front = el('span', { class: 'flashcard-face' });
  const back = el('span', { class: 'flashcard-face flashcard-back' });
  const card = el('button', {
    type: 'button', class: 'flashcard', dataset: { flipped: '0' },
    onclick: () => api.flip(),
  }, el('span', { class: 'flashcard-inner' }, front, back));
  const voice = el('div', { class: 'flashcard-tools' });
  const live = el('span', { class: 'sr-only', 'aria-live': 'polite' });
  const root = el('div', { class: 'flashcard-wrap' }, card, voice, live);
  let specs = [null, null];

  function face(node, { label, text, lang, hint, image }) {
    mount(node,
      el('span', { class: 'side' }, label),
      el('span', { class: 'content' }, cardSide(text, image, lang)),
      hint ? el('span', { class: 'hint' }, richText(hint)) : null);
  }

  function show(flipped) {
    const [shown, hidden] = flipped ? [back, front] : [front, back];
    shown.removeAttribute('aria-hidden');
    hidden.setAttribute('aria-hidden', 'true');
    const spec = specs[flipped ? 1 : 0];
    if (!spec) return;
    mount(voice, spec.text ? speakButton(spec.text, spec.lang) : null);
    mount(live, spec.label + ': ', spec.text ? cardText(spec.text, spec.lang) : t('image.alt'));
  }

  const api = {
    root,
    get flipped() { return card.dataset.flipped === '1'; },
    /* A new card always starts on its front. */
    setFaces(frontSpec, backSpec) {
      specs = [frontSpec, backSpec];
      face(front, frontSpec);
      face(back, backSpec);
      card.dataset.flipped = '0';
      show(false);
    },
    flip(force) {
      const next = force === undefined ? !api.flipped : Boolean(force);
      card.dataset.flipped = next ? '1' : '0';
      show(next);
      if (onFlip) onFlip(next);
      return next;
    },
    /* Reads out the side in view, like the button under the card. */
    speak() {
      const spec = specs[api.flipped ? 1 : 0];
      if (spec && spec.text) speak(spec.text, spec.lang);
    },
  };
  return api;
}

/* Text answer input plus its submit button, wired so Enter always works.
   An empty field is no answer: nothing is submitted, so Enter pressed once
   too often, or held down, cannot count a card as missed. */
export function answerField({ placeholder, submitLabel, onSubmit, autoFocus = true }) {
  const input = el('input', {
    type: 'text', class: 'input', autocomplete: 'off', autocapitalize: 'off',
    autocorrect: 'off', spellcheck: 'false', placeholder,
    'aria-label': placeholder,
  });
  const form = el('form', {
    class: 'answer-form',
    onsubmit: (event) => {
      event.preventDefault();
      if (input.value.trim()) onSubmit(input.value);
    },
  }, input, el('button', { type: 'submit', class: 'btn btn-primary' }, submitLabel));

  if (autoFocus) queueMicrotask(() => input.focus());
  return { root: form, focus: () => input.focus() };
}

const BANNERS = {
  correct: { class: 'banner-good', glyph: 'check', title: 'quiz.correct' },
  almost: { class: 'banner-warn', glyph: 'alert', title: 'quiz.almost' },
  wrong: { class: 'banner-bad', glyph: 'close', title: 'quiz.wrong' },
};

/* An answer accepted despite missing accents still shows its exact spelling,
   which is what the accent flag from grade() is for. */
export function feedbackBanner(verdict, { expected, accent, lang } = {}) {
  const spec = BANNERS[verdict] || BANNERS.wrong;
  const answerKey = verdict === 'correct' ? 'quiz.spelling' : 'quiz.expected';
  return el('div', { class: 'banner ' + spec.class, role: 'status', 'aria-live': 'polite' },
    icon(spec.glyph),
    el('div', { class: 'banner-body' },
      el('strong', { class: 'banner-title' }, t(spec.title)),
      expected ? interpolateNode(answerKey, 'answer', cardText(expected, lang)) : null,
      accent && verdict !== 'correct' ? el('small', {}, ' ', t('quiz.accentNote')) : null));
}

/* The typed answer, kept on screen read only once it has been graded. */
export function typedAnswer(value) {
  return el('div', { class: 'answer-form' },
    el('input', {
      type: 'text', class: 'input', readonly: true,
      value, 'aria-label': t('write.answerPlaceholder'),
    }));
}

/* What follows an answer in quiz and write: the verdict, the expected answer
   when it was missed, an optional note, the "I had it" claim when one is
   offered, and Continue, which takes the focus. result is what gradeAny()
   returned for a typed answer: its answer, the one the learner came closest
   to, may belong to another card with the same prompt, and is the one shown. */
export function answerFeedback({ correct, result, expected, lang, note, onOverride, onContinue }) {
  const verdict = correct ? (result && result.verdict === 'almost' ? 'almost' : 'correct') : 'wrong';
  const accent = Boolean(result && result.accent);
  const answer = (result && result.answer) || expected;
  const next = el('button', { type: 'button', class: 'btn btn-primary btn-lg', onclick: onContinue },
    t('common.continue'), icon('right'));
  queueMicrotask(() => next.focus());
  return el('div', {},
    feedbackBanner(verdict, {
      expected: verdict === 'correct' && !accent ? null : answer,
      accent,
      lang,
    }),
    note ? el('p', { class: 'field-hint', style: { marginTop: '8px' } }, note) : null,
    el('div', { class: 'study-nav', style: { marginTop: '18px' } },
      onOverride && !correct
        ? el('button', { type: 'button', class: 'btn', onclick: onOverride }, icon('check'), t('quiz.override'))
        : null,
      next));
}

export function summaryPanel({ score, scoreLabel, title, body, actions, missed, langs }) {
  return el('div', { class: 'summary' },
    score !== undefined ? el('p', { class: 'summary-score' }, score) : null,
    scoreLabel ? el('p', { class: 'summary-label' }, scoreLabel) : null,
    title ? el('h2', {}, title) : null,
    body ? el('p', {}, body) : null,
    el('div', { class: 'summary-actions' }, actions),
    missed && missed.length
      ? el('div', { class: 'panel summary-list' },
          el('h3', {}, t('quiz.missed')),
          el('div', { class: 'card-list' }, missed.map((card) => cardRow(card, langs))))
      : null);
}

export function saveSession(setId, { mode, total, correct, ms }) {
  if (!total) return;
  recordSession(setId, { mode, total, correct, ms });
}

/* Time limits in minutes; 0 is none. */
const LIMITS = [0, 1, 2, 5, 10, 15, 30];
/* The countdown turns red for the last fifth of the time, a minute at most. */
const LOW_SHARE = 0.2;
const LOW_MAX_MS = 60 * 1000;

/* The time limit choice of a setup panel. */
export function timerField(minutes) {
  const select = el('select', { class: 'select' },
    LIMITS.map((value) => el('option', { value: String(value) },
      value ? tn('quiz.minutes', value) : t('quiz.noTimer'))));
  select.value = String(minutes);
  return {
    root: el('label', { class: 'field' }, el('span', {}, t('quiz.timer')), select),
    get value() { return Number(select.value); },
  };
}

/* A countdown from minutes, drawn in node, that calls onEnd once when the
   time is out. Leaving the page stops it too. */
export function countdown(minutes, onEnd) {
  const limit = minutes * 60 * 1000;
  const deadline = Date.now() + limit;
  const node = el('p', { class: 'quiz-timer', role: 'timer' });
  const ticker = setInterval(tick, 250);
  const stop = () => clearInterval(ticker);
  onCleanup(stop);

  function tick() {
    const left = deadline - Date.now();
    if (left <= 0) {
      stop();
      onEnd();
      return;
    }
    /* Whole seconds rounded up, so the clock never reads 0:00 with time left. */
    node.textContent = t('quiz.timeLeft', { time: formatDuration(Math.ceil(left / 1000) * 1000) });
    node.dataset.low = left <= Math.min(LOW_MAX_MS, limit * LOW_SHARE) ? '1' : '0';
  }

  tick();
  return { node, stop };
}

/* The digit of a key, or 0. The digit row of an AZERTY keyboard gives & or é
   without Shift, so the place of the key counts when its sign is none. */
export function digitOf(event) {
  if (/^[1-9]$/.test(event.key)) return Number(event.key);
  const place = event.shiftKey ? null : /^Digit([1-9])$/.exec(event.code || '');
  return place ? Number(place[1]) : 0;
}

const ACTIVATABLE = 'button, a[href]';

/* Document level shortcuts for a study mode, taken back down when the route
   changes. Typing in a field is never intercepted, and Enter or Space on a
   focused control is left to that control: the browser already activates it,
   so handling the key here as well would fire the action twice. */
export function bindKeys(handler) {
  const listener = (event) => {
    if (event.metaKey || event.ctrlKey || event.altKey) return;
    const target = event.target;
    const tag = target && target.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
    if ((event.key === 'Enter' || event.key === ' ')
      && target instanceof Element && target.closest(ACTIVATABLE)) return;
    handler(event);
  };
  document.addEventListener('keydown', listener);
  onCleanup(() => document.removeEventListener('keydown', listener));
}
