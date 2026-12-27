/* Self contained smoke test. Open tests/harness.html from the same server that
   serves the app. The learner's own data is saved aside and put back, so the
   run is safe on a browser that already holds real sets. */

import * as store from '../js/store.js';
import * as srs from '../js/srs.js';
import * as io from '../js/io.js';
import * as text from '../js/text.js';
import * as i18n from '../js/i18n/index.js';
import * as images from '../js/images.js';
import { initTheme } from '../js/theme.js';
import { teardown } from '../js/router.js';

import { homeView } from '../js/views/home.js';
import { setView } from '../js/views/set.js';
import { editorView } from '../js/views/editor.js';
import { statsView } from '../js/views/stats.js';
import { settingsView, shortcutsView } from '../js/views/settings.js';
import { transferView, sharedView } from '../js/views/transfer.js';
import { samplesView } from '../js/views/samples.js';
import { helpView, TYPED } from '../js/views/help.js';
import { flashcardsView } from '../js/modes/flashcards.js';
import { reviewView } from '../js/modes/review.js';
import { learnView } from '../js/modes/learn.js';
import { quizView } from '../js/modes/quiz.js';
import { testView } from '../js/modes/test.js';
import { writeView } from '../js/modes/write.js';
import { matchView } from '../js/modes/match.js';
import { labelsView } from '../js/modes/labels.js';
import { mathReady } from '../js/math.js';
import { cardText } from '../js/study.js';
import { indexCards, buildQuestion } from '../js/question.js';
import { mergeLists } from '../js/merge.js';
import * as chemfig from '../js/chemfig.js';

/* Both keys the app writes, its state and the copy of a payload it could not
   read, are set aside for the run. */
const KEYS = [store.STORAGE_KEY, store.SALVAGE_KEY];
const results = document.getElementById('results');
const summary = document.getElementById('summary');
const main = document.getElementById('main');

/* What the content security policy of the page refused. */
const refused = [];
document.addEventListener('securitypolicyviolation', (event) => {
  refused.push(event.effectiveDirective + ' ' + event.blockedURI);
});

let passed = 0;
let failed = 0;

function row(tag, name, detail) {
  const line = document.createElement('div');
  const badge = document.createElement('span');
  badge.className = 'tag tag-' + tag.toLowerCase();
  badge.textContent = tag;
  line.append(badge, ' ' + name);
  if (detail) {
    const note = document.createElement('span');
    note.className = 'detail';
    note.textContent = '  ' + detail;
    line.append(note);
  }
  results.appendChild(line);
}

function check(name, fn) {
  try {
    const detail = fn();
    row('PASS', name, detail);
    passed++;
  } catch (error) {
    row('FAIL', name, String(error && error.message ? error.message : error));
    failed++;
  }
}

function assert(condition, message) {
  if (!condition) throw new Error(message || 'assertion failed');
}

/* Finds a stat tile by its label and returns its figure, caption and link. */
function statTileIn(node, label) {
  const tile = [...node.querySelectorAll('.stat-tile')]
    .find((candidate) => candidate.querySelector('.stat-label').textContent === label);
  assert(tile, 'tuile absente: ' + label);
  return {
    value: tile.querySelector('.stat-value').textContent,
    sub: tile.querySelector('.stat-sub').textContent,
    link: tile.getAttribute('href'),
  };
}

const VIEWS = {
  home: homeView, set: setView, editor: editorView, stats: statsView,
  settings: settingsView, shortcuts: shortcutsView, transfer: transferView, samples: samplesView,
  shared: sharedView, flashcards: flashcardsView, learn: learnView, review: reviewView,
  quiz: quizView, test: testView, write: writeView, match: matchView, labels: labelsView, help: helpView,
};

async function run() {
  i18n.setLocale('fr');
  initTheme();
  for (const key of KEYS) localStorage.removeItem(key);
  store.load();

  const samples = await (await fetch('../data/samples.json')).json();
  check('charge les jeux d’exemple', () => {
    const count = store.importPayload(samples);
    assert(count === samples.sets.length, 'attendu ' + samples.sets.length + ', obtenu ' + count);
    return count + ' jeux';
  });

  check('chaque jeu d’exemple a son groupe', () => {
    const ids = new Set(samples.groups.map((group) => group.id));
    const orphans = samples.sets.filter((sample) => !ids.has(sample.group)).map((sample) => sample.id);
    assert(!orphans.length, 'sans groupe: ' + orphans.join(', '));
    const empty = [...ids].filter((id) => !samples.sets.some((sample) => sample.group === id));
    assert(!empty.length, 'groupes vides: ' + empty.join(', '));
    return ids.size + ' groupes';
  });

  const set = store.getSet('sample-es-base');
  check('le jeu est complet', () => {
    assert(set && set.cards.length === 30, 'cartes manquantes');
    return set.cards.length + ' cartes';
  });

  check('aller retour avec le stockage', () => {
    store.save();
    store.load();
    assert(store.getSets().length === samples.sets.length, 'jeux perdus');
    assert(store.getSet('sample-es-base').cards.length === 30, 'cartes perdues');
    return 'ok';
  });

  check('l’échelle de Leitner monte et retombe', () => {
    const card = store.getSet(set.id).cards[0];
    assert(srs.isDue(card), 'une carte neuve doit être due');
    store.recordAnswer(set.id, card.id, true);
    assert(card.box === 1, 'boîte ' + card.box);
    assert(!srs.isDue(card), 'ne doit plus être due après une réussite');
    store.recordAnswer(set.id, card.id, true);
    assert(card.box === 1, 'une réussite avant l’échéance ne doit pas la faire monter');
    store.recordAnswer(set.id, card.id, false);
    assert(card.box === 0 && srs.isDue(card), 'un échec doit la ramener aujourd’hui');
    const several = store.recordAnswers(set.id, [[card.id, false], ['absente', true], [card.id, true]]);
    assert(several[0] === card && several[1] === null && several[2] === card, 'réponses groupées');
    assert(card.seen === 5 && card.box === 1, 'réponses groupées: vues=' + card.seen + ' boîte=' + card.box);
    return 'vues=' + card.seen + ' oublis=' + card.lapses;
  });

  check('correction des réponses écrites', () => {
    assert(text.grade('ecole', 'école').verdict === 'correct', 'accent');
    assert(text.grade('ecolle', 'école').verdict === 'almost', 'faute de frappe');
    assert(text.grade('chat', 'école').verdict === 'wrong', 'réponse fausse');
    assert(text.grade('ecole', 'école', { accents: false }).verdict === 'almost', 'accents stricts');
    assert(text.grade('auto', 'voiture / auto').verdict === 'correct', 'variante');
    assert(text.grade('Romes', 'Rome').verdict === 'wrong', 'mot court rallongé');
    assert(text.grade('Pari', 'Paris').verdict === 'almost', 'lettre oubliée');
    assert(text.grade('ordinatr', 'ordinateur').verdict === 'almost', 'deux fautes sur un mot long');
    assert(text.grade('km/h', 'km/h').verdict === 'correct', 'réponse entière avec une barre');
    assert(text.grade('h', 'km/h').verdict === 'wrong', 'morceau de réponse');
    assert(text.grade('collègue', 'collègue (m/f)').verdict === 'correct', 'précision entre parenthèses');
    assert(text.grade('Maroc', 'Le Maroc').verdict === 'correct', 'article oublié');
    assert(text.grade('le Maroc', 'Maroc').verdict === 'correct', 'article en trop');
    assert(text.grade('eau', 'l’eau').verdict === 'correct', 'article élidé oublié');
    assert(text.grade('bill', 'the bill', { lang: 'en' }).verdict === 'correct', 'article anglais oublié');
    assert(text.grade('huis', 'het huis', { lang: 'nl' }).verdict === 'wrong', 'article néerlandais exigé');
    assert(text.grade('casa', 'la casa', { lang: 'it' }).verdict === 'wrong', 'article italien exigé');
    assert(text.grade('peu', 'un peu').verdict === 'wrong', 'article indéfini exigé');
    assert(text.grade('heureux', 'heureux, heureusement').verdict === 'almost', 'une réponse sur deux');
    assert(text.grade('heureusement, heureux', 'heureux, heureusement').verdict === 'correct', 'liste dans le désordre');
    assert(text.grade('heureux, triste', 'heureux, heureusement').verdict === 'wrong', 'liste avec une erreur');
    assert(text.grade('coeur', 'cœur').verdict === 'correct', 'ligature');
    assert(text.grade('leau', 'l’eau').verdict === 'correct', 'apostrophe omise');
    assert(text.grade('bonjour', '« bonjour »').verdict === 'correct', 'guillemets');
    assert(text.grade('?', '?').verdict === 'correct', 'ponctuation seule');
    assert(text.grade('C', 'C#').verdict === 'wrong', 'symbole qui compte');
    assert(text.grade('314', '3,14').verdict === 'wrong', 'virgule décimale oubliée');
    assert(text.grade('3.14', '3,14').verdict === 'correct', 'point pour virgule');
    assert(text.grade('1000', '1 000').verdict === 'correct', 'espace des milliers');
    assert(text.grade('0,01', '0,001').verdict === 'wrong', 'chiffre en moins');
    assert(text.grade('100 000', '1 000 000').verdict === 'wrong', 'zéro en moins');
    assert(text.grade('1000000', '1 000 000').verdict === 'correct', 'grand nombre sans espaces');
    assert(text.grade('5', '-5').verdict === 'wrong', 'signe moins oublié');
    assert(text.grade('14 juillet 1790', '14 juillet 1789').verdict === 'wrong', 'chiffre faux dans une phrase');
    assert(text.grade('14 juilet 1789', '14 juillet 1789').verdict === 'almost', 'lettre oubliée à côté d’un nombre');
    assert(text.grade('2x+1', '2(x+1)').verdict === 'wrong', 'parenthèses d’une formule');
    assert(text.grade('xy', 'x-y').verdict === 'wrong', 'signe moins d’une formule');
    assert(text.grade('2 ( x + 1 )', '2(x+1)').verdict === 'correct', 'espaces dans une formule');
    assert(text.grade('pi*r^2', 'πr²').verdict === 'correct', 'symboles tapés au clavier');
    assert(text.grade('sqrt(2)', '√2').verdict === 'correct', 'racine tapée au clavier');
    assert(text.grade('H2O', 'H₂O').verdict === 'correct', 'indice tapé au clavier');
    assert(text.grade('sin(x)', '−sin(x)').verdict === 'wrong', 'signe moins devant une fonction');
    assert(text.grade('-sin x', '−sin(x)').verdict === 'correct', 'fonction sans parenthèses');
    assert(text.grade('u/u', "u'/u").verdict === 'wrong', 'prime oublié');
    assert(text.grade('u′/u', "u'/u").verdict === 'correct', 'prime tapé');
    assert(text.grade('y', 'y / e').verdict === 'correct', 'variantes d’une seule lettre');
    assert(text.grade('α', 'α (Α)').verdict === 'correct', 'précision après une seule lettre');
    assert(text.grade('u', 'u/v').verdict === 'wrong', 'division prise pour des variantes');
    assert(text.grade('ab/c', 'a - b / c').verdict === 'wrong', 'formule écrite avec des espaces');
    assert(text.grade('x^(n-1)', 'xⁿ⁻¹').verdict === 'correct', 'exposant entre parenthèses');
    assert(text.grade('x^n-1', 'xⁿ⁻¹').verdict === 'wrong' && text.grade('x^n+1', 'xⁿ⁺¹').verdict === 'wrong', 'exposant sans parenthèses');
    assert([['x^ {2}', 'x²'], ['SO4^ {2-}', 'SO₄²⁻'], ['x_ {2}', 'x₂'], ['e^ {x_ {0}}', 'e^{x_{0}}']].every(([typed, card]) => text.grade(typed, card).verdict === 'correct'), 'espace avant l’accolade d’un exposant');
    assert(text.plain('$x \\geqslant 0$') === 'x ≥ 0' && text.plain('$x \\leqslant 0$') === 'x ≤ 0' && text.grade('x >= 0', '$x \\geqslant 0$').verdict === 'correct', 'inégalités penchées');
    assert(text.plain('$\\mathbb{N}^*$') === 'ℕ*' && [['N*', '$\\mathbb{N}^*$'], ['N^*', '$\\mathbb{N}^*$'], ['N*', 'ℕ*'], ['z*', '$z^*$'], ['R_+^*', '$\\mathbb{R}_+^*$'], [' *  * H₂O *  * ', '**H₂O**']]
      .every(([typed, card]) => text.grade(typed, card).verdict === 'correct')
      && [['N', 'ℕ*'], ['N', '$\\mathbb{N}^*$'], ['a', 'a*']].every(([typed, card]) => text.grade(typed, card).verdict === 'wrong')
      && text.grade('2*3', '2·3').verdict === 'correct' && text.grade('x*y', 'xy').verdict === 'correct', 'étoile qui termine un terme');
    assert([['2|x|', '2·|x|'], ['2|x|', '$2 \\times |x|$'], ['(x+1)|a|', '(x+1)·|a|'], ['|z1z2| = |z1||z2|', '$|z_1 z_2| = |z_1| \\cdot |z_2|$']]
      .every(([typed, card]) => text.grade(typed, card).verdict === 'correct'), 'produit avant une barre de valeur absolue');
    assert([['u : N -> R', 'u : ℕ* → ℝ'], ['N ∪ {0}', '$\\mathbb{N}^* \\cup \\{0\\}$'], ['z + 1', '$z^* + 1$'], ['2 - 3', '2 × −3'], ['a - b', 'a·−b']]
      .every(([typed, card]) => text.grade(typed, card).verdict === 'wrong')
      && [['z^* + 1', '$z^* + 1$'], ['2*-3', '2 × −3'], ['2x', '2·x'], ['2(x+1)', '2·(x+1)']].every(([typed, card]) => text.grade(typed, card).verdict === 'correct'), 'étoile avant un signe');
    assert([['6,02.10^23', '6,02·10²³'], ['1,6.10^-19 C', '1,6·10⁻¹⁹ C'], ['6.02.10^23', '6,02×10²³'], ['6,02 .10^23 mol^-1', '6,02·10²³ mol⁻¹'], ['²,5.5', ' ²,5 .5']]
      .every(([typed, card]) => text.grade(typed, card).verdict === 'correct') && text.grade('6,0210^23', '6,02·10²³').verdict === 'wrong', 'point de multiplication après un nombre décimal');
    assert(text.grade('J.mol^-1.K^-1', 'J·mol⁻¹·K⁻¹').verdict === 'correct' && text.grade('NH3 . H2O', '$\\ce{NH3.H2O}$').verdict === 'correct'
      && text.typeset('H2O.Le sel', true) === 'H₂O.Le sel' && text.typeset('Fe.)5H2O', true) === 'Fe.)₅H₂O' && text.grade('1.5x', '15x').verdict === 'wrong', 'point de produit après un chiffre');
    for (const [typed, expected, verdict] of [['0.5', '.5', 'correct'], ['5', '.5', 'wrong'], ['0,5', '.5', 'correct'], ['-0.5', '-.5', 'correct'], ['5', '-.5', 'wrong'],
      ['x = 0.5', 'x = .5', 'correct'], ['x = 5', 'x = .5', 'wrong'], ['art.5', 'art. 5', 'correct'], ['0.5, 0.25', '.5, .25', 'correct'], [' - .5', '-.5', 'correct'], ['. 5', '.5', 'correct'], ['5', '. 5', 'wrong'],
      ['x = ,5', 'x = 0,5', 'correct'], ['x = 5', 'x = ,5', 'wrong'], ['Na^(+).5H2O', 'Na⁺.5H2O', 'correct'], ['C^(-).5H2O', 'C⁻·5H₂O', 'correct'],
      ['e^(-).5x', 'e^-0.5x', 'correct'], ['OH^(-), 2H^(+)', 'OH⁻, 2H⁺', 'correct'], ['OH^-,2H^+', 'OH⁻, 2H⁺', 'correct'], ['OH-, 2H+', 'OH⁻, 2H⁺', 'correct'],
      ['OH^-.2H^+', 'OH⁻, 2H⁺', 'wrong'], ['OH-.2H+', 'OH⁻, 2H⁺', 'wrong'], ['OH^-0,2H^+', 'OH⁻, 2H⁺', 'wrong']]) {
      assert(text.grade(typed, expected).verdict === verdict, 'point en tête d’un nombre: ' + typed + ' pour ' + expected);
    }
    assert(text.grade('A <- B', '$\\ce{A <- B}$').verdict === 'correct' && text.grade('A <-[T] B', '$\\ce{A <-[T] B}$').verdict === 'correct'
      && text.grade('chaud <=> froid', 'chaud ⇔ froid').verdict === 'correct' && text.grade('A -> B', 'A ← B').verdict === 'wrong'
      && text.grade('<', '←').verdict === 'wrong' && text.grade('cheval < chevaux', 'cheval ← chevaux').verdict !== 'correct'
      && text.grade('compteur <- 0', 'compteur ← 0').verdict === 'correct' && text.grade('x<-1', 'x < -1').verdict === 'correct', 'flèche vers la gauche');
    assert(text.grade('H₂O', 'H2O').verdict === 'correct' && text.grade('H₃O', 'H2O').verdict === 'wrong', 'indice tapé pour une carte en ASCII');
    assert(text.grade('lʼeau', "l'eau").verdict === 'correct' && text.grade('aujourdʼhui', "aujourd'hui").verdict === 'correct', 'apostrophe lettre modificative');
    assert(text.grade('a', '$a \\cdot (b-c)$').verdict === 'wrong' && text.grade('kx', '$-k \\cdot x$').verdict === 'wrong'
      && text.grade('a*(b-c)', 'a·(b−c)').verdict === 'correct' && text.grade('col*legi', 'col·legi').verdict === 'correct', 'point de produit dans une formule');
    assert(text.grade('N⋅m', 'N·m').verdict === 'correct' && text.grade('CuSO₄⋅5H₂O', 'CuSO₄·5H₂O').verdict === 'correct'
      && text.grade('N∙m', 'N·m').verdict === 'correct', 'opérateur point et puce');
    assert(text.grade('f(x)', 'f(x) (fonction)').verdict === 'correct' && text.grade('f', 'f(x) (fonction)').verdict === 'wrong'
      && text.grade('Fe(OH)3', 'Fe(OH)3 (hydroxyde de fer)').verdict === 'correct' && text.grade('ami', 'ami(e)').verdict === 'correct'
      && text.grade('ami', 'ami(e)(s)').verdict === 'correct' && text.grade('directeur', 'directeur(-trice)').verdict === 'correct'
      && text.grade('f', 'f(x)(y)').verdict === 'wrong'
      && text.grade('voiture', 'voiture / auto (familier)').verdict === 'correct', 'précision d’un texte après un espace');
    assert(text.grade('ker', 'ker(f)').verdict === 'wrong' && text.grade('max', 'max(a)').verdict === 'wrong' && text.grade('ker(f)', 'ker(f)').verdict === 'correct', 'nom d’opérateur collé à ses parenthèses');
    assert(text.grade('3', '3 (mod 7)').verdict === 'wrong' && text.grade('x', 'x (mod 2)').verdict === 'wrong', 'modulo gardé dans un texte');
    assert(text.grade('a ≡ b', 'a ≡ b (mod n)').verdict === 'wrong' && text.grade('a = b', 'a = b (modulo n)').verdict === 'wrong'
      && text.grade('x+1', 'x+1 (modèle)').verdict === 'correct', 'modulo gardé');
    assert(text.grade('det', 'det (A+B)').verdict === 'wrong' && text.grade('max', 'max (a+b, c)').verdict === 'wrong'
      && text.grade('50 km/h', '50 km/h (max)').verdict === 'correct', 'nom d’opérateur avant ses parenthèses');
    assert(text.grade('xe^x', 'xeˣ').verdict === 'correct' && text.grade('Ce^(kt)', 'Ceᵏᵗ').verdict === 'correct'
      && text.grade('XIX^e siècle', 'XIXᵉ siècle').verdict === 'correct' && text.grade('xe^x', text.typeset('xe^x')).verdict === 'correct', 'exposant d’une lettre après une lettre');
    assert(text.grade('2^10', '210').verdict === 'wrong' && text.grade('10^3', '103').verdict === 'wrong' && text.grade('1_0', '10').verdict === 'wrong', 'exposant entre deux chiffres');
    assert(text.grade('v_ max', 'v_max').verdict === 'correct' && text.grade('K_ sp', 'K_sp').verdict === 'correct', 'espace après un tiret bas');
    assert(text.grade('V_max', 'V_{max}').verdict === 'correct' && text.grade('V_{max}', 'V_max').verdict === 'correct'
      && text.grade('E_cin', 'E_{cin}').verdict === 'correct' && text.grade('K_sp', 'Kₛₚ').verdict === 'correct', 'indice d’un texte avec ou sans accolades');
    assert(text.grade('K_{sp}', 'Kₛₚ').verdict === 'correct' && text.grade('Ksp', 'Kₛₚ').verdict === 'correct' && text.grade('Ksq', 'Kₛₚ').verdict === 'wrong', 'lettres abaissées tapées');
    assert(text.grade("f'", 'f′').verdict === 'correct' && text.grade('f', 'f′').verdict === 'wrong' && text.grade("(uv)'", '(uv)′').verdict === 'correct', 'prime seul');
    assert(text.grade('f’(x)', 'f′(x)').verdict === 'correct' && text.grade("l'ion Na+", 'l’ion Na⁺').verdict === 'correct', 'apostrophe courbe dans une formule');
    assert(text.grade('A\\B', 'A\\B').verdict === 'correct' && text.grade('C:\\Users', 'C:\\Users').verdict === 'correct'
      && text.grade('\\frac{1}{2}', '1/2').verdict === 'correct', 'barre oblique inverse tapée');
    assert(text.plain('$\\pu{8.314 J K-1 mol-1}$') === '8.314 J K⁻¹ mol⁻¹' && text.plain('$\\pu{1.2e3 kJ}$') === '1.2·10³ kJ'
      && text.grade('8.314 J K^-1 mol^-1', '$\\pu{8.314 J K-1 mol-1}$').verdict === 'correct'
      && text.grade('8.314 J K-1 mol-1', '$\\pu{8.314 J K-1 mol-1}$').verdict === 'correct' && text.plain('$\\pu{8.314JK-1mol-1}$') === '8.314JK⁻¹mol⁻¹'
      && text.plain('$\\pu{J.mol-1.K-1}$') === 'J·mol⁻¹·K⁻¹' && text.plain('$\\pu{kg*m/s2}$') === 'kg·m/s²' && text.plain('$\\pu{m2.5}$') === 'm2.5', 'grandeur de \\pu');
    assert(text.plain('$\\ce{C_{n}-*5H2O}$') === 'Cₙ−·5H₂O' && text.plain('$\\ce{Na_{0.5}-->X}$') === 'Na₀.₅−→X' && text.plain('$\\ce{C_{n}^2-.5H2O}$') === 'Cₙ²⁻.5H₂O', 'liaison après un indice entre accolades dans \\ce');
    assert(text.plain('$\\ce{C_{n}+O2}$') === 'Cₙ⁺O₂' && text.plain('$\\ce{Na_{0.5}+Cl}$') === 'Na₀.₅⁺Cl' && text.plain('$\\ce{H_{2}+O}$') === 'H₂⁺O', 'plus après un indice entre accolades dans \\ce');
    assert(text.plain('$\\ce{H2 +.5O2}$') === 'H₂ +.5O₂' && text.plain('$\\ce{H2+.5O2}$') === 'H₂⁺·5O₂', 'signe collé à un coefficient commencé par son point dans \\ce');
    assert(text.plain('$\\ce{H2 + .5O2 -> H2O}$') === 'H₂ + .5O₂ → H₂O' && text.plain('$\\ce{CaSO4..5H2O}$') === 'CaSO₄·.5H₂O' && text.plain('$\\ce{O...5}$') === 'O···5'
      && text.grade('5H2O', '$\\ce{.5H2O}$').verdict === 'wrong' && text.grade('0.5H2O', '$\\ce{.5H2O}$').verdict === 'correct', 'coefficient commencé par son point dans \\ce');
    assert(['Na^{+}.nH2O', 'Cl^{-}.nH2O', 'OH^(-).nNH3'].every((source) => text.grade(source, text.typeset(source)).verdict === 'correct')
      && text.grade('e^(x.y)', 'eˣʸ').verdict === 'correct', 'point après une charge entre accolades');
    assert(text.grade('eau', 'lʼeau', { lang: 'fr' }).verdict === 'correct' && text.grade('eau', 'l’eau', { lang: 'fr' }).verdict === 'correct', 'article élidé avec une apostrophe modificative');
    assert(text.grade('x <= 1', 'x ⩽ 1').verdict === 'correct' && text.grade('x ⩾ 1', '$x \\geqslant 1$').verdict === 'correct' && text.grade('x < 1', 'x ⩽ 1').verdict === 'wrong', 'signes inclinés à la française');
    assert(text.grade('x 1', 'x – 1').verdict === 'wrong' && text.grade('x - 1', 'x – 1').verdict === 'correct' && text.grade('Paris Lyon', 'Paris – Lyon').verdict === 'correct', 'moins en tiret demi-cadratin');
    assert(text.grade('u/u', 'u’/u').verdict === 'wrong' && text.grade('u′/u', 'u’/u').verdict === 'correct' && text.grade('leau', 'l’eau').verdict === 'correct'
      && text.grade('u/u', 'uʼ/u').verdict === 'wrong' && text.grade('u′/u', 'uʼ/u').verdict === 'correct', 'prime en apostrophe courbe');
    assert(text.grade('x*_2', text.typeset('x*_2')).verdict === 'correct' && text.grade('N*', 'ℕ*').verdict === 'correct', 'étoile avant un indice tapé');
    assert(text.grade(') -', ') -').verdict === 'correct' && text.grade('?', '?').verdict === 'correct' && text.grade('!', '?').verdict === 'wrong', 'carte de ponctuation seule');
    assert(text.grade('X- ray', 'X-ray').verdict === 'correct' && text.grade('Co- auteur', 'Co-auteur').verdict === 'correct'
      && text.grade('Cl- monoatomique', 'Cl mono-atomique').verdict === 'wrong', 'trait d’union suivi d’une espace');
    assert(text.grade('CL : ANION MONO-ATOMIQUE', 'Cl- : anion mono-atomique').verdict === 'wrong' && text.grade('CL-ET F-', 'Cl- et F-').verdict === 'correct'
      && text.grade('MONO-ATOMIQUE', 'O- monoatomique').verdict === 'wrong', 'trait d’union en capitales');
    assert(text.grade('cl-et f-', 'Cl- et F-').verdict === 'correct' && text.grade('lesionsCl-etOH-', 'les ions Cl- et OH-').verdict === 'correct'
      && text.grade('mono-atomique', 'O- monoatomique').verdict === 'wrong', 'moins d’un ion collé au mot suivant');
    assert([['Cl : anion mono-atomique', 'Cl- : anion mono-atomique'], ['peut-être Cl', 'peut-être Cl-'], ['F-, Cl (mono-atomiques)', 'F, Cl (mono-atomiques)'], ['Cl- monoatomique', 'Cl mono-atomique'], ['Cl : anion mono-atomique', 'Cl- : anion monoatomique']].every(([typed, card]) => text.grade(typed, card).verdict === 'wrong')
      && [['F-etCl-', 'F- et Cl-'], ['co- et ex-', 'Co- et Ex-'], ['Cl-etF- monoatomiques', 'Cl- et F- mono-atomiques']].every(([typed, card]) => text.grade(typed, card).verdict === 'correct'), 'trait d’union d’un mot et moins d’un ion');
    assert([['Re', 'Re(z)'], ['ch', 'ch(x)'], ['ker', 'ker(f)'], ['abs', 'abs(x)'], ['tr', 'tr(A)'], ['rot', 'rot(F)'], ['div', 'div(F)'], ['ent', 'ent(x)']].every(([typed, card]) => text.grade(typed, card).verdict === 'wrong') && text.grade('ami', 'ami(e)').verdict === 'correct'
      && text.grade('ami', 'AMI(E)').verdict === 'correct' && text.grade('P', 'P(A)').verdict === 'wrong'
      && text.grade('rang', 'rang(s)').verdict === 'correct' && text.grade('sec', 'sec(s)').verdict === 'correct' && text.grade('sec', 'sec(x)').verdict === 'wrong'
      && text.grade('ID', 'ID(s)').verdict === 'correct' && text.grade('Re', 'Re(s)').verdict === 'wrong' && text.grade('KER', 'KER(f)').verdict === 'wrong'
      && text.grade('floor', 'floor(x)').verdict !== 'correct' && text.grade('re', 'Re(s)').verdict === 'wrong'
      && text.grade('cheveu', 'CHEVEU(X)').verdict === 'correct' && text.grade('chlorure de fer', 'CHLORURE DE FER(III)').verdict === 'wrong', 'argument d’un nom d’opérateur');
    assert(['S = 1', 'x ∈ 3'].every((typed, i) => text.grade(typed, ['S = {1}', 'x ∈ {3}'][i]).verdict === 'wrong') && text.grade('Fe^3+', '{Fe}^{3+}').verdict === 'correct', 'accolades d’un ensemble à un élément');
    assert(text.typeset('x^1.5') === 'x^1.5' && text.typeset('CuSO_4.5H2O') === 'CuSO₄.5H2O' && text.grade('x^(1.5)', 'x^1.5').verdict === 'correct'
      && text.grade('x^{1.5}', 'x^1.5').verdict === 'correct', 'puissance décimale laissée comme tapée');
    assert(['u_{n}^2 3x', 'H2O_{(l)}^14 6C'].every((source) => text.typeset(text.typeset(source)) === text.typeset(source)) && text.typeset('u_{n}^2 3x') === 'uₙ² 3x', 'notation stable après une accolade');
    assert(text.typeset('H2O_{ (l) }') === 'H2O(l)' && text.grade('H2O_{(l)}', 'H2O_{ (l) }').verdict === 'correct'
      && text.grade('Cu^{2+}_{(aq)}', 'Cu^{2+}_{ (aq) }').verdict === 'correct', 'état en indice avec des espaces');
    assert(text.plain('$\\ce{SO4^-2.5H2O}$') === 'SO₄⁻2.5H₂O' && text.plain('$\\ce{CO3^-2.5}$') === 'CO₃⁻2.5', 'nombre décimal après un moins levé qui suit un indice dans \\ce');
    assert(text.plain('$\\ce{Fe^-3.5H2O}$') === 'Fe₃⁻·5H₂O' && text.plain('$\\ce{Fe++3.5H2O}$') === 'Fe₃⁺⁺·5H₂O' && text.plain('$\\ce{Cl-3.5H2O}$') === 'Cl-3.5H₂O', 'point d’hydrate après un moins levé ou une suite de plus');
    assert(['\\ce{Fe+3.5H2O}', '\\ce{Fe^+3.5H2O}', '\\ce{Fe^{+}3.5H2O}'].every((tex) => text.plain('$' + tex + '$') === 'Fe₃⁺·5H₂O')
      && text.plain('$\\ce{CaSO4.0.5H2O}$') === 'CaSO₄·0.5H₂O' && text.plain('$\\ce{^{+}0.5+3}$') === '⁺0.5+3', 'point d’hydrate après une charge');
    assert(text.plain('$\\pu{1.23(4)e5 m}$') === '1.23(4)·10⁵ m' && text.plain('$\\pu{(1.2)e3 kJ}$') === '(1.2)e³ kJ', 'exposant après une incertitude entre parenthèses dans \\pu');
    assert(text.plain('$\\pu{0.6 W//(m.K)}$') === '0.6 W/(m·K)' && text.grade('0.6 W/(m.K)', '$\\pu{0.6 W//(m.K)}$').verdict === 'correct', 'fraction de \\pu déjà entre parenthèses');
    assert(text.plain('$\\pu{4.18 J//g.K}$') === '4.18 J/(g·K)' && text.plain('$\\pu{123 kJ//mol}$') === '123 kJ/mol' && text.plain('$\\pu{1 J/g.K}$') === '1 J/g·K'
      && text.grade('4.18 J/(g.K)', '$\\pu{4.18 J//g.K}$').verdict === 'correct', 'fraction de \\pu à plusieurs unités en bas');
    assert(text.plain('$\\pu{1.2+/-0.1 m}$') === '1.2±0.1 m' && text.plain('$\\pu{+-0.1 m}$') === '±0.1 m' && text.plain('$\\pu{m +- 1}$') === 'm +- 1', 'plus ou moins de \\pu');
    assert([['\\pu{1.2 e3 g/L}', '1.2 10³ g/L'], ['\\pu{e3 g}', '10³ g'], ['\\pu{1 g/e3 L}', '1 g/10³ L'], ['\\pu{1.2 e3 g}', '1.2 e³ g'],
      ['\\pu{1.2\\,e3 g/L}', '1.2 e³ g/L'], ['\\pu{1.5{}e3 m}', '1.5 e³ m'], ['\\pu{1.2(3) e3 g/L}', '1.2(3) 10³ g/L'], ['\\pu{1.2+-0.1 e3 g/L}', '1.2±0.1 10³ g/L']].every(([tex, read]) => text.plain('$' + tex + '$') === read)
      && text.grade('1.2 10^3 g/L', '$\\pu{1.2 e3 g/L}$').verdict === 'correct' && text.grade('1.2·10^3 g/L', '$\\pu{1.2 e3 g/L}$').verdict === 'correct'
      && text.grade('1.210^3 g/L', '$\\pu{1.2 e3 g/L}$').verdict === 'wrong', 'puissance de dix en tête d’un côté de \\pu');
    assert(['6.02e23 mol^-1', '6.02*10^23 mol-1', '6.02x10^23 mol^-1'].every((typed) => text.grade(typed, '$\\pu{6.02e23 mol-1}$').verdict === 'correct')
      && ['6.02e23 mol1', '6.02e23 mol', '6.02e22 mol^-1'].every((typed) => text.grade(typed, '$\\pu{6.02e23 mol-1}$').verdict === 'wrong'), 'notations mêlées pour \\pu');
    assert(text.plain('$\\pu{123 kJ//mol}$') === '123 kJ/mol' && text.grade('123 kJ/mol', '$\\pu{123 kJ//mol}$').verdict === 'correct', 'fraction de \\pu');
    assert(text.plain('$\\pu{1.5 \\AA}$') === '1.5 Å' && text.grade('1,5 Å', '$1.5\\,\\AA$').verdict === 'correct', 'ångström');
    assert(text.grade('1 μm-1', '$\\pu{1 \\mu m-1}$').verdict === 'correct' && text.grade('^4_2α', '$\\ce{^4_2\\alpha}$').verdict === 'correct'
      && text.grade('1 mm-1', '$\\pu{1 \\mu m-1}$').verdict === 'wrong', 'source tapée avec les signes de ses commandes');
    for (const [typed, expected] of [['.5', '(.5)'], ['.5', '« .5 »'], ['√.5', '√(.5)'], ['√0.5', '√.5'], ['ln.5', 'ln .5'], ['environ.5L', 'environ .5 L']]) {
      assert(text.grade(typed, expected).verdict === 'correct', 'zéro d’un nombre qui commence par son point: ' + typed);
    }
    assert(text.grade('5', '(.5)').verdict !== 'correct' && text.grade('5', '( .5)').verdict !== 'correct', 'point gardé avant un nombre');
    assert(text.grade('Cl⁻', 'Cl-').verdict === 'correct' && text.grade('Cl', 'Cl-').verdict === 'wrong' && text.grade('NO3', 'NO3-').verdict === 'wrong'
      && text.grade('Cl-', 'Cl').verdict === 'wrong' && text.grade('NO3-', 'NO3').verdict === 'wrong'
      && text.grade('Cl-·Fe', 'Cl−·Fe').verdict === 'correct' && text.grade('pôle -', 'pôle −').verdict === 'correct' && text.grade('5', '−5').verdict === 'wrong'
      && text.grade('F, Cl', 'F-, Cl-').verdict === 'wrong' && text.grade('F et Cl', 'F- et Cl-').verdict === 'wrong'
      && text.grade('Cl-, F-', 'F-, Cl-').verdict === 'correct' && text.grade('F-etCl-', 'F- et Cl-').verdict === 'correct'
      && text.grade('Ex-', 'ex-').verdict === 'correct' && text.grade('ANTI-', 'anti-').verdict === 'correct'
      && text.grade('pré', 'pré-').verdict === 'correct' && text.grade('ment', '-ment').verdict === 'correct', 'ion seul écrit en texte');
    assert(['Cl-.', '(Cl-)', '« Cl- »', 'Cl- !'].every((card) => text.grade('Cl-', card).verdict === 'correct')
      && [['Cl', 'Cl-.'], ['chlorure (Cl)', 'chlorure (Cl-)'], ['F- et Cl', 'F- et Cl-.'], ['Cl-.', 'Cl'], ['(Cl-)', 'Cl']].every(([typed, card]) => text.grade(typed, card).verdict === 'wrong')
      && text.grade('chlorure', 'chlorure (Cl-)').verdict === 'correct' && text.grade('directeur', 'directeur(-trice)').verdict === 'correct', 'ion entouré de ponctuation');
    assert([['F– et Cl–', 'F- et Cl-'], ['F⁻ et Cl⁻', 'F- et Cl-'], ['chlorure (Cl–)', 'chlorure (Cl-)'], ['ion chlorure Cl⁻', 'ion chlorure Cl-'], ['Cl-', 'Cl–']]
      .every(([typed, card]) => text.grade(typed, card).verdict === 'correct')
      && [['F– et Cl', 'F- et Cl-'], ['Cl–', 'Cl'], ['Cl⁻', 'Cl'], ['Cl', 'Cl–']].every(([typed, card]) => text.grade(typed, card).verdict === 'wrong'), 'moins d’un ion tapé en tiret ou en exposant');
    assert([['CH3COOH/CH3COO', 'CH3COOH/CH3COO-'], ['Cl2/Cl', 'Cl2/Cl-']].every(([typed, card]) => text.grade(typed, card).verdict === 'wrong')
      && text.grade('CH3COOH/CH3COO-', 'CH3COOH/CH3COO-').verdict === 'correct' && text.grade('km/h', 'km/h').verdict === 'correct', 'ion après une barre oblique');
    assert([['F-, Cl-', 'F, Cl'], ['F- et Cl-', 'F et Cl'], ['Cl- et Na', 'Cl et Na']].every(([typed, card]) => text.grade(typed, card).verdict === 'wrong')
      && [['F- et Cl-', 'F- et Cl-'], ['Cl-, F-', 'F-, Cl-'], ['co- et ex-', 'Co- et Ex-'], ['pays-bas', 'Pays-Bas']].every(([typed, card]) => text.grade(typed, card).verdict === 'correct'), 'ions tapés pour des éléments');
    assert([['ADN-> ARN', 'ADN → ARN'], ['ADN-> ARN', text.typeset('ADN-> ARN')], ['CO2-> gaz', text.typeset('CO2-> gaz')], ['ADN -> ARN', 'ADN → ARN']].every(([typed, card]) => text.grade(typed, card).verdict === 'correct'), 'flèche collée à un mot');
    assert([['Cl -', 'Cl'], ['Cl ⁻', 'Cl'], ['F -, Cl -', 'F, Cl'], ['F, Cl', 'F -, Cl -']].every(([typed, card]) => text.grade(typed, card).verdict === 'wrong')
      && [['F -, Cl -', 'F-, Cl-'], ['Paris - Londres', 'Paris - Londres']].every(([typed, card]) => text.grade(typed, card).verdict === 'correct'), 'moins d’un ion tapé après un espace');
    assert([['-sin x', 'sin x'], ['-x', 'x'], ['−sin x', 'sin x'], ['+x', 'x'], ['-LN x', 'ln x'], ['-sinx', 'sin x'], ['-x y', 'x y'], ['-(sin x)', 'sin x'], ['-(a)', 'a'], ['(-x)', 'x'], ['( -x)', 'x'], ['( -sin x)', 'sin x'], ['-sh x', 'sh x'], ['-cotan x', 'cotan x']].every(([typed, card]) => text.grade(typed, card).verdict === 'wrong')
      && [['- pomme', 'pomme'], ['ment', '-ment'], ['-ment', '-ment'], ['-ment', 'ment'], ['-ment', '« -ment »'], ['-x', '« -x »'], ['-Paris', 'Paris'], ["-l'eau", "l'eau"], ['-à demain', 'à demain']]
        .every(([typed, card]) => text.grade(typed, card).verdict === 'correct'), 'signe en tête d’une réponse en texte');
    assert([['xe^-x', 'xeˣ'], ['xe^(-x)', 'xeˣ'], ['xe^{-x}', 'xeˣ'], ['xe⁻ˣ', 'xeˣ'], ['te^-t', 'teᵗ']].every(([typed, card]) => text.grade(typed, card).verdict === 'wrong')
      && [['xe^x', 'xeˣ'], ['xex', 'xeˣ'], ['xe^-x', 'xe⁻ˣ']].every(([typed, card]) => text.grade(typed, card).verdict === 'correct'), 'moins d’un exposant tapé dans un texte');
    {
      const started = performance.now();
      text.grade('^' + ' '.repeat(20000) + 'x', 'chat');
      assert(performance.now() - started < 1000, 'espaces après un accent circonflexe lus en ' + Math.round(performance.now() - started) + ' ms');
    }
    assert([['F^- et Cl^-', 'F- et Cl-'], ['(Cl^-)', '(Cl-)'], ['ion chlorure Cl^-', 'ion chlorure Cl-']].every(([typed, card]) => text.grade(typed, card).verdict === 'correct')
      && [['Cl^{-}', 'Cl'], ['Cl^(-)', 'Cl'], ['F^{-}, Cl^{-}', 'F, Cl'], ['NO3^{-}', 'NO3']].every(([typed, card]) => text.grade(typed, card).verdict === 'wrong'), 'moins tapé après un accent circonflexe dans un texte');
    assert(text.grade('CuSO_{4}·5H2O et CaSO4.2H2O', text.typeset('CuSO_{4}·5H2O et CaSO4.2H2O', true)).verdict === 'correct', 'point d’hydrate après un indice entre accolades');
    assert(text.grade('cuso4*5h2o + na2co3.10h2o', 'CuSO₄·5H₂O + Na₂CO₃·10H₂O').verdict === 'correct'
      && text.grade('CUSO4*5H2O + NA2CO3.10H2O', 'CuSO₄·5H₂O + Na₂CO₃·10H₂O').verdict === 'correct'
      && text.grade('CuSO4.5H2O', 'cuso₄·5h₂o').verdict === 'correct', 'points d’hydrate tapés en minuscules');
    for (const [typed, expected] of [['2*5t^2', '2,5t²'], ['y = 2*5x', 'y = 2,5x'], ['2.5t^2', '2*5t²'], ['2*5T^2', '2,5t²'],
      ['2.3x2', '2·3x₂'], ['2,3x2', '2·3x₂'], ['2*3x2', '2,3x₂']]) {
      assert(text.grade(typed, expected).verdict === 'wrong', 'produit et nombre décimal: ' + typed);
    }
    assert(text.typeset('H2O_{(l)}') === 'H2O(l)' && text.grade('H₂O(l)', text.typeset('H2O_{(l)}', true)).verdict === 'correct'
      && text.grade('NaCl_{(s)}', text.typeset('NaCl_{(s)}')).verdict === 'correct', 'état abaissé écrit par l’éditeur');
    assert(text.grade('1.2e3 kJ', '$$\\pu{1.2e3 kJ}$$').verdict === 'correct' && text.grade('A\\bond{=}B', '$$\\ce{A\\bond{=}B}$$').verdict === 'correct'
      && text.grade('1.2e3 kJ', '$$\\pu{1.2e3 kJ}$').verdict !== 'correct', 'source d’une formule en display');
    assert(text.plain('$\\pu{1 \\mu mol}$') === '1 μmol' && text.plain('$\\pu{25 ^\\circ C}$') === '25 °C'
      && text.plain('$\\pu{10 \\Omega}$') === '10 Ω' && text.grade('25 °C', '$\\pu{25 \\degree C}$').verdict === 'correct', 'commandes dans \\pu');
    assert(text.plain('$\\pu{1.2x10^3 kJ}$') === '1.2×10³ kJ' && text.plain('$\\pu{3 \\times 10^8 m/s}$') === '3×10⁸ m/s'
      && text.grade('1.2×10³ kJ', '$\\pu{1.2x10^3 kJ}$').verdict === 'correct', 'puissance de dix après x dans \\pu');
    assert(text.plain('$\\pu{-3 mol3.°C^{-1}}$') === '-3 mol³·°C⁻¹' && text.plain('$\\pu{.5 A*°C^2}$') === '.5 A·°C²', 'produit avant un degré dans \\pu');
    assert(text.plain('$\\pu{1,5x 10^{-3} +- 0.1}$') === '1,5×10⁻³±0.1' && text.plain('$\\pu{1.5(2) +- 0.1}$') === '1.5(2)±0.1', 'incertitude après un exposant dans \\pu');
    assert(text.plain('$\\pu{1 \\Omega-1}$') === '1 Ω-1' && text.plain('$\\pu{1 Ω-1}$') === '1 Ω⁻¹' && text.plain('$\\pu{1 \\mu m-1}$') === '1 μm⁻¹'
      && text.plain('$\\pu{1~m}$') === '1 m' && text.grade('H2O (l)', '$\\ce{H2O~(l)}$').verdict === 'correct'
      && text.plain('$\\pu{{n} mol}$') === 'n mol' && text.plain('$\\pu{1.5{}e3 m}$') === '1.5 e³ m'
      && text.plain('$\\pu{1 mol\\,\\Omega-1}$') === '1 mol Ω⁻¹' && text.plain('$\\pu{1\\quad\\Omega-1}$') === '1 Ω-1'
      && text.plain('$\\pu{1 mol\\quad\\Omega-1}$') === '1 mol Ω⁻¹' && text.plain('$\\pu{1 \\mathrm{m}2}$') === '1 m²'
      && text.plain('$\\pu{1 mol2\\Omega-1}$') === '1 mol²Ω-1' && text.plain('$\\pu{1 mol^2\\Omega-1}$') === '1 mol²Ω⁻¹'
      && text.grade('1 mol Ω-1', '$\\pu{1 mol\\,\\Omega-1}$').verdict === 'correct' && text.grade('1 mol Ω-1', '$\\pu{1 mol\\quad\\Omega-1}$').verdict === 'correct' && text.grade('1 m-1', '$\\pu{1 \\mathrm{m}-1}$').verdict === 'correct'
      && text.plain('$\\pu{1 k\\Omega-1}$') === '1 kΩ⁻¹' && text.plain('$\\pu{1 \\mu\\Omega-1}$') === '1 μΩ-1', 'pas de puissance après une commande dans \\pu');
    assert(text.plain('$\\pu{1.2+-0.1 m}$') === '1.2±0.1 m' && text.plain('$\\pu{1.0e+3}$') === '1.0·10⁺³' && text.plain('$\\pu{1.2E3 kJ}$') === '1.2×10³ kJ'
      && text.plain('$\\pu{1.2 e3 kJ}$') === '1.2 e³ kJ', 'signes et exposants de \\pu');
    assert(text.plain('$A \\longrightarrow B$') === 'A → B' && text.plain('$A \\xrightarrow{\\Delta} B$') === 'A →[Δ] B'
      && text.grade('A ->[Delta] B', '$A \\xrightarrow{\\Delta} B$').verdict === 'correct', 'flèches longues et annotées');
    assert(text.grade('Zn ->', 'Zn →').verdict === 'correct' && text.grade('cause => effet', 'cause ⇒ effet').verdict === 'correct'
      && text.grade('prix >= cent euros', 'prix ≤ cent euros').verdict === 'wrong', 'signe tapé dans un texte');
    assert(text.grade('5 μmol', '5 µmol').verdict === 'correct' && text.grade('5 µmol', '5 μmol').verdict === 'correct'
      && text.grade('5 mmol', '5 µmol').verdict === 'wrong' && text.textKey('5 µmol') === text.textKey('5 μmol'), 'signe micro et lettre mu');
    for (const [typed, expected] of [['10^(-3)', '10⁻³'], ['10^-3', '10⁻³'], ['10^{-3}', '$10^{-3}$'], ['e^(-x)', 'e⁻ˣ'], ['u_(-1)', 'u₋₁']]) {
      assert(text.grade(typed, expected).verdict === 'correct', 'signe en tête entre parenthèses: ' + typed);
    }
    for (const [typed, expected] of [['e^(-k_1 t)', '$e^{-k_1 t}$'], ['10^(-k_2)', '$10^{-k_2}$'], ['e^{x_1}', '$e^{x_1}$'], ['x_(n_1)', '$x_{n_1}$'],
      ['e^{x_{0}}', '$e^{x_{0}}$'], ['x_(n_(1))', '$x_{n_1}$'], ['a^{b^{c}}', '$a^{b^{c}}$']]) {
      assert(text.grade(typed, expected).verdict === 'correct', 'indice dans un exposant entre parenthèses: ' + typed);
    }
    assert(text.grade('a^(2)*3', 'a²×3').verdict === 'correct' && text.grade('CuSO_{4}*5H2O', 'CuSO₄·5H₂O').verdict === 'correct'
      && text.grade('10^(3)*5', '10³⁵').verdict === 'wrong', 'étoile après un exposant entre parenthèses');
    assert(text.grade('N*m', 'N·m').verdict === 'correct' && text.grade('2*3', '2·3').verdict === 'correct'
      && text.grade('A*', 'A*').verdict === 'correct', 'étoile pour un point de produit dans un texte');
    assert(text.grade('3*14', '3,14').verdict === 'wrong' && text.grade('12*30', '12:30').verdict === 'wrong'
      && text.grade('2.3', '2·3').verdict === 'wrong', 'produit entre deux chiffres');
    for (const [typed, card] of [['你好', '你好！'], ['你好吗?', '你好吗？'], ['你好世界', '你好，世界'], ['はい', 'はい。'],
      ['犬', '犬（いぬ）'], ['ﾃﾚﾋﾞ', 'テレビ'], ['ジョンスミス', 'ジョン・スミス'], ['كيف حالك', 'كيف حالك؟'], ['नमस्ते', 'नमस्ते।'],
      ['１２', '12'], ['２ｘ＋１', '2x+1'], ['車', '車；自動車'], ['好', '好！'], ['人々', '人々（ひとびと）'],
      ['1', '１（いち）'], ['H2O', 'H₂O（水）'], ['。', '。 (maru)'], ['A（2，3）', 'A(2,3)'], ['f(x)', 'f（x）'], ['3、2、5', '2、3、5'], ['。', '。']]) {
      assert(text.grade(typed, card).verdict === 'correct', 'signes d’une autre écriture: ' + typed + ' pour ' + card);
    }
    for (const [typed, card] of [['שלום', 'שָׁלוֹם'], ['ספר', 'סֵפֶר'], ['كتاب', 'كِتَاب']]) {
      const result = text.grade(typed, card, { accents: true });
      assert(result.verdict === 'correct' && result.accent && text.grade(typed, card, { accents: false }).verdict === 'almost', 'voyelles omises: ' + card);
      assert(text.grade(card, card).verdict === 'correct' && !text.grade(card, card).accent, 'voyelles écrites: ' + card);
    }
    for (const [typed, card] of [['ِ', 'َ'], ['.', 'َ'], ['ִ', 'ָ'], ['بِ', 'بَ'], ['ب', 'بَ'], ['أُ', 'أَ'], ['ـِـ', 'ـَـ']]) {
      assert(text.grade(typed, card).verdict === 'wrong' && text.grade(card, card).verdict === 'correct', 'voyelle demandée pour elle-même: ' + typed);
    }
    assert(text.grade('voyelle breve بَ', 'voyelle brève بَ').verdict === 'correct' && text.grade('voyelle brève بِ', 'voyelle brève بَ').verdict === 'wrong'
      && text.grade('أنا و أنت', 'أنا وَ أنت').verdict === 'correct' && text.grade('بِ', 'ب').verdict === 'wrong'
      && text.grade('kasra = بَ', 'kasra = بِ').verdict === 'wrong', 'voyelle isolée parmi des mots');
    assert(text.grade('ملك', 'كِتَاب').verdict === 'wrong' && text.grade('سال', 'سأل', { accents: true, typos: false }).verdict === 'wrong', 'voyelles et lettres');
    assert(text.grade('猫', '犬。').verdict === 'wrong' && text.grade('１３', '12').verdict === 'wrong'
      && text.grade('おはよう', 'おはよう、おはようございます').verdict === 'almost', 'signes d’une autre écriture');
    assert(['，', '.'].every((sign) => text.grade(sign, '、').verdict === 'wrong') && text.grade('『』', '「」').verdict === 'wrong'
      && text.textKey('、') !== text.textKey('，'), 'signes demandés pour eux-mêmes');
    assert(text.grade('5', '5！').verdict === 'wrong' && text.grade('5!', '5！').verdict === 'correct', 'factorielle pleine chasse');
    assert(text.grade('.', '。 (maru)').verdict === 'wrong' && text.grade('2x-1円', '2(x-1)円').verdict === 'wrong', 'signe ou formule à côté d’une autre écriture');
    {
      /* A long typed answer held against a long list is read once. */
      const list = ',\\frac{'.repeat(1500);
      const started = performance.now();
      text.grade(list, list);
      assert(performance.now() - started < 2000, 'liste longue lue une fois: ' + Math.round(performance.now() - started) + ' ms');
    }
    {
      /* The hyphens of a long answer are held against the ions of a long card in one pass. */
      const started = performance.now();
      text.grade('a-'.repeat(10000), 'Cl- '.repeat(5000));
      assert(performance.now() - started < 1000, 'traits d’union et ions lus en ' + Math.round(performance.now() - started) + ' ms');
    }
    {
      /* A long number in a quantity is read once. */
      const started = performance.now();
      text.grade('1'.repeat(20000) + ' Ω', '$\\pu{1 m}$');
      assert(performance.now() - started < 1000, 'nombre long d’une grandeur lu en ' + Math.round(performance.now() - started) + ' ms');
    }
    {
      /* A long text with no bracket is not read again before each sign. */
      const started = performance.now();
      text.grade('x', 'n='.repeat(20000));
      assert(performance.now() - started < 1000, 'charge avant un état lue en ' + Math.round(performance.now() - started) + ' ms');
    }
    {
      /* A long run of raised letters is read once. */
      const started = performance.now();
      text.grade('x', 'x' + 'ⁿ'.repeat(5000));
      assert(performance.now() - started < 1000, 'lettres en exposant lues en ' + Math.round(performance.now() - started) + ' ms');
    }
    {
      /* A long denominator is read in one pass. */
      const below = '$\\frac{1}{' + 'x^{2}+(1+x)'.repeat(8000) + '}$';
      const started = performance.now();
      text.plain(below);
      assert(performance.now() - started < 1000, 'dénominateur long lu en ' + Math.round(performance.now() - started) + ' ms');
    }
    assert(text.grade('2 · 3', '2·3').verdict === 'correct' && text.grade('N * m', 'N·m').verdict === 'correct', 'espaces autour d’un produit');
    assert(text.grade('x^2/2', '$\\frac{x^2}{2}$').verdict === 'correct' && text.grade('[A]/[B]', '$\\frac{[A]}{[B]}$').verdict === 'correct'
      && text.grade('(x+1)/2', '$\\frac{x+1}{2}$').verdict === 'correct' && text.grade('x+1/2', '$\\frac{x+1}{2}$').verdict === 'wrong'
      && text.grade('sqrt(x^2)', '$\\sqrt{x^2}$').verdict === 'correct' && text.grade('sqrt(x)^2', '$\\sqrt{x^2}$').verdict === 'wrong'
      && text.grade('(x^2)^(1/3)', '$\\sqrt[3]{x^2}$').verdict === 'correct'
      && text.grade('1/(2√x)', '$\\frac{1}{2\\sqrt{x}}$').verdict === 'correct' && text.grade('1/2√x', '$\\frac{1}{2\\sqrt{x}}$').verdict === 'wrong'
      && text.grade('1/(x(x^2+1))', '$\\frac{1}{x(x^2+1)}$').verdict === 'correct' && text.grade('1/(2!(n-2)!)', '$\\frac{1}{2!(n-2)!}$').verdict === 'correct'
      && text.grade('1/ln(1+x)', '$\\frac{1}{\\ln(1+x)}$').verdict === 'correct' && text.grade('1/(ln(1+x))', '$\\frac{1}{\\ln(1+x)}$').verdict === 'correct'
      && text.grade('1/(sqrt(2)x)', '1/√(2x)').verdict === 'wrong' && text.grade('1/(sin(2)x)', '1/sin(2x)').verdict === 'wrong' && text.grade('1/(sin x)', '1/sin x').verdict === 'correct'
      && text.grade('1/(sin θ)', '1/sin θ').verdict === 'correct' && text.grade('1/(sin 2x)', '1/sin(2x)').verdict === 'correct'
      && text.plain('$\\frac{1}{x((a+b)+c)}$') === '1/(x((a+b)+c))'
      && text.plain('$\\frac{a}{b}^2$') === '(a/b)²' && text.grade('a/b^2', '$\\frac{a}{b}^2$').verdict === 'wrong'
      && text.plain('${x^2}^3$') === '(x²)³' && text.plain('${x_1}^2$') === 'x₁²' && text.grade('(x^(1/3))^2', '$\\sqrt[3]{x}^2$').verdict === 'correct'
      && text.grade('1/(2x)', '$\\frac{1}{2x}$').verdict === 'correct' && text.grade('1/2x', '$\\frac{1}{2x}$').verdict === 'correct' && text.grade('(1/2)x', '$\\frac{1}{2x}$').verdict === 'wrong'
      && text.grade('(1/2)x', '$\\frac{1}{2}x$').verdict === 'correct' && text.grade('1/(2x)', '$\\frac{1}{2}x$').verdict === 'wrong' && text.grade('h/2π', '$\\frac{h}{2\\pi}$').verdict === 'correct'
      && text.grade('E_c = (1/2)mv^2', '$E_c = \\frac{1}{2}\\,mv^2$').verdict === 'correct'
      && text.grade('1/(2x)', '1/2x').verdict === 'wrong'
      && text.grade('21/3', '$2\\frac{1}{3}$').verdict === 'correct' && text.grade('2*(1/3)', '$2\\frac{1}{3}$').verdict === 'wrong' && text.grade('3', '3 (1/2)').verdict === 'correct'
      && text.grade('2 1/3', '2⅓').verdict === 'correct' && text.grade('2(1/3)', '2⅓').verdict === 'wrong' && text.grade('CuSO4.½H2O', 'CuSO₄·½H₂O').verdict === 'correct'
      && text.grade('environ 1/3', 'environ ⅓').verdict === 'correct' && text.grade('x1/2', 'x½').verdict === 'correct'
      && text.plain('$2{\\frac{1}{3}}$') === '21/3' && text.plain('$2\\mathrm{\\frac{1}{3}}$') === '21/3' && text.plain('$2\\,\\mathrm{m/s}$') === '2 m/s'
      && text.plain('$x / \\frac{1}{2}$') === 'x/(1/2)' && text.grade('x/1/2', '$x / \\frac{1}{2}$').verdict === 'wrong'
      && text.grade('1', '$1 / 2$').verdict === 'wrong' && text.grade('u', '$u / v$').verdict === 'wrong' && text.grade('oui', '$\\text{oui / non}$').verdict === 'correct'
      && text.grade('3', '$3\\,\\frac{1}{2}$').verdict === 'wrong' && text.plain('$3 \\frac{1}{2}$') === '3 1/2' && text.grade('1/2', '$\\frac{1}{2} \\frac{1}{3}$').verdict === 'wrong'
      && text.plain('$2\\frac{1}{3}$') === '21/3' && text.plain('$2\\frac{1}{x}$') === '2(1/x)' && text.grade('21/x', '$2\\frac{1}{x}$').verdict === 'wrong' && text.plain('$\\frac{1}{2}\\frac{1}{3}$') === '1/2(1/3)'
      && text.grade('(x^2)/2', '$\\frac{x^2}{2}$').verdict === 'correct' && text.grade('1/(x^2)', '$\\frac{1}{x^2}$').verdict === 'correct'
      && text.grade('1/(|x+1|)', '$\\frac{1}{|x+1|}$').verdict === 'correct' && text.grade('1/|x+1|', '$\\frac{1}{|x+1|}$').verdict === 'correct'
      && text.grade('1/(x^2)', '$\\frac{1}{x}^2$').verdict === 'wrong' && text.grade('a/2x/3', 'a/(2x)/3').verdict === 'wrong'
      && text.grade('-1/x^2', '$\\frac{-1}{x^2}$').verdict === 'correct' && text.grade('-1^n/n', '$\\frac{(-1)^n}{n}$').verdict === 'wrong'
      && text.grade('nRT/V', '$\\frac{n \\cdot R \\cdot T}{V}$').verdict === 'correct' && text.grade('(2x)/3', '(2*x)/3').verdict === 'correct'
      && text.grade('sqrt(2x)/3', '(√2·x)/3').verdict === 'wrong' && text.grade('sin(2x)/3', '(sin 2·x)/3').verdict === 'wrong'
      && text.plain('$\\binom{n}{k}$') === 'C(n, k)' && text.grade('C(5, 2)', '$\\binom{5}{2}$').verdict === 'correct' && text.grade('C(5.2)', '$\\binom{5}{2}$').verdict === 'wrong' && text.grade('C(n, k)', '$\\binom{n}{k}$').verdict === 'correct' && text.grade('C(k,n)', '$\\binom{n}{k}$').verdict === 'wrong'
      && text.grade('x²₁', 'x₁²').verdict === 'correct' && text.grade('x^2_1', 'x₁²').verdict === 'correct' && text.grade('x²₁', 'x²¹').verdict === 'wrong'
      && text.grade('x²_1', 'x²₁').verdict === 'correct' && text.grade('x^2₁', 'x²₁').verdict === 'correct' && text.grade('v^2_max', 'v²ₘₐₓ').verdict === 'correct'
      && text.grade('Cu^{2+ }_{(aq)}', 'Cu^{2+}_{(aq)}').verdict === 'correct' && text.plain('$Cu^{2+ }_{(aq)}$') === text.plain('$Cu^{2+}_{(aq)}$')
      && text.plain('$x^2_1$') === 'x₁²' && text.grade('Cu^2+(aq)', '$Cu^{2+}_{(aq)}$').verdict === 'correct' && text.plain('$^{14}_{6}C$') === '¹⁴₆C'
      && text.grade('∂f/∂x', '$\\frac{\\partial f}{\\partial x}$').verdict === 'correct' && text.grade('(∂f)/(∂x)', '$\\frac{\\partial f}{\\partial x}$').verdict === 'correct'
      && text.grade('1/(n(n+1))', '$\\frac{1}{n(n+1)}$').verdict === 'correct' && text.grade('m/ρV', '$\\frac{m}{\\rho V}$').verdict === 'correct', 'crochets d’une fraction');
    assert(text.plain('$f^{\\prime}(x)$') === 'f′(x)' && text.grade("f'(x)", '$f^{\\prime}(x)$').verdict === 'correct'
      && text.grade("f''(x)", '$f^{\\prime\\prime}(x)$').verdict === 'correct', 'prime en exposant');
    assert(text.plain('$\\frac{{\\rm d}y}{{\\rm d}x}$') === 'dy/dx' && text.plain('${\\bf v}$') === 'v', 'anciens changements de police');
    assert(text.grade('Δx/Δt', '$\\frac{\\Delta x}{\\Delta t}$').verdict === 'correct' && text.plain('$\\lambda = c$') === 'λ = c'
      && text.plain('$a \\times b$') === 'a × b' && text.plain('$\\sin x$') === 'sin x', 'lettre d’une commande suivie d’une lettre');
    assert(text.plain('$\\alpha \\pi/2$') === 'α π/2' && text.grade('alpha pi/2', '$\\alpha \\pi/2$').verdict === 'correct'
      && text.plain('$\\mu \\text{m}$') === 'μm', 'deux lettres grecques gardent leur espace');
    assert(text.grade('x^(-1)', 'x-1').verdict === 'wrong' && text.grade('10^3', '10⁻³').verdict === 'wrong', 'signe en tête gardé');
    assert(text.grade('e^x', 'eˣ').verdict === 'correct', 'exposant en lettre');
    assert(!text.isMath('XIXᵉ siècle'), 'ordinal en exposant');
    assert(text.grade('sin(2*x)', 'sin(2x)').verdict === 'correct', 'étoile entre les parenthèses d’une fonction');
    assert(text.grade('x^(2)', 'x²').verdict === 'correct', 'exposant seul entre parenthèses');
    assert(text.grade('x_1', 'x₁').verdict === 'correct', 'indice tapé avec un tiret bas');
    assert(text.grade('u_(n+1)', 'uₙ₊₁').verdict === 'correct', 'indice entre parenthèses');
    assert(text.grade('SO4^2-', 'SO₄²⁻').verdict === 'correct', 'charge d’un ion');
    assert(text.grade('SO4^2', 'SO₄²⁻').verdict === 'wrong', 'charge sans son signe');
    assert(text.grade('Na+ + Cl- -> NaCl', 'Na⁺ + Cl⁻ → NaCl').verdict === 'correct', 'équation chimique');
    assert(text.grade('H2+O2->H2O', 'H₂ + O₂ → H₂O').verdict === 'correct', 'flèche collée');
    assert(text.plain('$\\ce{Fe+3}$') === 'Fe₃⁺' && text.plain('$\\ce{Fe^+3}$') === 'Fe₃⁺' && text.plain('$\\ce{Fe-3}$') === 'Fe-3'
      && text.plain('$\\ce{CO3^-2}$') === 'CO₃⁻2' && text.plain('$\\ce{Fe^{+3}}$') === 'Fe⁺³' && text.grade('Fe3+', '$\\ce{Fe+3}$').verdict === 'correct'
      && text.grade('Fe+3', '$\\ce{Fe+3}$').verdict === 'correct', 'signe avant les chiffres dans \\ce');
    assert(text.plain('$\\ce{Ca++}$') === 'Ca⁺⁺' && text.plain('$\\ce{Ca^++}$') === 'Ca⁺⁺' && text.plain('$\\ce{O^--}$') === 'O⁻⁻'
      && text.plain('$\\ce{O--}$') === 'O--' && text.plain('$\\ce{Cl^--->Cl}$') === 'Cl⁻−→Cl' && text.typeset('Ca^++') === 'Ca⁺⁺'
      && text.typeset('Ca++ et Mg++', true) === 'Ca⁺⁺ et Mg⁺⁺' && text.grade('Ca++ et Mg++', 'Ca⁺⁺ et Mg⁺⁺').verdict === 'correct'
      && text.grade('Ca^2++', 'Ca²⁺⁺').verdict === 'correct' && text.grade('Ca++', 'Ca⁺⁺').verdict === 'correct'
      && text.grade('e+ +2', 'e++2').verdict === 'correct' && text.grade('Fe++(s)', 'Fe⁺⁺(s)').verdict === 'correct'
      && text.grade('H(aq)^--+', 'H(aq)⁻⁻+').verdict === 'correct' && text.grade('Na+ + Cl-', 'Na⁺ + Cl⁻').verdict === 'correct'
      && text.grade('Mg^2+ +', text.typeset('Mg^2+ +')).verdict === 'correct', 'suite de signes d’une charge');
    assert(text.typeset('[Cu^2+]') === '[Cu²⁺]' && text.typeset('(SO4^2-)') === '(SO4²⁻)' && text.typeset('[H^+]') === '[H⁺]'
      && text.grade('[Fe^3+][OH^-]^3', '[Fe³⁺][OH⁻]³').verdict === 'correct', 'charge avant une parenthèse fermante');
    assert(text.grade('H2O2 30%', '$\\ce{H2O2 30\\%}$').verdict === 'correct' && text.plain('$\\ce{A \\& B\\,C}$') === 'A & B C'
      && text.plain('$\\ce{\\{A\\}}$') === '{A}', 'signe écrit en commande dans \\ce');
    assert(text.grade('2x+ 1', '2x + 2').verdict === 'wrong', 'plus suivi d’une espace');
    assert(text.grade('x in R', 'x ∈ ℝ').verdict === 'correct', 'appartenance tapée au clavier');
    assert(text.grade('mol.L^-1', 'mol·L⁻¹').verdict === 'correct', 'point entre deux unités');
    assert(!text.isMath('cheval → chevaux'), 'flèche entre deux mots');
    assert(text.grade('1er', '1ᵉʳ').verdict === 'correct', 'ordinal en exposant seul');
    assert(text.grade('2e', '2ᵉ').verdict === 'correct', 'ordinal d’une lettre');
    assert(text.grade('Mme', 'Mᵐᵉ').verdict === 'correct', 'abréviation en exposant');
    assert(text.grade('Mlle', 'Mˡˡᵉ').verdict === 'correct', 'lettres en exposant d’une abréviation');
    assert(text.grade('le 1er mai', 'le 1ᵉʳ mai').verdict === 'correct', 'ordinal dans une phrase');
    assert(text.grade('1re', '1ᵉʳ').verdict === 'wrong', 'mauvais ordinal');
    assert(text.grade('2^n', '2ⁿ').verdict === 'correct', 'puissance d’un nombre');
    assert(text.grade('e^(it)', 'eⁱᵗ').verdict === 'correct', 'exposant de deux lettres');
    return 'ok';
  });

  check('l’indice et la coupe respectent les caractères', () => {
    assert(text.maskAnswer('école primaire') === 'é···· p·······', 'indice: ' + text.maskAnswer('école primaire'));
    assert(text.maskAnswer('e\u0301cole') === 'é····', 'accent décomposé: ' + text.maskAnswer('e\u0301cole'));
    assert(text.maskAnswer('𝒳𝒴 a') === '𝒳· a', 'lettres hors du plan de base: ' + text.maskAnswer('𝒳𝒴 a'));
    /* A hint never gives the whole answer. */
    for (const [answer, hint] of [['1789', '1•••'], ['1 000', '1 •••'], ['3 h 15', '3 • ••'], ['0,25', '0,••'], ['x²', 'x•'], ['10⁻³', '1•⁻•'],
      ['−5', '−•'], ['7', '•'], ['H', '•'], ['à', '•'], ['≠', '•'], ['', ''],
      ['1789 (la Bastille)', '1••• (l· B·······)'], ['7 / sept', '• / s···'], ['x² (carré)', 'x• (c····)'], ['犬（いぬ）', '•（い·）'], ['K⁺（カリウム）', '•⁺ (カ···)'], ['（約）10³（千）', '(約)••• (•)'], ['7 ؛ سبعة', '• ؛ س···'], ['3 (trois) h', '• (t····) •'], ["l'", "•'"], ['α (Α)', '• (•)'], ['dérivée de ln(x)', 'd······ d· l·(x)'], ['aller (à pied).', 'a···· (à p···).']]) {
      assert(text.maskAnswer(answer) === hint, 'indice de ' + answer + ': ' + text.maskAnswer(answer));
    }
    /* Nor a long text of unclosed bold to read it slowly. */
    const opened = performance.now();
    text.runs('(**a'.repeat(25000));
    assert(performance.now() - opened < 2000, 'du gras jamais fermé lu en ' + Math.round(performance.now() - opened) + ' ms');
    /* Nor many dollars that open no formula. */
    const dollars = performance.now();
    text.segments('$a '.repeat(30000));
    assert(performance.now() - dollars < 2000, 'des dollars sans fin lus en ' + Math.round(performance.now() - dollars) + ' ms');
    /* Nor a formula of carets to read it slowly. */
    const carets = performance.now();
    text.plain('$\\ce{' + '^'.repeat(30000) + '{}}$');
    assert(performance.now() - carets < 2000, 'une formule de chapeaux lue en ' + Math.round(performance.now() - carets) + ' ms');
    /* Nor two long lists: past a hundred items each they are compared whole. */
    const listed = performance.now();
    const list = Array.from({ length: 600 }, (item, i) => 'mot' + i);
    assert(text.grade(list.join(', '), list.join(', ')).verdict === 'correct' && text.grade(list.slice().reverse().join(', '), list.join(', ')).verdict === 'wrong'
      && text.grade(list.slice(0, 40).reverse().join(', '), list.slice(0, 40).join(', ')).verdict === 'correct', 'longues listes');
    assert(performance.now() - listed < 2000, 'deux longues listes corrigées en ' + Math.round(performance.now() - listed) + ' ms');
    /* Nor two long answers a letter apart. */
    const apart = performance.now();
    assert(text.grade('mot '.repeat(8000) + 'x', 'mot '.repeat(8000) + 'y').verdict === 'almost' && text.grade('mot '.repeat(8000), 'mot '.repeat(7990)).verdict === 'wrong', 'longues réponses');
    assert(performance.now() - apart < 2000, 'deux longues réponses corrigées en ' + Math.round(performance.now() - apart) + ' ms');
    /* Nor a long word beside a formula. */
    const worded = performance.now();
    text.grade('x', 'H' + 'a'.repeat(20000) + '₂ (aq)');
    text.grade('x', 'H₂O (' + 'a'.repeat(20000) + '1)');
    assert(performance.now() - worded < 2000, 'un long mot à côté d’une formule corrigé en ' + Math.round(performance.now() - worded) + ' ms');
    /* Nor a field full of signs that could start a comment or a quote. */
    const signs = performance.now();
    assert(io.parseCards('A' + '#'.repeat(150000) + ',b\nc' + '"'.repeat(150000) + ',d').length === 2, 'longs champs de signes');
    assert(performance.now() - signs < 2000, 'de longs champs de signes lus en ' + Math.round(performance.now() - signs) + ' ms');
    /* A long run of spaces is no reason to grade slowly. */
    const started = performance.now();
    text.grade('a', 'a' + ' '.repeat(20000) + 'x');
    const spent = performance.now() - started;
    assert(spent < 2000, 'une suite d’espaces corrigée en ' + Math.round(spent) + ' ms');
    for (const [formula, hint] of [['C₂H₅NO₂', 'C₂•₅••₂'], ['H₂O', 'H₂•'], ['U = R × I', 'U = • × •'], ['$\\chemfig{-[:30]-[:-30]OH}$', 'C₂•₆•'],
      ['CuSO₄·5H₂O', 'C•••₄·5•₂•'],
      ['acide H₂SO₄', 'a···· H₂S·₄'], ['sin(x)', 's··(x)']]) {
      assert(text.maskAnswer(formula) === hint, 'indice de ' + formula + ': ' + text.maskAnswer(formula));
    }
    assert(text.truncate('ab😀cd', 4) === 'ab😀…', 'coupe: ' + text.truncate('ab😀cd', 4));
    assert(text.truncate('abcd', 4) === 'abcd', 'texte court coupé');
    return 'ok';
  });

  check('LaTeX lu sur une ligne', () => {
    const cases = [
      ['$\\frac{x+1}{2}$', '(x+1)/2'], ['$\\sqrt{b^2-4ac}$', '√(b²-4ac)'], ['$u_{n+1}$', 'uₙ₊₁'],
      ['$x \\in \\mathbb{R}$', 'x ∈ ℝ'], ['$90^\\circ$', '90°'], ['$\\ce{SO4^2-}$', 'SO₄²⁻'], ['$\\ce{Fe3+}$', 'Fe₃⁺'],
      ['$\\ce{CuSO4.5H2O}$', 'CuSO₄·5H₂O'], ['$\\ce{N2 + 3H2 <=> 2NH3}$', 'N₂ + 3H₂ ⇌ 2NH₃'],
      ['aire : $\\pi r^2$', 'aire : πr²'], ['5 $ et 10 $', '5 $ et 10 $'], ['$5 et $10', '$5 et $10'], ['\\$5', '$5'],
      ['$\\$x$', '$x'], ['$\\$5$', '$5'], ['prix: $\\$x + y$', 'prix: $x + y'],
      ['$N^\\oplus$', 'N⊕'], ['$O^{\\ominus}$', 'O⊖'],
    ];
    for (const [source, line] of cases) assert(text.plain(source) === line, source + ' donne ' + text.plain(source));
    /* However deep a formula goes, it is read without exhausting the stack. */
    for (const deep of ['{'.repeat(20000) + 'x' + '}'.repeat(20000), '\\sqrt'.repeat(20000) + 'x', 'x^{'.repeat(20000) + '2' + '}'.repeat(20000)]) {
      assert(typeof text.plain('$' + deep + '$') === 'string', 'formule profonde illisible');
    }
    assert(text.grade('(x+1)/2', '$\\frac{x+1}{2}$').verdict === 'correct', 'fraction tapée au clavier');
    assert(text.grade('x+1/2', '$\\frac{x+1}{2}$').verdict === 'wrong', 'fraction sans parenthèses');
    assert(text.grade('\\frac{1}{2}', '1/2').verdict === 'correct', 'réponse tapée en LaTeX');
    assert(text.grade('a ominus b', '$a \\ominus b$').verdict === 'correct', 'ominus tapé');
    assert(text.grade('Cu^2+(aq)', '$\\ce{Cu^2+(aq)}$').verdict === 'correct', 'charge suivie de son état');
    assert(text.grade('x - (s)', 'x-(s)').verdict === 'correct', '(s) pris pour un état en maths');
    assert(text.grade('Na+(g)', '$\\ce{Na+(g)}$').verdict === 'correct', 'charge suivie de (g)');
    assert(text.grade('6.02X10^23 mol^-1', '$\\pu{6.02e23 mol-1}$').verdict === 'correct', 'X majuscule comme signe de multiplication');
    assert(text.grade('100 Pa', '$\\pu{100 kPa}$').verdict === 'wrong' && text.grade('NaCO', '$\\ce{NaClO}$').verdict === 'wrong' && text.grade('100 kpa', '$\\pu{100 kPa}$').verdict === 'correct', 'pas de faute de frappe pour une formule ou une grandeur seule');
    assert(text.plain('$\\pu{1 mol\\,\\%-1}$') === '1 mol %⁻¹' && text.plain('$\\pu{1 \\%-1}$') === '1 %-1' && text.plain('$\\pu{2 \\%2.K}$') === '2 %2·K', 'puissance après un pourcentage');
    assert(text.plain('$\\pu{0.4 \\%.K-1}$') === '0.4 %·K⁻¹' && text.plain('$\\pu{2 m . s-1}$') === '2 m·s⁻¹'
      && text.grade('0.4 % ⋅ K⁻¹', '$\\pu{0.4 \\%.K-1}$').verdict === 'correct', 'produit d’unités avec un pourcentage');
    assert(text.plain('$\\chemfig{CuSO_4.5H_2O}$') === 'CuH₁₀O₉S' && text.grade('CuSO4.5H2O', '$\\chemfig{CuSO_4.5H_2O}$').verdict === 'correct', 'point d’un hydrate dans une molécule dessinée');
    assert(text.plain('$\\chemfig{R1-O-R2}$') === 'R1-O-R2' && text.plain('$\\chemfig{R_1-O-R1}$') === 'OR₂', 'groupes numérotés sur la ligne');
    assert(text.grade('NH_{3}', '$\\chemfig{H-N(-[2]H)-H}$').verdict === 'correct' && text.grade('C_{2}H_{5}OH', '$\\chemfig{H_3C-CH_2-OH}$').verdict === 'correct'
      && text.grade('NH_{4}', '$\\chemfig{H-N(-[2]H)-H}$').verdict === 'wrong', 'indice entre accolades pour une molécule dessinée');
    for (const [source, chemistry] of [['Fe^3+.6H2O et Cl^-.6H2O', false], ['Cu^2+.6H2O + Cl^-.6H2O', false], ['Cu^2+.nH2O + 2Cl^-.nH2O', true], ['Fe^3+_(aq) + 3OH^-_(aq)', true], ['Ca^(2+)_(aq) + CO3^2-_(aq)', true], ['C2H4(NH2)2.2HCl', true], ['CuCl2(s).2KCl', true], ['P+.2KCl', true], ['Fe^3+.6H2O et Cu^{2+}.6H2O', true], ['Cu^2+.nH2O + 2Cl^-.nH2O', false]]) {
      assert(text.grade(source, text.typeset(source, { chemistry }), { chemistry }).verdict === 'correct', 'source juste pour sa carte: ' + source);
    }
    assert(text.plain('$\\ce{SO4^{2}-.5H2O}$') === 'SO₄²-.5H₂O' && text.plain('$\\ce{SO4^{2-}.5H2O}$') === 'SO₄²⁻·5H₂O', 'point après une charge aux chiffres entre accolades');
    assert(text.typeset('Cu^2+\nFe^3+') === 'Cu²⁺\nFe³⁺' && text.typeset('Cu^2+\tcuivre') === 'Cu²⁺\tcuivre' && text.typeset('"Cu^2+","ion"') === '"Cu²⁺","ion"', 'charge en fin de ligne');
    assert(text.typeset('Cu^2+ | Cu') === 'Cu²⁺ | Cu' && text.typeset('x^2+|x|') === 'x²+|x|' && text.typeset('x^2+|X|') === 'x²+|X|' && text.grade('Ag^+ | Ag', 'Ag+ | Ag').verdict === 'correct'
      && text.grade('Zn | Zn^(2+) || Cu^(2+) | Cu', 'Zn | Zn^2+ || Cu^2+ | Cu').verdict === 'correct', 'charge avant la barre d’une pile');
    assert(text.typeset('Cu^2+.nH2O') === 'Cu²⁺.nH2O' && text.typeset('2^3-.1') === '2³-.1', 'charge avant le point d’un hydrate compté par une lettre');
    assert(text.typeset('NO3-_{(aq)}', true) === 'NO₃⁻(aq)' && text.typeset('CuSO4_{(s)}.5H2O', true) === 'CuSO₄(s)·5H₂O', 'état en indice entre accolades dans un jeu de chimie');
    assert(text.typeset('Cu^2+_{(aq)}') === 'Cu²⁺(aq)' && text.typeset('Na^+_{(aq)}') === 'Na⁺(aq)', 'charge avant un état en indice entre accolades');
    assert(text.grade('Fe^3 + 0.6H2O', 'Fe³⁺·6H₂O').verdict === 'wrong' && text.grade('Cu^2 + .6H2O', 'Cu^2+.6H2O').verdict === 'correct' && text.grade('H₂+.5O₂', 'H₂ +.5O₂').verdict === 'correct'
      && text.grade('x+.5', 'x+0.5').verdict === 'correct' && text.grade('2 1/3', '2 ⅓').verdict === 'correct', 'point d’un hydrate après une charge');
    assert(text.grade('Cu^2+(s)', 'Cu²⁺(s)').verdict === 'correct' && text.grade('Mg^2- + (S)', 'Mg²⁻ + (S)').verdict === 'correct'
      && text.grade('Mg^2+ + (s)', 'Mg²⁺ + (s)').verdict === 'correct' && text.grade('^ (s) - (s)', '^(s)-(s)').verdict === 'correct', 'charge suivie de (s)');
    for (const [typed, expected] of [['x^2-(s)', 'x²-(s)'], ['x^(2) - (s)', 'x² - (s)'], ['x^2-(s)', '$x^2-(s)$'], ['inf-(s)', '∞-(s)'], ['Mg^{2}+(s)', 'Mg²⁺(s)']]) {
      assert(text.grade(typed, expected).verdict === 'correct', 'signe avant (s) après un exposant: ' + typed + ' pour ' + expected);
    }
    for (const typed of ['Cr_2O_7^2-(s)', 'Cr2O7^2-(s)', 'Cr₂O₇^2-(s)']) assert(text.grade(typed, 'Cr₂O₇²⁻(s)').verdict === 'correct', 'indice abaissé avant (s): ' + typed);
    assert(text.grade('NH₄+(l)', 'NH₄⁺(l)').verdict === 'correct' && text.grade('NH_4+(l)', 'NH₄⁺(l)').verdict === 'correct', 'indice abaissé avant (l)');
    assert(text.grade('(a+b) - (s)', '(a+b)-(s)').verdict === 'correct', 'espaces autour d’une différence avant (s)');
    for (const [typed, expected] of [['na+(s)', 'Na⁺(s)'], ['NA+(S)', 'Na⁺(s)'], ['cu^2+(s)', 'Cu²⁺(s)'], ['x-(s)', 'X-(s)']]) {
      assert(text.grade(typed, expected).verdict === 'correct', 'la casse compte avant un état: ' + typed);
    }
    for (const typed of ['Na+ et Cl-', 'Na+, K+', '[H+]', 'Fe^3+ et Fe^2+', 'CuSO4.5H2O', 'SO4^2- ion', 'Na+ [aq]', 'Na+ «ion»', 'Na+ & K+',
      'Fe^(3+) et CuSO4.5H2O', 'Fe^3+ et CuSO4·5H2O', 'Na⁺ et CuSO4.5H2O', 'CuSO4.nH2O', 'Fe2O3.xH2O et Na+',
      'NH3.H2O', 'KCl.MgCl2.6H2O', 'CuSO4.(NH4)2SO4.6H2O', 'CuSO4*5H2O']) {
      assert(text.grade(typed, text.typeset(typed, true)).verdict === 'correct', 'texte d’origine d’une carte de chimie: ' + typed);
      assert(text.grade(typed.toLowerCase().replace(/ /g, ''), text.typeset(typed, true)).verdict === 'correct', 'casse ou espaces dans le texte d’origine: ' + typed);
    }
    assert(text.typeset('CuSO4*5H2O', true) === 'CuSO₄·5H₂O' && text.typeset('**H2O**', true) === '**H₂O**' && text.grade('CuSO4.5H2O', 'CuSO₄*5H₂O').verdict === 'correct', 'hydrate à l’étoile');
    assert(text.grade('CuSO4.5H2O', '$\\ce{CuSO4 * 5 H2O}$').verdict === 'correct' && text.grade('CuSO4.5H2O', 'CuSO₄·5 H₂O').verdict === 'correct', 'hydrate espacé');
    assert(text.plain('$\\ce{AgCl (v)}$') === 'AgCl ↓' && text.grade('AgCl v', '$\\ce{AgCl (v)}$').verdict === 'correct'
      && text.grade('CO2 (^)', '$\\ce{CO2 (^)}$').verdict === 'correct' && text.plain('$\\ce{CO2(^)}$') === 'CO₂(↑)' && text.plain('$\\ce{Na+Cl-}$') === 'Na⁺Cl⁻'
      && text.plain('$\\ce{2H2 + O2}$') === '2H₂ + O₂' && text.grade('Fe3+', '$\\ce{Fe^3+}$').verdict === 'wrong', 'flèche entre parenthèses et source de \\ce');
    assert(text.typeset('Hg_2++') === 'Hg₂++' && text.typeset('NO_3--') === 'NO₃--' && text.grade('Hg_2++', text.typeset('Hg_2++')).verdict === 'correct', 'suite de signes après un indice');
    for (const typed of ['NO_3-', 'NH_4+', 'H_2PO_4-']) {
      assert(text.typeset(typed, true) === text.typeset(typed.replace(/_/g, ''), true) && text.grade(typed, text.typeset(typed, true)).verdict === 'correct', 'charge après un indice tapé: ' + typed);
    }
    for (const [typed, line] of [['CuSO4(s).5H2O', 'CuSO₄(s)·5H₂O'], ['N3^-.nH2O', 'N₃⁻·nH₂O'], ['Fe^{3}+', 'Fe³⁺'], ['HC#CH', 'HC≡CH'],
      ['2e-', '2e⁻'], ['CaSO4.1/2H2O', 'CaSO₄·1/2H₂O'], ['Fe^2+.H2O', 'Fe²⁺·H₂O'], ['NO3-*5H2O', 'NO₃−·5H₂O'], ['(.5H2O)', '(.5H₂O)'],
      ['Fe(2+)', 'Fe(2+)'], ['ion de charge (3-)', 'ion de charge (3-)'], ['(NH4+)', '(NH₄⁺)'], ['CuCl2.2KCl', 'CuCl₂·2KCl'], ['AlF3.3NaF', 'AlF₃·3NaF'], ['Cl-.5H2O', 'Cl−.5H₂O']]) {
      assert(text.typeset(typed, true) === line && text.grade(typed, line).verdict === 'correct', 'formule continuée dans un jeu de chimie: ' + typed);
    }
    {
      const started = performance.now();
      text.typeset('A' + '1'.repeat(20000) + '₂', true);
      assert(performance.now() - started < 1000, 'longue suite de chiffres lue en ' + Math.round(performance.now() - started) + ' ms');
    }
    {
      const started = performance.now();
      text.typeset('(' + '+'.repeat(20000), true);
      text.typeset('Ca' + '+'.repeat(20000) + 'x', true);
      assert(performance.now() - started < 1000, 'longue suite de plus lue en ' + Math.round(performance.now() - started) + ' ms');
    }
    {
      const started = performance.now();
      text.typeset('x^2+' + ' '.repeat(40000) + 'y');
      text.typeset('Cl^-' + '\u00a0'.repeat(40000) + 'y', true);
      assert(performance.now() - started < 1000, 'longue suite d’espaces après une charge lue en ' + Math.round(performance.now() - started) + ' ms');
    }
    {
      const started = performance.now();
      text.textKey('a+_' + ' '.repeat(20000) + 'x');
      text.grade('a', 'Cu^2+_' + '\n'.repeat(20000) + 'x');
      assert(performance.now() - started < 1000, 'longue suite d’espaces avant un état lue en ' + Math.round(performance.now() - started) + ' ms');
    }
    {
      const started = performance.now();
      text.textKey('(log_' + '1'.repeat(20000) + 'x');
      assert(performance.now() - started < 1000, 'longue base de logarithme lue en ' + Math.round(performance.now() - started) + ' ms');
    }
    {
      const started = performance.now();
      text.plain('$' + '2\\frac{1}{3}'.repeat(40000) + '$');
      assert(performance.now() - started < 2000, 'longue suite de nombres fractionnaires lue en ' + Math.round(performance.now() - started) + ' ms');
    }
    assert(text.grade('2 1/3x', '2⅓x').verdict === 'correct' && text.grade('-2+1/3', '-2⅓').verdict === 'wrong' && text.grade('3 ÷ 1 1/2', '3 ÷ 1½').verdict === 'correct'
      && text.grade('2(1/3)x', '$2\\frac{1}{3}x$').verdict === 'wrong' && text.grade('2 1 / 3', '2⅓').verdict === 'correct' && text.grade('2 3/4, 1 1/2', '1 1/2, 2 3/4').verdict === 'correct'
      && text.grade('2 1/3 + 1 1/2', '$2\\frac{1}{3}-1\\frac{1}{2}$').verdict === 'wrong' && text.plain('$3\\,\\frac{1}{2}$') === '3 1/2'
      && text.plain('$2{(1/3)}$') === '2(1/3)' && text.plain('$2\\frac{1}{3}^2$') === '21/3²', 'nombre fractionnaire dans une formule');
    for (const [typed, chemical] of [['Fe^{3}+.6H2O', false], ['Fe^(3)+.6H2O', true], ['SO4^{2}-.5H2O', true]]) {
      assert(text.grade(typed, text.typeset(typed, chemical)).verdict === 'correct', 'charge entre accolades avant le point d’un hydrate: ' + typed);
    }
    for (const [typed, line] of [['pKa_1', 'pKa₁'], ['pH_{1}', 'pH₁'], ['ΔH_1', 'ΔH₁']]) {
      assert(text.typeset(typed, true) === line && text.grade(typed, line).verdict === 'correct', 'indice après un mot dans un jeu de chimie: ' + typed);
    }
    assert(text.plain('$\\ce{NO3-*5H2O}$') === 'NO₃−·5H₂O' && text.plain('$\\ce{CuSO4^2-.5H2O}$') === 'CuSO₄²⁻.5H₂O'
      && text.plain('$\\ce{N3^-.nH2O}$') === 'N₃⁻·nH₂O' && text.plain('$\\ce{CuSO4.5H2O}$') === 'CuSO₄·5H₂O', 'moins avant le point d’un hydrate');
    assert(text.plain('$\\ce{O2^{.-}}$') === text.plain('$\\ce{O2^.-}$') && text.plain('$\\ce{H2O^{.}}$') === 'H₂O·' && text.plain('$\\ce{Na_{0.5}CoO2}$') === 'Na₀.₅CoO₂'
      && text.grade('O2·-', '$\\ce{O2^{.-}}$').verdict === 'correct' && text.grade('Na0.5CoO2', '$\\ce{Na_{0.5}CoO2}$').verdict === 'correct', 'radical et indice décimal entre accolades dans \\ce');
    assert(text.plain('$\\ce{CO_3^-2}$') === 'CO₃⁻2' && text.plain('$\\ce{C_nH_{2n+1}-}$') === 'CₙH₂ₙ₊₁⁻' && text.plain('$\\ce{SO4^{2}-}$') === 'SO₄²-'
      && text.plain('$\\ce{H_2O}$') === 'H₂O' && text.plain('$\\ce{Na_{0.5}+}$') === 'Na₀.₅⁺', 'indice tapé après un tiret bas dans \\ce');
    assert(text.plain('$\\ce{S_n^-2}$') === 'Sₙ⁻2' && text.plain('$\\ce{X_{n}+3}$') === 'Xₙ⁺3' && text.plain('$\\ce{Fe_{2n+1}^-2}$') === 'Fe₂ₙ₊₁⁻2'
      && text.plain('$\\ce{Fe+3}$') === 'Fe₃⁺' && text.plain('$\\ce{Cl_n_{3}N2}$') === 'Clₙ₃N₂', 'signe avant des chiffres après un indice de lettres dans \\ce');
    {
      const started = performance.now();
      text.plain('$\\ce{H' + '₂'.repeat(20000) + '}$');
      assert(performance.now() - started < 1000, 'longue suite de chiffres abaissés lue en ' + Math.round(performance.now() - started) + ' ms');
    }
    assert(text.plain('$\\pu{1 \\Omega-1.m-1}$') === '1 Ω-1·m⁻¹' && text.plain('$\\pu{1 \\Omega2.m}$') === '1 Ω2·m' && text.plain('$\\pu{1 \\Omega2.5}$') === '1 Ω2.5' && text.plain('$\\pu{1 m-1.s-1}$') === '1 m⁻¹·s⁻¹' && text.plain('$\\pu{-1.5 m}$') === '-1.5 m', 'point après une puissance laissée sur la ligne dans \\pu');
    assert(text.plain('$\\ce{O2^{. - }}$') === 'O₂·-' && text.plain('$\\ce{NO_{ 3 }-}$') === 'NO₃⁻' && text.plain('$\\ce{Na_{ 0.5 }CoO2}$') === 'Na₀.₅CoO₂'
      && text.plain('$\\ce{C_{ n }H_{ 2n+2 }}$') === text.plain('$\\ce{C_nH_{2n+2}}$') && text.plain('$\\ce{Cu^{2+ }}$') === 'Cu²⁺', 'espaces dans les accolades de \\ce');
    assert(text.plain('$\\ce{{A ->[\\Delta] B}}$') === 'A →[Δ] B' && text.plain('$\\ce{{->[\\Delta]} C ->[\\text{hv}] D}$') === '→[Δ] C →[hv] D', 'condition dans un groupe de \\ce');
    assert(text.grade('M^n+(s)', text.typeset('M^n+(s)', true)).verdict === 'correct' && text.grade('M^n+(s)', '$\\ce{M^{n+}(s)}$').verdict === 'correct'
      && text.grade('M^{n}+', 'Mⁿ⁺').verdict === 'correct' && text.grade('x^n-1', 'xⁿ⁻¹').verdict === 'wrong', 'charge en lettre avant un état');
    assert(text.grade('Na+ 2Cl^- (gaz)', 'Na⁺ 2Cl⁻ (gaz)').verdict === 'correct' && text.grade('Na 2Cl (gaz)', 'Na⁺ 2Cl⁻ (gaz)').verdict === 'wrong', 'charges mêlées avant une précision');
    assert(text.grade('Na^+ et Cl^-', 'Na+ et Cl-').verdict === 'correct' && text.grade('Na+ et Cl-', 'Na^+ et Cl^-').verdict === 'correct'
      && text.grade('x^+ y', 'x+y').verdict === 'wrong' && text.grade('x^+y', 'x+y').verdict === 'wrong', 'charge tapée avec son accent circonflexe parmi des mots');
    for (const typed of ['Na+ : sodium, Cl^- : chlorure', '(Na+) et (Cl^-)', '[H+] et [OH^-]']) {
      assert(text.grade(typed, text.typeset(typed, true)).verdict === 'correct', 'charge avant deux-points ou parenthèse fermante dans un jeu de chimie: ' + typed);
    }
    assert(text.grade('Na^+ : sodium et Cl-', 'Na+ : sodium et Cl-').verdict === 'correct' && text.grade('x^+ y', 'x+y').verdict === 'wrong', 'charge tapée avant deux-points parmi des mots');
    assert([['Na^{+} et Cl^{-}', 'Na+ et Cl-'], ['NO_3^- et Na^+', 'NO3- et Na+'], ['Fe^3+ et Cu^2+', 'Fe^{3+} et Cu^{2+}'], ['NO3- et Na+', text.typeset('NO_3^- et Na^+')]]
      .every(([typed, card]) => text.grade(typed, card).verdict === 'correct') && text.grade('x^{+} y', 'x+y').verdict === 'wrong', 'charge tapée entre accolades ou après un indice parmi des mots');
    assert([['Ag^+ / Ag', 'Ag+ / Ag'], ['Na^+ ; Cl^-', 'Na+ ; Cl-'], ['Na^+ , Cl^-', 'Na+ , Cl-'], ['Ag^+/Ag', 'Ag+/Ag']].every(([typed, card]) => text.grade(typed, card).verdict === 'correct'), 'espace avant la ponctuation après une charge');
    assert([['\\{1,2\\}', '$\\{1,2\\}$'], ['50\\%', '$50\\%$'], ['A\\B', 'A\\B'], ['C:\\Users', 'C:\\Users'], ['a\\,b', 'a\\,b']].every(([typed, card]) => text.grade(typed, card).verdict === 'correct'), 'signe écrit en commande sans dollars');
    assert([['x in [0;1]', 'x ∈ [0 ; 1]'], ['f : R -> R', 'f : ℝ → ℝ'], ['x-1', 'x-1 ; 1-x'], ['1-x', 'x-1 ; 1-x'], ['10:30', '10:30']].every(([typed, card]) => text.grade(typed, card).verdict === 'correct')
      && text.grade('x ∈ ]0 ; 1[', 'x ∈ [0 ; 1]').verdict === 'wrong' && !text.isMath('y ; e') && !text.isMath('a:b'), 'deux-points et point-virgule d’un intervalle dans une formule');
    assert([['x ∈ [0, 1]', 'x ∈ [0 ; 1]'], ['[a, b]', '[a ; b]'], ['x ∈ [-1, 1]', 'x ∈ [−1 ; 1]'], ['x ∈ {1, 2}', 'x ∈ {1 ; 2}']].every(([typed, card]) => text.grade(typed, card).verdict === 'correct'), 'virgule ou point-virgule dans un intervalle');
    assert(text.plain('$\\|\\vec{u}\\|$') === '‖u‖' && ['$\\|\\vec{u}\\|$', '$\\Vert u \\Vert$', '‖u‖'].every((card) => text.grade('||u||', card).verdict === 'correct')
      && text.grade('|u|', '$\\|\\vec{u}\\|$').verdict === 'wrong' && text.grade('|x|', '$|x|$').verdict === 'correct'
      && text.grade('||AB||', '$\\|\\vec{AB}\\|$').verdict === 'correct' && text.grade('|AB|', '$\\|\\vec{AB}\\|$').verdict === 'wrong'
      && text.grade('(AB) || (CD)', '(AB) ∥ (CD)').verdict === 'correct', 'norme');
    assert([['log₂(x)', 'log₂ x'], ['log_2 x', 'log₂(x)'], ['log_2(x)/x', '$\\frac{\\log_2 x}{x}$'], ['sqrt(log_2(x))', '√log₂(x)'], ['log2(x)', 'log₂(x)'], ['log2 x', 'log₂ x']].every(([typed, card]) => text.grade(typed, card).verdict === 'correct')
      && [['log2 = 0,301', 'log 2 = 0,301'], ['log2 + log3 = log6', 'log(2) + log(3) = log(6)'], ['O(nlog₂ n)', 'O(n log₂ n)'], ['nlog_2 n', '$n\\log_2 n$'], ['O(nlog2 n)', 'O(nlog₂ n)'], ["(log_2)'(x) = 1/(x ln 2)", '(log₂)′(x) = 1/(x ln 2)'], ['{ln, log_2}', '{ln, log₂}'], ['log_(2)(x)', 'log₂(x)'], ['log_2(x)', 'log_(2)(x)']].every(([typed, card]) => text.grade(typed, card).verdict === 'correct')
      && [['log(2x)', 'log₂(x)'], ['log(2x)', 'log₂ x'], ['log(28)', 'log₂(8)']].every(([typed, card]) => text.grade(typed, card).verdict === 'wrong'), 'crochets après une fonction et son indice');
    assert([['sqrt(ln(x))', '$\\sqrt{\\ln(x)}$'], ['sqrt(sin(x))', '$\\sqrt{\\sin(x)}$'], ['ln(ln(x))', 'ln(ln x)'], ['cos(sin(x))', 'cos(sin x)'], ['sqrt(sqrt(x))', '√√x']]
      .every(([typed, card]) => text.grade(typed, card).verdict === 'correct'), 'fonction dans une fonction');
    assert(text.plain('$x\\ln x - x$') === 'x ln x - x' && text.plain('$e^x\\sin x$') === 'eˣ sin x' && text.plain('$\\frac{\\ln x}{x}$') === 'ln x/x'
      && ['-x ln x - x', 'x ln(x - x)', 'x ln x + x'].every((typed) => text.grade(typed, '$x\\ln x - x$').verdict === 'wrong')
      && text.grade('xln(x) - x', '$x\\ln x - x$').verdict === 'correct', 'fonction écartée de ce qui la précède');
    assert([['sin(x)cos(x)', 'sin(x cos(x))'], ['ln(x)ln(x)', 'ln(x ln(x))'], ['sqrt(2)sqrt(3)', 'sqrt(2 sqrt(3))'], ['1/sin x cos x', '$\\frac{1}{\\sin x \\cos x}$'],
      ['1/sin(x)cos(x)', '1/(sin(x)cos(x))'], ['sqrt(ln(x))x', '√(ln(x)·x)'], ['sin(cos(x))cos(x)', 'sin(cos(x)cos(x))'], ['1/sqrt(2x)', '1/(√2·x)']].every(([typed, card]) => text.grade(typed, card).verdict === 'wrong'), 'produit de deux appels pris pour un appel');
    const powered = performance.now();
    text.textKey('sin(' + 'ln^lnlnlnln'.repeat(14) + 'x');
    assert(performance.now() - powered < 1000, 'puissances de fonctions imbriquées lues en ' + Math.round(performance.now() - powered) + ' ms');
    assert([['e^(2*x)', 'e²ˣ'], ['x^(2*n)', 'x²ⁿ'], ['e^(i*pi)', '$e^{i\\pi}$'], ['N(t) = N0*e^(-lambda*t)', 'N(t) = N₀e^(-λt)'], ['e^(x.y)', 'eˣʸ'], ['e^(-2*x)', 'e⁻²ˣ']]
      .every(([typed, card]) => text.grade(typed, card).verdict === 'correct') && text.grade('10^(2*3)', '10^6').verdict === 'wrong', 'étoile dans un exposant entre parenthèses');
    const starred = performance.now();
    text.grade('e^(-' + 'a.'.repeat(24) + 'a', 'x+1');
    text.textKey('x^(' + 'a*'.repeat(24) + 'a+1)');
    assert(performance.now() - starred < 1000, 'étoiles d’un exposant sans fin lues en ' + Math.round(performance.now() - starred) + ' ms');
    assert(text.isMath('2ln(x)') && text.isMath('xln(x) - x') && [['2ln(-x)', '2ln(x)'], ['2sin(x)', '2sin(-x)'], ['xln(x) + x', 'xln(x) - x']].every(([typed, card]) => text.grade(typed, card).verdict === 'wrong')
      && text.grade('xln(x) - x', 'xln(x) - x').verdict === 'correct' && !text.isMath('le cosinus de x')
      && [['log2 n', 'log2(n)'], ['log10 x', 'log10(x)']].every(([typed, card]) => text.grade(typed, card).verdict === 'correct'), 'nom de fonction collé à un chiffre ou une lettre');
    assert(text.plain('$\\frac{\\ln x}{x}$') === 'ln x/x' && [['ln(x)/x', '$\\frac{\\ln x}{x}$'], ['ln x/x', '$\\frac{\\ln x}{x}$'], ['sin(x)/cos(x)', '$\\frac{\\sin x}{\\cos x}$']]
      .every(([typed, card]) => text.grade(typed, card).verdict === 'correct') && text.plain('$\\frac{\\ln x + 1}{x}$') === '(ln x + 1)/x'
      && ['(ln x)/x', '(sin x)/(cos x)'].every((typed) => text.grade(typed, typed.startsWith('(ln') ? '$\\frac{\\ln x}{x}$' : '$\\frac{\\sin x}{\\cos x}$').verdict === 'correct')
      && text.grade('sin x^2', '(sin x)^2').verdict === 'wrong', 'fonction et argument dans une fraction');
    {
      const started = performance.now();
      text.textKey('(sin^' + 'x'.repeat(20000));
      assert(performance.now() - started < 1000, 'puissance de fonction sans fin lue en ' + Math.round(performance.now() - started) + ' ms');
    }
    assert([['1 + 2 + ... + n', '1 + 2 + … + n'], ['1 + 2 + ... + n', '$1 + 2 + \\cdots + n$'], ['1 + 2 + … + n', '$1 + 2 + \\cdots + n$'], ['u0, u1, ..., u_n', 'u₀, u₁, …, uₙ']]
      .every(([typed, card]) => text.grade(typed, card).verdict === 'correct') && text.grade('1 + 2 + n', '1 + 2 + … + n').verdict === 'wrong', 'points de suspension tapés');
    assert([['1', '[-1 ; 1]'], ['0', '[0 ; 1]'], [']0 ; 1[', '[0 ; 1]'], ['1', '{-1 ; 1}'], ['1', '[0, 1]']].every(([typed, card]) => text.grade(typed, card).verdict === 'wrong')
      && [['[0;1]', '[0 ; 1]'], ['[0, 1]', '[0 ; 1]'], ['{-1, 1}', '{-1 ; 1}']].every(([typed, card]) => text.grade(typed, card).verdict === 'correct') && text.textKey('[0 ; 1]') !== text.textKey(']0 ; 1['), 'intervalle de nombres sans lettre');
    assert([['[[1 ; 10]]', '⟦1 ; 10⟧'], ['n in [[1;10]]', 'n ∈ ⟦1 ; 10⟧'], ['[[1 ; 10]]', '$\\llbracket 1 ; 10 \\rrbracket$']].every(([typed, card]) => text.grade(typed, card).verdict === 'correct')
      && ['⟦1', '10'].every((typed) => text.grade(typed, '⟦1 ; 10⟧').verdict === 'wrong'), 'crochets d’intervalle d’entiers');
    assert([['10', 'n ∈ [[1 ; 10]]'], ['5', 'pour tout k de [[1 ; 5]]'], [']0 ; 1/2[', '[0 ; 1/2]'], [']1 ; 2[ ∪ ]3 ; 4[', '[1 ; 2] ∪ [3 ; 4]']].every(([typed, card]) => text.grade(typed, card).verdict === 'wrong')
      && [['n in [[1;10]]', 'n ∈ [[1 ; 10]]'], ['[0;1/2]', '[0 ; 1/2]'], ['[1;2] ∪ [3;4]', '[1 ; 2] ∪ [3 ; 4]']].every(([typed, card]) => text.grade(typed, card).verdict === 'correct'), 'crochets doubles, fractions et réunions d’intervalles');
    assert([['[0 ; .5]', '[0 ; 0,5]'], ['x ∈ [0 ; .5]', 'x ∈ [0 ; 0,5]'], ['[0, .5]', '[0, 0.5]'], ['[0 ; 0,5]', '[0 ; .5]']].every(([typed, card]) => text.grade(typed, card).verdict === 'correct')
      && text.grade('[0 ; 5]', '[0 ; .5]').verdict === 'wrong', 'nombre commencé par son point dans un intervalle');
    assert([['1', 'pour tout x de [0 ; 1]'], ['3', 'solutions : {-2 ; 3}'], ['2', "l'ensemble {1 ; 2 ; 3}"], ['1', "l'intervalle [0, 1]"]].every(([typed, card]) => text.grade(typed, card).verdict === 'wrong')
      && [['oui', 'oui ; non'], ['heureux', 'heureux, heureusement'], ['pour tout x de [0 ; 1]', 'pour tout x de [0 ; 1]']].every(([typed, card]) => text.grade(typed, card).verdict !== 'wrong'), 'intervalle ou ensemble dans un texte');
    assert([["L'eau a pour formule H2O", text.typeset("L'eau a pour formule H2O.", true)], ['Cl-', 'Cl⁻.'], ['x = 5', 'x = 5 .'], ['(g)..', '(g). .'], ['0,333...', '0,333...']]
      .every(([typed, card]) => text.grade(typed, card).verdict === 'correct'), 'point final d’une formule');
    assert([['Fe^3+', 'Fe³⁺ (ion fer(III))'], ['FeCl3', 'FeCl₃ (chlorure de fer(III))'], ['chlorure de fer(III)', 'chlorure de fer(III) (FeCl₃)'], ['Fe^2+', 'Fe²⁺ (ion fer (II))'], ['CuSO4', 'CuSO₄ (sulfate de cuivre (II))']].every(([typed, card]) => text.grade(typed, card).verdict === 'correct')
      && text.grade('f(x)', 'f(x) (g(x))').verdict === 'wrong', 'précision avec un nombre d’oxydation');
    assert(text.grade('Na^+ et ethanoate', 'Na+ et éthanoate').verdict === 'correct' && text.grade('Na^+ et ethanoate', 'Na+ et éthanoate', { accents: false }).verdict === 'almost'
      && text.grade('x^+ y', 'x+y').verdict === 'wrong', 'accents pardonnés avec une charge tapée autrement');
    assert(['CuSO4.5H2O', 'CuSO4*5H2O', 'cuso4·5h2o'].every((typed) => text.grade(typed, 'CuSO4·5H2O').verdict === 'correct')
      && text.grade('CaSO4.0.5H2O', 'CaSO4·0.5H2O').verdict === 'correct' && text.grade('page 2.3', 'page 2·3').verdict !== 'correct', 'point d’hydrate dans un texte');
    assert([['Ni(NO3)2.6H2O', 'Ni(NO3)2·6H2O'], ['Ni(NO3)2·6H2O', 'Ni(NO3)2.6H2O'], ['(NH4)2Fe(SO4)2.6H2O', '(NH4)2Fe(SO4)2·6H2O'], ['Ba(OH)2*8H2O', 'Ba(OH)2·8H2O']]
      .every(([typed, card]) => text.grade(typed, card, { typos: false }).verdict === 'correct'), 'point d’hydrate après un crochet dans un texte');
    assert([['CaSO_{4}.0.5H_2O', 'CaSO₄.0.5H₂O'], ['Na_{2}CO_{3}.1.5H_{2}O_{2}', 'Na₂CO₃.1.5H₂O₂'], ['6,02.10^23', '6,02·10²³'], ['environ 6,02.10^23', 'environ 6,02·10²³']].every(([typed, card]) => text.grade(typed, card).verdict === 'correct'), 'indice suivi d’un point et d’un nombre décimal');
    assert(text.typeset('Fe^{3+}.6H2O', true) === 'Fe³⁺·6H₂O' && text.typeset('Na^{+}.nH2O', true) === 'Na⁺·nH₂O' && text.typeset('Fe^{3+}', true) === 'Fe³⁺', 'charge entre accolades avant un point d’hydrate, dans un jeu de chimie');
    assert([['CuSO_4*5H_2O', 'CuSO₄.5H₂O'], ['Na_2CO_3*10H_2O', 'Na₂CO₃.10H₂O'], ['OH^-*2H^+', 'OH⁻.2H⁺']].every(([typed, card]) => text.grade(typed, card).verdict === 'correct')
      && text.grade('2*3x_2', '2.3x₂').verdict === 'wrong', 'étoile d’hydrate tapée au clavier');
    assert(['OH^-.2H^+', 'Na^+.2Cl^-'].every((source) => text.grade(source, text.typeset(source, true)).verdict === 'correct'), 'point d’hydrate après une charge, écrit dans un jeu de chimie');
    assert([['CaSO4.1/2H2O', 'CaSO₄·½H₂O'], ['CaSO4.½H2O', 'CaSO₄ · ½ H₂O']].every(([typed, card]) => text.grade(typed, card).verdict === 'correct'), 'point d’un hémihydrate écrit avec ½');
    assert([['CaSO4·1/2H2O', 'CaSO4.1/2H2O'], ['CaSO4.1/2H2O', 'CaSO4·1/2H2O'], ['CaSO4 · 1/2H2O', 'CaSO4.1/2H2O'], ['CaSO4 · 1 / 2H2O', 'CaSO4 · 1/2H2O'], ['CaSO4·1 / 2H2O', 'CaSO4·1/2H2O']].every(([typed, card]) => text.grade(typed, card, { typos: false }).verdict === 'correct'), 'demi-hydrate dans un texte');
    {
      const started = performance.now();
      const card = 'prix € ' + '1'.repeat(20000);
      text.textKey(card);
      text.grade('x', card);
      assert(performance.now() - started < 1000, 'longue suite de chiffres dans un texte lue en ' + Math.round(performance.now() - started) + ' ms');
    }
    assert(text.typeset('^14 6C') === '^14 6C' && text.grade('^14 6C', text.typeset('^14 6C')).verdict === 'correct' && text.typeset('10^2 3x') === '10² 3x'
      && text.typeset('^14_6C') === '¹⁴₆C' && ['x ^14 6C', '(^14 6C)'].every((typed) => text.grade(typed, text.typeset(typed, true)).verdict === 'correct'), 'nombre de masse tapé avant un espace et un numéro atomique');
    assert(['¹⁴₆C', '^14_6C', '^(14)6C', '$^{14}_{6}C$'].every((card) => text.grade('^(14)₆C', card).verdict === 'correct' && text.grade('^{14}₆C', card).verdict === 'correct'), 'masse entre parenthèses et numéro atomique abaissé');
    assert(text.grade('10^2 3x', '10² 3x').verdict === 'correct' && text.grade('3*10^2 5h', '3·10² 5h').verdict === 'correct'
      && text.grade('¹⁴6C', '¹⁴₆C').verdict === 'correct', 'puissance avant un nombre, pas un nucléide');
    assert(text.plain('$\\ce{NO_{3}-/NO}$') === 'NO₃⁻/NO' && text.grade('NO3^-/NO', '$\\ce{NO_{3}-/NO}$').verdict === 'correct'
      && text.plain('$\\ce{^{14}_{6}C}$') === '¹⁴₆C', 'charge après un indice entre accolades');
    assert(text.plain('$\\ce{[Na+(aq)]}$') === '[Na⁺(aq)]' && text.plain('$\\ce{Na+(aq)Cl-(aq)}$') === 'Na⁺(aq)Cl⁻(aq)', 'signe avant un état dans une formule');
    assert(text.plain('$\\ce{Cu^2+(cr)}$') === 'Cu²⁺(cr)' && text.plain('$\\ce{Na^+(cr)}$') === 'Na⁺(cr)' && text.plain('$\\ce{Co(en)3}$') === 'Co(en)₃', 'charge avant un mot entre parenthèses');
    assert(text.plain('$\\ce{Fe^{III}Cl3}$') === 'Fe^(III)Cl₃' && text.plain('$\\ce{X^{n}Y}$') === 'XⁿY', 'groupe en exposant dans une formule de \\ce');
    assert(text.chemicalFormula('Fe^(III)Cl_3').tex === '$\\ce{Fe^{III}Cl3}$' && text.chemicalFormula('Fe^(3+)').tex === '$\\ce{Fe^{3+}}$', 'groupe tapé entre parenthèses écrit pour mhchem');
    assert(text.chemicalFormula('NO₃−·5H₂O').tex === '$\\ce{NO3-*5H2O}$' && text.chemicalFormula('CuSO₄·5H₂O').text === 'CuSO₄·5H₂O', 'point d’hydrate écrit pour mhchem');
    assert(text.chemicalFormula('NaCl 10%').tex === '$\\ce{NaCl 10\\%}$' && text.chemicalFormula('NaCl 10%').text === 'NaCl 10%'
      && text.chemicalFormula('A & B').tex === '$\\ce{A \\& B}$' && text.chemicalFormula('H2O}') === null && text.chemicalFormula('{H2O') === null
      && text.chemicalFormula('\\ce{H2O') === null && text.chemicalFormula('\\mathrm{H_2O') === null, 'formule du panneau que KaTeX dessine');
    assert(text.chemicalFormula('\\ce{X_q}').text === null && text.chemicalFormula('\\ce{C_nH_{2n+2}}').text === 'CₙH₂ₙ₊₂', 'indice d’une lettre dans \\ce');
    assert(text.chemicalFormula('NO_3-').text === 'NO₃⁻' && text.typeset('x_1', true) === 'x₁', 'indice d’élément tapé avec un tiret bas');
    for (const [typed, expected, verdict] of [['Na^+ et Cl- et K+', 'Na⁺ et Cl⁻ et K⁺', 'correct'], ['Fe^3+ et Fe^{2+} en solution', 'Fe³⁺ et Fe²⁺ en solution', 'correct'],
      ['Fe^3+ et Fe2+ en solution', 'Fe³⁺ et Fe²⁺ en solution', 'wrong'], ['e^-x', 'e-x', 'wrong'], ['na^+ ET cl- et k+', 'Na⁺ et Cl⁻ et K⁺', 'correct']]) {
      assert(text.grade(typed, expected).verdict === verdict, 'charge avec ou sans chapeau: ' + typed + ' pour ' + expected);
    }
    for (const typed of ['Na+, K⁺ et Cl-', 'Na⁺, K+ et Cl⁻', 'CuSO₄.5H2O et Na+']) {
      assert(text.grade(typed, text.typeset(typed.replace(/⁺/g, '+').replace(/⁻/g, '-').replace(/₄/g, '4'), true)).verdict === 'correct', 'charges tapées et écrites mêlées: ' + typed);
    }
    for (const [typed, expected, verdict] of [['acide sulfurique', 'acide sulfurique (H₂SO₄)', 'correct'], ['H2O', 'H₂O (eau)', 'correct'], ['eau', 'H₂O (eau)', 'wrong'],
      ['acide ethanoique CH3COOH', 'acide éthanoïque CH₃COOH', 'correct'], ["l'eau H2O", 'l’eau H₂O', 'correct'], ['2', '2 (x+1)', 'wrong'], ['acide', 'acide sulfurique (H₂SO₄)', 'wrong'],
      ['H2O', 'H₂O (eau, liquide)', 'correct'], ['F = ma', 'F = ma (2e loi de Newton)', 'wrong']]) {
      assert(text.grade(typed, expected).verdict === verdict, 'mots à côté d’une formule: ' + typed + ' pour ' + expected + ': ' + text.grade(typed, expected).verdict);
    }
    assert(text.grade('acide ethanoique CH3COOH', 'acide éthanoïque CH₃COOH', { accents: false }).verdict === 'almost', 'accents d’une formule sans tolérance');
    assert(text.grade('oeuf H2O', 'œuf H₂O', { accents: false }).verdict === 'correct', 'ligature à côté d’une formule');
    for (const [typed, expected] of [['pH = 7', 'pH ≠ 7'], ['ΔG = 0', 'ΔG ≠ 0'], ['x ∈ AB', 'x ∉ AB'], ['ab < 1', 'ab ≮ 1']]) {
      assert(text.grade(typed, expected).verdict === 'wrong', 'signe barré pris pour un accent: ' + typed);
    }
    /* An index or a charge makes the whole answer a formula, words included. */
    for (const [typed, expected, verdict] of [['eau', 'eau / H₂O', 'wrong'], ['H2O', 'eau / H₂O', 'wrong'], ['H2O2', 'eau / H₂O', 'wrong'],
      ['eau / H2O', 'eau / H₂O', 'correct'], ['acide H2SO4', 'acide H₂SO₄', 'correct'], ['acide H_2SO_4', 'acide H₂SO₄', 'correct'],
      ['acide H3SO4', 'acide H₂SO₄', 'wrong'], ['glucose C_6H_12O_6', 'glucose C₆H₁₂O₆', 'correct'], ['le T_1', 'le T₁', 'correct'],
      ['hydroxyde de calcium (CaOH)2', 'hydroxyde de calcium Ca(OH)₂', 'wrong'], ['sulfate d’ammonium 2SO4', 'sulfate d’ammonium (NH₄)₂SO₄', 'wrong'],
      ['PH3(aq)', 'NH₃(aq)', 'wrong'], ['CuSO4', 'CuSO₄(aq)', 'wrong'], ['CO2 -> CO2', 'CO₂(g) → CO₂(aq)', 'wrong'], ['CO2(g) -> CO2(aq)', 'CO₂(g) → CO₂(aq)', 'correct'],
      ['V0 sin a', 'V₀ sin θ', 'wrong'], ['V0 sin theta', 'V₀ sin θ', 'correct'],
      ['t', 'v = d / t (vitesse)', 'wrong'], ['cos', 'cos(π/6) (cosinus)', 'wrong'], ['Cu', 'Cu²⁺ / Cu', 'wrong'], ['Na- et Cl+', 'Na⁺ et Cl⁻', 'wrong']]) {
      assert(text.grade(typed, expected).verdict === verdict, typed + ' pour ' + expected + ': ' + text.grade(typed, expected).verdict);
    }
    for (const [typed, expected, verdict] of [['Cl -', 'Cl⁻', 'correct'], ['Fe^3 +', 'Fe³⁺', 'correct'], ['Cu^2 +(aq)', 'Cu²⁺(aq)', 'correct'], ['Cu^2+( a q )', 'Cu²⁺(aq)', 'correct'],
      ['Na + + Cl - -> NaCl', 'Na⁺ + Cl⁻ → NaCl', 'correct'], ['x  -  >  0', 'x -> 0', 'correct'], ['O^2- > F^- > Na^+ > Mg^2+', 'O²⁻ > F⁻ > Na⁺ > Mg²⁺', 'correct'],
      ['I- > Br- > Cl- > F-', 'I⁻ > Br⁻ > Cl⁻ > F⁻', 'correct'], ['x^2 - y', 'x²⁻ʸ', 'wrong'], ['e^- x', 'e^-x', 'correct'], ['x^+ y', 'x^+y', 'correct'], ['x⁺ 2', 'x⁺2', 'correct'],
      ['e-x', 'e⁻ˣ', 'wrong'], ['x-1', 'x⁻¹', 'wrong'], ['Na+ (s)', 'Na⁺ (chlorure)', 'wrong'], ['CuSO4.5H2O', 'CuSO₄ · 5H₂O', 'correct'], ['2.3(x+1)', '2·3(x+1)', 'wrong'], ['2,3(x+1)', '2·3(x+1)', 'wrong']]) {
      assert(text.grade(typed, expected).verdict === verdict, typed + ' pour ' + expected + ': ' + text.grade(typed, expected).verdict);
    }
    {
      const read = (tex) => io.parseCards('\\begin{description}\\item[a] ' + tex + '\\end{description}')[0].def;
      assert(read('ligne 1 \\\\ [2pt] ligne 2') === 'ligne 1\nligne 2', 'option d’un saut de ligne après un espace');
      assert(read('fin\\\n\nsuite') === 'fin\nsuite', 'barre oblique inverse en fin de ligne');
      assert(io.parseCards('\\begin{description}\\item[' + 'a'.repeat(400) + '] texte\\end{description}')[0]?.term.length === 400, 'terme long d’une liste description');
      assert(io.parseCards('\\begin{tabular},commence un tableau\n\\end{tabular},termine un tableau').length === 2
        && io.parseCards('\\begin{tabular}{ll} chat, chien & cat, dog \\\\ \\end{tabular}').length === 1, 'lignes délimitées sur des environnements LaTeX');
      for (const source of ['\\begin{tabular}{ll} chat & cat; kitten \\\\\nchien & dog; hound \\\\ \\end{tabular}',
        '\\begin{description} \\item[chat] cat, kitten\n\\item[chien] dog, hound \\end{description}',
        '\\begin{tabular}{ll} Mot, a & Sens, b \\\\ \\midrule\n\\textit{chat} & cat, kitten \\\\\n\\textit{chien} & dog, hound \\\\ \\end{tabular}']) {
        assert(io.parseCards(source).map((card) => card.term.replace(/\*/g, '')).join('|') === 'chat|chien', 'tableau LaTeX sur peu de lignes: ' + source);
      }
      assert(io.parseCards('\\section;crée une section\n\\begin{tabular};commence un tableau').length === 2
        && io.parseCards('\\usepackage{a,b}\\begin{tabular}{l} seul \\end{tabular}').length === 0, 'lignes de commandes LaTeX sans environnement fermé');
      assert(read('\\SI{3}{mol} et \\si{\\mole\\per\\litre}') === '3 mol et mol/L' && read('\\qty{9.81}{\\metre\\per\\second\\squared}') === '9.81 m/s²'
        && read('\\SI{1}{\\cubic\\centi\\metre}') === '1 cm³' && read('\\si{\\newton\\metre}') === 'N·m', 'unités de siunitx');
      for (const [source, line] of [['\\SI{5}{\\kilogram}', '5 kg'], ['\\SI{9.81 \\pm 0.01}{\\metre}', '(9.81 ± 0.01) m'], ['\\num{6.02e23}', '6.02×10²³'],
        ['\\SI{6.02 \\times 10^{23}}{\\per\\mole}', '6.02 × 10²³ mol⁻¹'], ['\\SIrange{1}{2}{\\metre}', '1–2 m'], ['\\SIlist{1;2}{\\metre}', '1 m, 2 m'],
        ['\\SI{3}{\\metre\\tothe{4}}', '3 m⁴'], ['\\SI{3}{\\gram\\per\\mol}', '3 g/mol'], ['\\si{\\kilo m}', 'km'], ['\\ang{90}', '90°'],
        ['\\SI{2}{\\per\\square\\metre}', '2 m⁻²'], ['\\SI{5}{\\milli\\tesla}', '5 mT'], ['\\si{\\milli\\tesla\\metre}', 'mT·m'], ['\\SI{9.81}{m/s^2}', '9.81 m/s²'],
        ['\\si{m.s^{-1}}', 'm·s⁻¹'], ['\\SI{2.5e+3}{\\gram}', '2.5×10³ g'], ['\\si{\\metre^{2}}', 'm²'], ['\\si{\\metre/\\second}', 'm/s'],
        ['\\SI{2}{\\dm\\cubed}', '2 dm³'], ['\\SI{2}{\\tesla\\cubed}', '2 T³'], ['\\SI{90}{\\degree}', '90°'], ['\\SI{25}{\\celsius}', '25 °C'],
        ['\\SI{2}{\\femto\\second}', '2 fs'], ['\\SI{3}{\\mole\\per\\day}', '3 mol/d'], ['\\SI{2}{\\milli\\furlong\\cubed}', '2 mfurlong³'],
        ['\\SI{3}{\\mole\\per}', '3 mol'], ['\\SI{6}{\\text{entités}\\per\\mole}', '6 entités/mol'], ['\\SI{1}{\\highlight{red}\\metre}', '1 m'],
        ["\\SI{6.02e23}{entit\\'es}", '6.02×10²³ entités'], ["\\SI{6}{entit\\'es\\per\\mole}", '6 entités/mol'], ['\\SI{1}{\\oe uf\\per\\day}', '1 œuf/d'],
        ['\\SI{2}{\\l}', '2 L'], ['\\num{3.0 +- 0.1}', '3.0 ± 0.1'], ['\\num{2x3}', '2 × 3'], ['\\num{e3}', '10³'], ['\\SI{5}{\\$}', '5 \\$'],
        ['$v = \\SI{3}{\\metre\\per\\second}$', '$v = \\text{3 m/s}$'], ['$\\SI{5}{\\percent}$', '$\\text{5 \\%}$'], ['\\si{\\milli\\metre\\of{Hg}}', 'mm(Hg)'], ['\\SI{3}{\\joule\\per\\mole\\kelvin}', '3 J·mol⁻¹·K'], ['\\SI{3}{\\joule\\per\\mole\\per\\kelvin}', '3 J/(mol·K)'], ['\\SI{3}{\\gram\\of{\\ce{H2O}}}', '3 g(H₂O)'], ['\\SI{3}{\\ce{H2O}}', '3 H₂O'], ['\\num{6.022 140 76 e23}', '6.02214076×10²³'], ['\\num{3.141 59}', '3.14159'], ['\\ce{$x$ H2O}', '$\\ce{{x} H2O}$'], ['\\ce{A ->[$h\\nu$] B}', '$\\ce{A ->[{h\\nu}] B}$'], ['\\num{.5}', '0.5'], ['\\num{1.23(4)e5}', '1.23(4)×10⁵'], ['\\num{-e3}', '-10³'], ['\\si{J.mol^{-1}.K^{-1}}', 'J·mol⁻¹·K⁻¹'],
        ['\\SI{\\approx 3}{\\metre}', '≈ 3 m'], ['\\num{<= 3}', '≤ 3'], ['\\num{\\ll 1}', '≪ 1'],
        ['\\num{1.5 \\pm 0.2 e3}', '(1.5 ± 0.2)×10³'], ['\\num{1.5 +- 0.2 \\times 10^3}', '(1.5 ± 0.2) × 10³'],
        ['\\num{1d3}', '1×10³'], ['\\num{2.5D-4}', '2.5×10⁻⁴'],
        ['\\num{+345}', '345'], ['\\num{-0}', '0'], ['\\num{12.3(0)}', '12.3'], ['\\num{1.5 +- 0.0}', '1.5'], ['\\num{10.}', '10'], ['\\num{444e0}', '444'],
        ['\\num{1.e3}', '1×10³'], ['\\SI{+5}{\\metre}', '5 m'], ['\\num{-0.5}', '-0.5'], ['\\num{12.3(4)}', '12.3(4)'], ['\\num{+-0}', '± 0'],
        ['\\ang{-0;1;}', '-1′'], ['\\ang{+10;;}', '10°'], ['\\ang{-10;30;}', '-10°30′'], ['\\ang{-0;;}', '0°'], ['\\ang{;;1}', '1″'],
        ['\\^\\i le', 'île'], ['ma\\^\\i tre', 'maître'], ['na\\"\\i ve', 'naïve'], ['\\^{\\i} le', 'î le'],
        ['Kar\\i{}k', 'Karık'], ['\\i le', 'ıle'],
        ["caf\\' e", 'café'], ['\\^ \\i le', 'île'],
        ['\\begin{minipage}{5cm}[H+] ion\\end{minipage}', '[H+] ion'], ['\\begin{itemize}[ \\item pomme\\end{itemize}', '[\npomme'],
        ['\\begin{itemize}[nosep]\\item pomme \\item poire\\end{itemize}', 'pomme\npoire'], ['\\begin{minipage}{5cm}texte\\end{minipage}', 'texte'], ['\\begin{center}[H+] ion\\end{center}', '[H+] ion'],
        ['\\foreignlanguage{english}{cat}', 'cat'], ['\\scalebox{0.8}{x}', 'x'], ['\\fcolorbox{red}{blue}{t}', 't'], ['\\resizebox{2cm}{!}{y}', 'y'],
        ['\\small [H+]', '[H+]'], ['\\large [H+] et [OH-]', '[H+] et [OH-]'], ['\\scshape [x]', '[x]'],
        ['\\centering [H+]', '[H+]'], ['\\hfill [H+]', '[H+]'], ['\\raggedright [H+] = 1', '[H+] = 1'], ['a\\enspace [x]', 'a [x]'],
        ["\\'{\\AE}", 'Ǽ'], ["\\'\\o", 'ǿ'], ['\\^{\\i}', 'î'],
        ['5\\,\\texteuro', '5 €'], ['A \\textrightarrow{} B', 'A → B'], ['2\\ieme{} rang', '2ᵉ rang'], ['1\\ier{} juin', '1ᵉʳ juin'],
        ['\\si{\\metre\\tothe{0.5}}', 'm^(0.5)'], ['\\si{\\per\\metre\\tothe{-2}}', 'm²'], ['\\si{\\per\\metre\\tothe{0.5}}', 'm^(-0.5)'],
        ['\\SI{5}{\\us}', '5 µs'], ['\\SI{5}{\\ug}', '5 µg'], ['\\SI{5}{\\kohm}', '5 kΩ'], ['\\SI{5}{\\decibel}', '5 dB'],
        ['\\SI{9.81}{m\\,s^{-2}}', '9.81 m·s⁻²'], ['\\SI{8.314}{J\\,K^{-1}\\,mol^{-1}}', '8.314 J·K⁻¹·mol⁻¹'], ['\\si{\\newton.\\metre}', 'N·m'], ['\\si{J/(\\mole\\kelvin)}', 'J/(mol·K)'],
        ['\\num{1e-05}', '1×10⁻⁵'], ['\\num{1.6E-019}', '1.6×10⁻¹⁹'], ['\\num{6.02e+023}', '6.02×10²³'], ['\\num{007}', '7'], ['\\num{00.5}', '0.5'],
        ['\\num{0.05}', '0.05'], ['\\num{100}', '100'], ['\\num{12.3(05)}', '12.3(5)'], ['\\num{-007}', '-7'],
        ['\\num{- 5}', '-5'], ['\\num{+ 5}', '5'], ['\\SI{- 5}{\\metre}', '-5 m'], ['\\num{< - 5}', '< -5'], ['\\num{3 - 1}', '3 - 1'],
        ['$\\SI{3}{m^x}$', '$\\text{3 m\\textasciicircum{}x}$'],
        ['5~\\textmu m', '5 µm'], ['35~\\textperthousand', '35 ‰'], ['\\S 3', '§3'], ['l\\textquoteright eau', 'l’eau'], ['25~\\textdegree C', '25 °C'], ['\\pu{8.314 J K-1 mol-1}', '$\\pu{8.314 J K-1 mol-1}$']]) {
        assert(read(source) === line, source + ' donne ' + read(source));
      }
      /* A run of spaces after a caret is no reason to read slowly. */
      const spaced = performance.now();
      read('\\num{1^' + ' '.repeat(40000) + 'x} \\si{\\metre^' + ' '.repeat(40000) + 'x}');
      assert(performance.now() - spaced < 2000, 'des espaces après un chapeau lus en ' + Math.round(performance.now() - spaced) + ' ms');
      const zeros = performance.now();
      const zero = '0'.repeat(40000) + '.' + '0'.repeat(40000) + '1';
      read('\\num{-' + zero + ' +- ' + zero + '}');
      assert(performance.now() - zeros < 2000, 'une longue suite de zéros lue en ' + Math.round(performance.now() - zeros) + ' ms');
      const blank = performance.now();
      read('a \\num{' + ' '.repeat(40000) + '}');
      assert(performance.now() - blank < 2000 && read('\\num{ -e3}') === '-10³', 'des espaces avant un nombre lus en ' + Math.round(performance.now() - blank) + ' ms');
      assert(read('x%\n\ny') === 'x\ny' && read('x%\n  \n y') === 'x\ny' && read('hydro%\n  gen') === 'hydrogen'
        && read('x\n% c\n\ny') === 'x\ny' && read('x\n% c\ny') === 'x y', 'commentaire avant une ligne vide');
    }
    assert(text.grade('V = U oplus W', '$V = U \\oplus W$').verdict === 'correct', 'oplus tapé');
    assert(text.grade('XOR', 'XOR / ⊕').verdict === 'correct', 'texte avec ⊕ pris pour une formule');
    assert(text.grade('SO4^2-', '$\\ce{SO4^2-}$').verdict === 'correct', 'ion écrit avec mhchem');
    for (const [source, line] of [['Cu^2+/Cu', 'Cu²⁺/Cu'], ['Fe^3+, Fe^2+', 'Fe³⁺, Fe²⁺'], ['H3O+/H2O', 'H₃O⁺/H₂O'], ['[H+][OH-]', '[H⁺][OH⁻]'],
      ['(H+)2', '(H⁺)₂'], ['[Fe^3+]', '[Fe³⁺]'], ['(OH^-)2', '(OH⁻)₂'], ['(OH-)', '(OH-)'], ['1/2O2', '1/2O₂'],
      ['0.5 O2', '0.5 O₂'], ['A ->[\\Delta] B', 'A →[Δ] B'], ['A ->[\\text{T = 300 K}] B', 'A →[T = 300 K] B'], ['A ->[\\text{cat. Pt}] B', 'A →[cat. Pt] B'],
      ['^{234}_{90}Th + ^4_2\\alpha', '²³⁴₉₀Th + ⁴₂α'], ['x=0.5', 'x=0.5'], ['[H+]=0.1', '[H⁺]=0.1'], ['(NH4)2.5H2O', '(NH₄)₂·5H₂O'], ['x^n-1', 'xⁿ-1'], ['A^2n', 'A²n'], ['M^n+', 'Mⁿ⁺'], ['{}^{14}C', '¹⁴C'], ['A\\bond{=}B', 'A=B'], ['C_nH_{2n+2}', 'CₙH₂ₙ₊₂'], ['A\\bond{#}B', 'A≡B'], ['{(NH4)2}SO4', '(NH4)2SO₄'], ['{Fe}^{3+}', 'Fe³⁺'], ['Zn|Zn^2+||Cu^2+|Cu', 'Zn|Zn²⁺||Cu²⁺|Cu'], ['\\mu-Cl', 'μ-Cl'], ['e^- + \\nu_e', 'e⁻ + νₑ'], ['A <=>>[T] B', 'A ⇌[T] B'], ['A ->[H2O][\\Delta T] B', 'A →[H₂O][ΔT] B'], ['(0.5 O2)', '(0.5 O₂)'], ['CO2 ^, O2 ^', 'CO₂ ↑, O₂ ↑'], ['AgCl v, BaSO4 v', 'AgCl ↓, BaSO₄ ↓'], ['CaSO4.0.5H2O', 'CaSO₄·0.5H₂O'], ['12.34.56', '12.34·56'], ['CuSO4*5H2O', 'CuSO₄·5H₂O'],
      ['Cu^{2+}_{(aq)}', 'Cu²⁺(aq)'], ['H2O_{(l)}', 'H₂O(l)'], ['Fe_{(s)} + Cu^2+_(aq)', 'Fe(s) + Cu²⁺(aq)'],
      ['^14_6C', '¹⁴₆C'], ['_6^14C', '¹⁴₆C'], ['^14C^2+', '¹⁴C²⁺'], ['^0_-1e', '⁰₋₁e'], ['2^1H', '2¹H'],
      ['CuSO_4.5H2O', 'CuSO₄·5H₂O'], ['CaSO_4.0.5H2O', 'CaSO₄·0.5H₂O'], ['X_2-*5H2O', 'X₂−·5H₂O'], ['X_{2}-.5H2O', 'X₂−.5H₂O'],
      ['A<-B', 'A←B'], ['Na+->Na', 'Na⁺→Na'], ['Cu^2+<-Cu', 'Cu²⁺←Cu'], ['Cl-->Cl', 'Cl−→Cl'], ['A->[H2O]B', 'A→[H₂O]B'],
      ['Na^+Cl^-', 'Na⁺Cl⁻'], ['Ca^2+(OH)2', 'Ca²⁺(OH)₂'], ['A^2-[B]', 'A²⁻[B]'], ['x^n-1', 'xⁿ-1']]) {
      assert(text.plain('$\\ce{' + source + '}$') === line, source + ' lu ' + text.plain('$\\ce{' + source + '}$'));
    }
    assert(text.grade('Cu^2+/Cu', '$\\ce{Cu^2+/Cu}$').verdict === 'correct', 'charge avant une barre oblique');
    assert(text.grade('CaSO4·0.5H2O', '$\\ce{CaSO_4.0.5H2O}$').verdict === 'correct' && text.typeset('Na_2CO_3.10H2O', true) === 'Na₂CO₃·10H₂O'
      && text.typeset('Ca_3(PO_4)_2.5H2O', true) === 'Ca₃(PO₄)₂·5H₂O', 'point d’hydrate après un indice tapé');
    assert(text.grade('^4_2\\alpha', '$\\ce{^4_2\\alpha}$').verdict === 'correct' && text.grade('⁴₂α', '$\\ce{^4_2\\alpha}$').verdict === 'correct'
      && text.grade('A ->[cat. Pt] B', '$\\ce{A ->[\\text{cat. Pt}] B}$').verdict === 'correct', 'commande dans \\ce');
    assert(text.grade('H2O_{(l)}', '$\\ce{H2O_{(l)}}$').verdict === 'correct' && text.grade('CuSO4.1/2H2O', '$\\ce{CuSO4.1/2H2O}$').verdict === 'correct'
      && text.grade('x_(s)', 'xₛ').verdict === 'correct', 'état abaissé et demi-hydrate tapés');
    assert(text.grade('^14C', '$\\ce{{}^{14}C}$').verdict === 'correct' && text.grade('{}^{14}C', '$\\ce{{}^{14}C}$').verdict === 'correct', 'groupe vide dans \\ce');
    for (const typed of ['_6^14C', '^14_6C', '_{6}^{14}C', '₆¹⁴C', '¹⁴₆C', '6¹⁴C', '¹⁴6C', '^(14)6C', '^{14}6C']) {
      for (const card of ['$\\ce{_6^14C}$', '$\\ce{^14_6C}$', '¹⁴₆C', '₆¹⁴C']) assert(text.grade(typed, card).verdict === 'correct', 'nucléide tapé ' + typed + ' pour ' + card);
    }
    assert(text.grade('^146C', '¹⁴₆C').verdict === 'wrong' && text.grade('^14₆C', '¹⁴₆C').verdict === 'correct'
      && text.grade('^14 6C', '¹⁴₆C').verdict === 'wrong' && text.grade('^14 6C', '^146C').verdict === 'correct', 'nombres d’un nucléide collés ou mêlés');
    assert(text.grade('10^(2)3x', '10²3x').verdict === 'correct' && text.grade('10^(2)3x', '10²₃x').verdict === 'wrong', 'puissance entre parenthèses avant un nombre, pas un nucléide');
    for (const [typed, expected] of [['²2 2H', '²22H'], ['2, ²2Na', '2,²2Na'], ['¹ ⁴₆C', '¹⁴₆C'], ['2, ^14_6C', '2,¹⁴₆C']]) {
      assert(text.grade(typed, expected).verdict === 'correct', 'espaces autour d’un nucléide: ' + typed);
    }
    assert(text.grade('x_1^2y', 'x²₁y').verdict === 'correct' && text.grade('x^21y', 'x²₁y').verdict === 'wrong', 'indice et exposant dans les deux ordres hors nucléide');
    assert(text.grade('A <=>> B', '$\\ce{A <=>> B}$').verdict === 'correct' && text.grade('A <=> B', '$\\ce{A <=>> B}$').verdict === 'correct'
      && text.grade('A -> B', '$\\ce{A <=>> B}$').verdict === 'wrong', 'équilibre écrit <=>>');
    assert(text.grade('CaCO3 -> CaO + CO2 ^', '$\\ce{CaCO3 -> CaO + CO2 ^}$').verdict === 'correct'
      && text.grade('CaCO3 -> CaO + CO2', '$\\ce{CaCO3 -> CaO + CO2 ^}$').verdict === 'wrong', 'flèche d’un gaz tapée ^');
    for (const typed of ['C2H6 + 3.5 O2 -> 2CO2 + 3H2O', 'C2H6 + 3,5 O2 -> 2CO2 + 3H2O']) {
      assert(text.grade(typed, '$\\ce{C2H6 + 3.5 O2 -> 2CO2 + 3H2O}$').verdict === 'correct', 'coefficient décimal: ' + typed);
    }
    assert(text.grade('CaSO4.0.5H2O', '$\\ce{CaSO4.0.5H2O}$').verdict === 'correct', 'hydrate à coefficient décimal');
    assert(text.grade('CaCO3 ->[\\Delta] CaO + CO2', '$\\ce{CaCO3 ->[\\Delta] CaO + CO2}$').verdict === 'correct', 'condition en LaTeX sur une flèche');
    assert(text.typeset('CaSO4.0,5H2O', true) === 'CaSO₄·0,5H₂O' && text.typeset('CaSO4.0.5H2O', true) === 'CaSO₄·0.5H₂O' && text.grade('CaSO4.0.5H2O', 'CaSO₄·0,5H₂O').verdict === 'correct'
      && text.grade('CaSO4·0.5H2O', text.typeset('CaSO4.0.5H2O', true)).verdict === 'correct', 'hydrate décimal dans un jeu de chimie');
    assert(text.textKey('$\\frac{1}{2}$') === text.textKey('½'), 'même invite');
    assert(text.typeset('x^2 et $x^2$') === 'x² et $x^2$', 'le LaTeX ne doit pas changer');
    for (const [typed, written] of [['Cu^2+(s)', 'Cu²⁺(s)'], ['Cu^2+, Fe^3+', 'Cu²⁺, Fe³⁺'], ['Cu^2+/Cu', 'Cu²⁺/Cu'], ['x^2-1', 'x²-1'],
      ['NO_3-', 'NO₃-'], ['O^2- > F^-', 'O²⁻ > F⁻'], ['x - > 0', 'x - > 0'], ['10^3+/-5', '10³+/-5'], ['2^3-.1', '2³-.1'], ['Fe^3+/Fe^2+', 'Fe³⁺/Fe²⁺']]) {
      assert(text.typeset(typed) === written && text.grade(typed, written).verdict === 'correct', typed + ' écrit ' + text.typeset(typed));
    }
    for (const [typed, expected] of [['Na^{+}', 'Na⁺'], ['OH^(-)', 'OH⁻'], ['M^n+', 'Mⁿ⁺'], ['M -> M^n+ + n e-', 'M → Mⁿ⁺ + n e-'], ['Mg^{2}+', '$\\ce{Mg^{2}+}$'], ['SO4^{2}-', '$\\ce{SO4^{2}-}$'], ['Mg^(2)+', 'Mg²⁺'], ['Fe^{3}+ + 3OH-', 'Fe³⁺ + 3OH⁻'], ['Mg^{2}+(aq)', 'Mg²⁺(aq)']]) {
      assert(text.grade(typed, expected).verdict === 'correct', 'charge après des chiffres entre accolades: ' + typed);
    }
    assert(text.plain('$\\ce{SO4^{2}-}$') === 'SO₄²-' && text.plain('$\\ce{Mg^{2}+}$') === 'Mg²⁺' && text.chemicalFormula('Mg^2+(s) + H_2O').text === 'Mg²⁺(s) + H₂O', 'charge après des accolades');
    return cases.length + ' cas';
  });

  const katex = await mathReady();
  check('KaTeX dessine le LaTeX des cartes', () => {
    assert(katex, 'KaTeX ne se charge pas');
    assert(cardText('$\\frac{1}{2}$').querySelector('.katex'), 'formule non dessinée');
    assert(cardText('$\\ce{H2O}$').querySelector('.katex'), 'chimie non dessinée');
    assert(!cardText('5 $ et 10 $').querySelector('.math'), 'des prix pris pour du LaTeX');
    assert(cardText('$\\frac{1}{$').querySelector('.katex-error'), 'erreur non signalée');
    return 'KaTeX ' + katex.version;
  });

  /* Molecules are drawn from chemfig with its geometry, and read as their
     molecular formula, an empty vertex a carbon with its hydrogens. */
  check('chemfig dessine et lit les molécules', () => {
    const formulas = [
      ['\\chemfig{H-C(-[2]H)(-[6]H)-H}', 'CH₄'], ['\\chemfig{-[:30]-[:-30]OH}', 'C₂H₆O'],
      ['\\chemfig{H_3C-O-CH_3}', 'C₂H₆O'], ['\\chemfig{*6(-=-=-=)}', 'C₆H₆'], ['\\chemfig{**6(------)}', 'C₆H₆'],
      ['\\chemfig{*6(------)}', 'C₆H₁₂'], ['\\chemfig{H-C~C-H}', 'C₂H₂'],
      ['\\chemfig{*6(-=*6(-=-=-)-=-=)}', 'C₁₀H₈'],
      ['\\chemfig{H_2N-[:30](-[:90])-[:-30](=[:-90]O)-[:30]OH}', 'C₃H₇NO₂'],
      ['\\chemfig{*5(-N(-H)---(-C(=[::60]O)-[::-60]OH)-)}', 'C₅H₉NO₂'],
      ['\\chemfig{C|{(CH_3)_3}-OH}', 'C₄H₁₀O'],
      ['\\chemfig{\\cdot CH_3}', 'CH₃'], ['\\chemfig{\\oplus N-H}', 'HN'], ['\\chemfig{\\phantom{CH_{3}}-OH}', 'HO'], ['\\chemfig{CuSO_4\\cdot5H_2O}', 'CuH₁₀O₉S'], ['\\chemfig{H_0-O-H}', 'HO'], ['\\chemfig{R_2-OH}', 'HOR'], ['\\chemfig{N(-[2]R)(-[6]R)-H}', 'HNR₂'], ['\\chemfig{R_{1}-O-R_1}', 'OR₂'], ['\\chemfig{NR_2}', 'NR₂'],
      ['\\chemfig{(-[:0])(-[:0])-[:0]}', 'C₂H₂'],
    ];
    for (const [code, formula] of formulas) {
      const read = text.plain('$' + code + '$');
      assert(read === formula, code + ' se lit ' + read);
    }
    const square = chemfig.layout('\\chemfig{A*4(-B-C-D-)}');
    const at = Object.fromEntries(square.atoms.map((atom) => [atom.raw, [atom.x, atom.y].map(Math.round).join(',')]));
    assert(at.A === '0,0' && at.B === '3,0' && at.C === '3,3' && at.D === '0,3', 'carré: ' + JSON.stringify(at));
    const ring = chemfig.layout('\\chemfig{A-B*5(-C-D-E-F-)}');
    const c = ring.atoms.find((atom) => atom.raw === 'C');
    const f = ring.atoms.find((atom) => atom.raw === 'F');
    assert(Math.abs(c.x - f.x) < 1e-9 && Math.abs(c.y + f.y) < 1e-9, 'le cycle n’est pas dans l’axe de la liaison');
    const benzene = chemfig.layout('\\chemfig{*6(-=-=-=)}');
    assert(benzene.lines.filter((line) => line.kind === '=' && line.shift === 1).length === 3, 'doubles liaisons hors du cycle');
    for (const wrong of ['\\chemfig{\\charge{90=\\|}{X}}', '\\chemfig{A-B(}', '\\chemfig{*2(--)}', '\\chemfig{!{x}}',
      '\\chemfig{' + 'A('.repeat(40) + '}']) {
      assert(chemfig.layout(wrong).error, 'pas d’erreur pour ' + wrong);
    }
    assert(chemfig.layout('\\chemfig{' + '-'.repeat(500) + '}').error, 'molécule sans limite');
    assert(chemfig.layout('\\chemfig{' + 'A'.repeat(500) + '}').error, 'groupe sans limite');
    assert(chemfig.layout('\\chemfig{A-[:' + '9'.repeat(400) + ']B}').error, 'angle infini accepté');
    assert(text.plain('$\\chemfig{**6(=-=-=-)}$') === 'C₆H₆', 'cercle et doubles liaisons');
    assert(chemfig.layout('\\chemfig{A?[a]-B-[2]C?[a,1,draw=none]}').lines.length === 2, 'crochet draw=none dessiné');
    const stepped = chemfig.layout('\\chemfig[angle increment=+30]{A-[1]B}').atoms.find((atom) => atom.raw === 'B');
    assert(Math.abs(stepped.y - 1.5) < 1e-9, 'angle increment=+30 ignoré');
    assert(chemfig.layout('\\chemfig{A-[,,,,draw=none]B-C}').lines.length === 1, 'liaison draw=none dessinée');
    const dotted = chemfig.layout('\\chemfig{CuSO_4\\cdot xH_2O}').atoms.map((atom) => text.plain('$' + atom.raw + '$')).join('|');
    assert(dotted === 'Cu|S|O₄·x|H₂|O', 'espace après une commande dans un atome: ' + dotted);
    const svg = cardText('$\\chemfig{H-O-H}$').querySelector('svg.chemfig');
    assert(svg && svg.querySelectorAll('line').length === 2 && svg.querySelectorAll('text').length === 3, 'eau mal dessinée');
    assert(svg.getAttribute('aria-label') === 'H₂O', 'nom lu: ' + svg.getAttribute('aria-label'));
    const arc = (code) => cardText('$\\chemfig{' + code + '}$').querySelector('path').getAttribute('d').split(' ').slice(4, 6).join(' ');
    assert(arc('**[30,330]6(------)') === '1 0' && arc('**[330,30]6(------)') === '1 1', 'sens des arcs');
    assert(cardText('$\\chemfig{\\lewis{X}}$').querySelector('.math-error'), 'erreur non signalée');
    /* A dashed hook between far atoms draws a bounded number of dashes. */
    let far = 'A?[a]' + '-[,5]A'.repeat(40);
    while (far.length + 6 <= 1000) far += '?[a,6]';
    const dashed = cardText('$\\chemfig{' + far + '}$').querySelectorAll('line').length;
    assert(dashed < 3000, dashed + ' traits pour une molécule de 1000 caractères');
    assert(text.grade('C2H6O', '$\\chemfig{-[:30]-[:-30]OH}$').verdict === 'correct', 'formule brute refusée');
    for (const [typed, molecule, verdict] of [['HCl', 'H-Cl', 'correct'], ['hcl', 'H-Cl', 'correct'], ['HCl2', 'H-Cl', 'wrong'], ['NH₃', 'N(-[2]H)(-[6]H)-H', 'correct'],
      ['NH4', 'N(-[2]H)(-[6]H)-H', 'wrong'], ['CH3CH2OH', '-[:30]-[:-30]OH', 'correct'], ['C2H6O2', '-[:30]-[:-30]OH', 'wrong'],
      ['NH³', 'N(-[2]H)(-[6]H)-H', 'wrong'], ['C2H6OH0', '-[:30]-[:-30]OH', 'wrong'], ['C02H6O', '-[:30]-[:-30]OH', 'wrong'], ['C₂H₆O', '-[:30]-[:-30]OH', 'correct'],
      ['CuSO4·5H2O', 'CuSO_4\\cdot5H_2O', 'correct'], ['CuSO4.5H2O', 'CuSO_4\\cdot5H_2O', 'correct'], ['CuH10O9S', 'CuSO_4\\cdot5H_2O', 'correct'],
      ['CuSO4·H2O', 'CuSO_4\\cdot5H_2O', 'wrong'], ['CuSO4·05H2O', 'CuSO_4\\cdot5H_2O', 'wrong'], ['CaHO4S', 'CaSO_4\\cdot0.5H_2O', 'wrong'], ['CaH2O5S', 'CaSO_4\\cdot1/2H_2O', 'wrong'], ['CuSO4·H2O', 'CuSO_4\\cdot{}xH_2O', 'wrong'], ['CnH3O', 'C_nH_{2n+1}-OH', 'wrong'], ['CO2R3', 'R_1-C(=[1]O)-[7]O-R_2', 'wrong'], ['CO2R3', 'R_1-C(=O)-OR_2', 'wrong'], ['COR2', 'R^1-C(=O)-R^2', 'wrong'], ["RCOOR'", "R-COO-R'", 'correct']]) {
      assert(text.grade(typed, '$\\chemfig{' + molecule + '}$').verdict === verdict, typed + ' pour ' + molecule);
    }
    for (const size of [8000, 32000]) {
      const begin = performance.now();
      text.grade('x', 'mot ' + ' ('.repeat(size / 2));
      text.chemicalFormula('->['.repeat(size / 3));
      assert(performance.now() - begin < 500, 'parenthèses ouvertes lues en ' + (performance.now() - begin) + ' ms');
    }
    for (const size of [10, 20, 40]) {
      for (const [typed, molecule] of [['cs'.repeat(size / 2), 'C-S-Cs-'.repeat(20) + 'C'], ['a'.repeat(size - 1) + '!', 'C-S-Cs-'.repeat(20) + 'C'],
        ['spocsnhhnhsbbkhoniposnnhbksikkwnoybucocf'.slice(0, size), 'H-B-C-N-O-F-Si-P-S-K-Sc-Co-Ni-Cu-Y-Nb-In-Sn-Sb-I-Cs-Ho-Yb-Hf-W-Os-Pb-Bi-Po-U-'.repeat(4) + 'H']]) {
        const begin = performance.now();
        text.grade(typed, '$\\chemfig{' + molecule + '}$');
        assert(performance.now() - begin < 500, 'éléments lus en ' + (performance.now() - begin) + ' ms');
      }
    }
    assert(text.textKey('$\\chemfig{-[:30]-[:-30]OH}$') !== text.textKey('$\\chemfig{H_3C-O-CH_3}$'), 'isomères confondus');
    assert(text.textKey('Éthanol: $\\chemfig{-[:30]-[:-30]OH}$') === text.textKey('éthanol $\\chemfig{-[:30]-[:-30]OH}$'), 'casse autour d’une molécule');
    assert(text.textKey('$$\\chemfig{O=C=O}$$') === text.textKey('$\\chemfig{ O=C=O }$'), 'molécule entre $$');
    assert(chemfig.layout('\\chemfig{{\\lewis{2:,X}}}').error && chemfig.layout('\\chemfig{A^{\\charge{90=-}{O}}}').error
      && !chemfig.layout('\\chemfig{{\\alpha}-H_{\\mathrm{2}}}').error, 'commande non prise en charge entre accolades');
    assert(text.textKey('**Éthanol** $\\chemfig{-[:30]-[:-30]OH}$') === text.textKey('éthanol $\\chemfig{-[:30]-[:-30]OH}$'), 'gras autour d’une molécule');
    for (const [typed, drawn, verdict] of [['ROH', '$\\chemfig{R-OH}$', 'correct'], ['R-OH', '$\\chemfig{R-OH}$', 'correct'], ['XOH', '$\\chemfig{R-OH}$', 'wrong'],
      ['CH3-CH2-OH', '$\\chemfig{-[:30]-[:-30]OH}$', 'correct'], ['HCl', '$\\chemfig{H-Cl}$ (gaz)', 'correct'], ['HCl (gaz)', '$\\chemfig{H-Cl}$ (gaz)', 'correct'],
      ['HCl (liquide)', '$\\chemfig{H-Cl}$ (gaz)', 'wrong'], ['HBr', '$\\chemfig{H-Cl}$ (gaz)', 'wrong'], ['NH4-', '$\\chemfig{NH_4^+}$', 'wrong']]) {
      assert(text.grade(typed, drawn).verdict === verdict, 'molécule tapée ' + typed + ' pour ' + drawn);
    }
    assert(text.plain('$\\chemfig{\\alpha-\\beta}$') === 'α β' && text.grade('e-', '$\\chemfig{e^-}$').verdict === 'correct', 'molécule sans élément');
    /* \phantom draws nothing, and reads as nothing. */
    assert(text.plain('$\\chemfig{\\phantom{X}}$') === '' && text.plain('$\\chemfig{\\phantom{X}-\\alpha}$') === 'α'
      && text.plain('$a\\phantom{b}c$') === 'ac', 'fantôme lu');
    const ghost = cardText('$\\chemfig{\\phantom{X}-O-H\\phantom{2}}$').querySelectorAll('text');
    assert([...ghost].map((node) => node.textContent).join(' ') === 'O H', 'fantôme dessiné: ' + [...ghost].map((node) => node.textContent).join(' '));
    return formulas.length + ' molécules';
  });

  /* A formula is taken however the learner has it, and goes in as text
     or as \ce, the text only when it writes the whole formula. */
  check('formules chimiques tapées ou collées', () => {
    const cases = [
      ['H2SO4', '$\\ce{H2SO4}$', 'H₂SO₄'], ['Fe^3+', '$\\ce{Fe^3+}$', 'Fe³⁺'],
      ['CuSO4.5H2O', '$\\ce{CuSO4.5H2O}$', 'CuSO₄·5H₂O'], ['H_2O', '$\\ce{H2O}$', 'H₂O'],
      ['H₂SO₄', '$\\ce{H2SO4}$', 'H₂SO₄'], ['\\ce{N2 + 3H2 <=> 2NH3}', '$\\ce{N2 + 3H2 <=> 2NH3}$', 'N₂ + 3H₂ ⇌ 2NH₃'],
      ['$H_2SO_4$', '$\\ce{H2SO4}$', 'H₂SO₄'], ['\\mathrm{SO_4^{2-}}', '$\\ce{SO4^{2-}}$', 'SO₄²⁻'],
      ['\\ce{CH4 + 2O2 ->[\\Delta] CO2}', '$\\ce{CH4 + 2O2 ->[\\Delta] CO2}$', null],
      ['CH4 + 2O2 ->[\\Delta] CO2', '$\\ce{CH4 + 2O2 ->[\\Delta] CO2}$', null], ['A →[Δ] B', '$\\ce{A ->[Δ] B}$', null],
      ['[Cu(NH3)4]^2+', '$\\ce{[Cu(NH3)4]^2+}$', '[Cu(NH₃)₄]²⁺'], ['K4[Fe(CN)6]', '$\\ce{K4[Fe(CN)6]}$', 'K₄[Fe(CN)₆]'],
      ['[H+]', '$\\ce{[H+]}$', '[H⁺]'], ['Cu^2+/Cu', '$\\ce{Cu^2+/Cu}$', 'Cu²⁺/Cu'], ['Na+, Cl-', '$\\ce{Na+, Cl-}$', 'Na⁺, Cl⁻'],
      ['(OH-)2', '$\\ce{(OH-)2}$', null], ['¹⁴₆C', '$\\ce{^{14}_{6}C}$', '¹⁴₆C'], ['A <--> B', '$\\ce{A <--> B}$', 'A ⇄ B'], ['A <<=> B', '$\\ce{A <<=> B}$', 'A ⇋ B'],
      ['N#N', '$\\ce{N#N}$', 'N≡N'], ['SO_{4}^(2-)', '$\\ce{SO4^{2-}}$', 'SO₄²⁻'], ['[Fe(CN)_{6}]^(3-)', '$\\ce{[Fe(CN)6]^{3-}}$', '[Fe(CN)₆]³⁻'], ['HC≡CH', '$\\ce{HC#CH}$', 'HC≡CH'], ['$^{14}_{6}C$', '$\\ce{^{14}_{6}C}$', '¹⁴₆C'],
      ['Fe^(3+)', '$\\ce{Fe^{3+}}$', 'Fe³⁺'], ['SO4^(2-)', '$\\ce{SO4^{2-}}$', 'SO₄²⁻'],
      ['Na+(aq)', '$\\ce{Na+(aq)}$', 'Na⁺(aq)'], ['Cu^2+(aq)', '$\\ce{Cu^2+(aq)}$', 'Cu²⁺(aq)'],
      ['\\chemfig{H-O-H}', '$\\chemfig{H-O-H}$', null], ['\\ce{A} + \\ce{B}', '$\\ce{A + B}$', 'A + B'],
    ];
    for (const [given, tex, written] of cases) {
      const found = text.chemicalFormula(given);
      assert(found && found.tex === tex && found.text === written, given + ' donne ' + JSON.stringify(found));
    }
    assert(text.chemicalFormula('  ') === null, 'formule vide');
    assert(text.chemicalFormula('H2O$').tex === '$\\ce{H2O}$', 'dollar laissé dans la formule');
    assert(text.chemicalFormula('\\') === null, 'barre oblique seule prise pour une formule');
    const words = [
      ['acide H2SO4', 'acide H₂SO₄'], ['(NH4)2SO4', '(NH₄)₂SO₄'], ['CuSO4.5H2O.', 'CuSO₄·5H₂O.'],
      ['Na+ + Cl- -> NaCl', 'Na⁺ + Cl⁻ → NaCl'], ['Fe^3+', 'Fe³⁺'], ['Mg2+', 'Mg₂⁺'], ['Paris', 'Paris'],
      ['U.S.A.', 'U.S.A.'], ['Fe(III)', 'Fe(III)'], ['$\\ce{H2O}$ H2O', '$\\ce{H2O}$ H₂O'], ['**CO2**', '**CO₂**'],
      ['Na+.', 'Na⁺.'], ['**Cl-**', '**Cl⁻**'], ['Na+/Cl-', 'Na⁺/Cl⁻'],
      ['H_2SO4', 'H₂SO₄'], ['C_6H12O6', 'C₆H₁₂O₆'],
      ['Fe^3+, Cu^2+', 'Fe³⁺, Cu²⁺'], ['SO4^2- est l’ion', 'SO₄²⁻ est l’ion'],
    ];
    for (const [typed, written] of words) {
      assert(text.typeset(typed, true) === written, typed + ' donne ' + text.typeset(typed, true));
    }
    assert(text.typeset('H2SO4') === 'H2SO4', 'formule changée hors d’un jeu de chimie');
    return cases.length + words.length + ' cas';
  });

  check('notation des formules', () => {
    const cases = [
      ['x^10', 'x¹⁰'], ['x^(n-1)', 'xⁿ⁻¹'], ['e^x', 'eˣ'], ['e^xy', 'e^xy'], ['x^q', 'x^q'],
      ['C_6H_12O_6', 'C₆H₁₂O₆'], ['SO_4^(2-)', 'SO₄²⁻'], ['Fe^3+ + 3OH^-', 'Fe³⁺ + 3OH⁻'],
      ['N_2 + 3H_2 <=> 2NH_3', 'N₂ + 3H₂ ⇌ 2NH₃'], ['u_(n+1)', 'uₙ₊₁'], ['is_set', 'is_set'],
      ['x^2-1', 'x²-1'], ['a <= b', 'a ≤ b'], ['x -> 0', 'x → 0'], ['x^( )', 'x^( )'],
    ];
    for (const [typed, written] of cases) {
      assert(text.typeset(typed) === written, typed + ' donne ' + text.typeset(typed));
      if (text.isMath(written)) assert(text.grade(typed, written).verdict === 'correct', typed + ' refusé pour ' + written);
    }
    return cases.length + ' cas';
  });

  check('le manuel dit vrai sur les réponses tapées', () => {
    const refused = TYPED.filter(([typed, expected]) => text.grade(typed, expected).verdict !== 'correct');
    assert(!refused.length, 'refusées: ' + refused.map(([typed]) => typed).join(', '));
    return TYPED.length + ' cas';
  });

  check('une carte garde ses retours à la ligne', () => {
    const card = store.normalizeCard({ term: 'un\r\ndeux\rtrois', def: 'x' });
    assert(card.term === 'un\ndeux\ntrois', 'terme: ' + JSON.stringify(card.term));
    const shown = cardText(card.term);
    assert(shown.querySelectorAll('br').length === 2, 'retours non affichés');
    assert(shown.textContent === 'undeuxtrois', 'texte: ' + shown.textContent);
    assert(text.grade('un deux trois', card.term).verdict === 'correct', 'réponse sur une ligne');
    return 'ok';
  });

  check('les tableaux des cartes', () => {
    const source = '| mot | sens |\n| :-- | :-: |\n| chat | cat |\n| a \\| b |';
    const table = cardText(source).querySelector('table.card-table');
    assert(table, 'pas de tableau');
    assert(table.querySelectorAll('thead th').length === 2, 'en-tête');
    const cells = [...table.querySelectorAll('td')].map((cell) => cell.textContent);
    assert(cells.join(',') === 'chat,cat,a | b,', 'cases: ' + cells.join(','));
    assert(table.querySelectorAll('td')[1].style.textAlign === 'center', 'alignement');
    assert(!cardText('|  |  |\n| --- | --- |\n| a | b |').querySelector('thead'), 'en-tête vide affiché');
    assert(!text.hasTable('|a|'), 'valeur absolue prise pour un tableau');
    assert(!text.hasTable('| a | b |\n| --- |'), 'règle de la mauvaise largeur');
    assert(text.plain(source) === 'mot sens\nchat cat\na | b', 'lu: ' + JSON.stringify(text.plain(source)));
    assert(text.grade('chat cat', '| chat | cat |\n| --- | --- |').verdict === 'correct', 'réponse');
    return 'ok';
  });

  check('le gras et l’italique des cartes', () => {
    const shown = cardText('**gras** et *italique*, ***les deux***');
    const marks = (tag) => [...shown.querySelectorAll(tag)].map((node) => node.textContent).join();
    assert(marks('strong') === 'gras,les deux' && marks('em') === 'italique,les deux', 'rendu: ' + marks('strong') + ' / ' + marks('em'));
    assert(shown.textContent === 'gras et italique, les deux', 'texte: ' + shown.textContent);
    for (const product of ['2*x*y', 'a * b * c', '(a)*(b)*(c)', '\\*non\\*']) {
      assert(!text.hasEmphasis(product) && !cardText(product).querySelector('em, strong'), 'pris pour de l’italique: ' + product);
    }
    assert(text.plain('\\*non\\*') === '*non*', 'étoile échappée: ' + text.plain('\\*non\\*'));
    assert(text.plain('l’*eau* **vive**') === 'l’eau vive', 'lu: ' + text.plain('l’*eau* **vive**'));
    assert(text.grade('chat', '**chat**').verdict === 'correct', 'réponse en gras');
    assert(text.grade('le chat noir', 'le *chat* noir').verdict === 'correct', 'mot en italique dans une réponse');
    assert(text.textKey('**Chat**') === text.textKey('chat'), 'même invite');
    assert(text.grade('2*x', '2*x').verdict === 'correct' && text.isMath('2*x*y'), 'produit');
    const cell = cardText('| **a** |\n| --- |\n| *b* |');
    assert(cell.querySelector('th strong') && cell.querySelector('td em'), 'dans un tableau');
    return 'ok';
  });

  check('lien de partage aller retour', () => {
    const payload = io.shareUrl(set).split('#/shared/')[1];
    const back = io.decodeShare(payload);
    assert(back && back.cards.length === set.cards.length, 'cartes perdues');
    assert(back.cards[0].term === set.cards[0].term, 'terme perdu');
    return payload.length + ' caractères';
  });

  check('un lien de partage abîmé ne crée pas de carte vide', () => {
    const link = (cards) => btoa(JSON.stringify({ t: 'x', c: cards })).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
    const read = io.decodeShare(link([[null, 'b'], ['a', {}], ['a'], 'ab', [1, 2], ['c', 'd', null], ['e', 'f', 'g']]));
    const shown = read.cards.map((card) => [card.term, card.def, card.hint].join('/')).join(' ');
    assert(shown === '1/2/ c/d/ e/f/g', shown);
    assert(io.decodeShare(link([[null, 'b']])) === null, 'lien sans carte accepté');
    return shown;
  });

  check('CSV aller retour', () => {
    const parsed = io.parseDelimited(io.toCSV(set));
    assert(parsed.length === set.cards.length, parsed.length + ' au lieu de ' + set.cards.length);
    assert(parsed[0].def === set.cards[0].def, 'définition perdue');
    for (const header of ['terme;définition', 'term;definition', 'begrip;betekenis']) {
      assert(io.parseDelimited(header + '\nhond;chien').length === 1, 'en-tête pris pour une carte: ' + header);
    }
    assert(io.parseDelimited('chat,"cat; kitty"\nchien,dog').length === 2, 'séparateur entre guillemets');
    assert(io.parseDelimited('  # notes; x\nhola\tbonjour').length === 1, 'commentaire en retrait');
    assert(io.parseDelimited('\t\nhola;bonjour').length === 1, 'ligne de tabulations seules');
    assert(io.parseDelimited('être,to be; to exist\navoir,to have').length === 2, 'point-virgule dans une définition');
    assert(io.parseDelimited('chat,cat\rchien,dog\r\nlapin,rabbit').length === 3, 'fins de ligne de Mac et de Windows');
    assert(io.parseDelimited('chat,"a\r\nb"')[0]?.def === 'a\nb', 'retour à la ligne entre guillemets');
    const hashed = { cards: [{ term: '#include', def: 'directive', hint: '' }] };
    assert(io.parseDelimited(io.toCSV(hashed))[0]?.term === '#include', 'terme commençant par #');
    return 'ok';
  });

  /* A LaTeX document gives the rows of its tables and the items of its
     description lists, its header row left out. */
  check('cartes lues d’un document LaTeX', () => {
    const source = [
      '\\begin{tabular}{lll} % vocabulaire', '\\toprule', 'Nom & Formule & Indice \\\\', '\\midrule',
      'Acide & \\ce{H2SO4} & fort \\\\', '\\\'Eau & $\\mathrm{H_2O}$ & 50\\,\\% \\& \\emph{plus} \\\\ \\hline',
      '\\multicolumn{1}{c}{Éthanol} & \\chemfig{-[:30]-[:-30]OH} & {\\bf alcool} \\\\', '\\bottomrule', '\\end{tabular}',
      '\\begin{description}', '\\itemsep 2pt', '\\item[R\\\'eaction] \\ce{A -> B}', 'sur deux lignes\\\\ puis une',
      '\\item sans terme', '\\item[c\\oe ur] 2*x', '\\end{description}',
    ].join('\n');
    const cards = io.parseCards(source);
    const want = [
      ['Acide', '$\\ce{H2SO4}$', 'fort'], ['Éau', '$\\mathrm{H_2O}$', '50 % & *plus*'],
      ['Éthanol', '$\\chemfig{-[:30]-[:-30]OH}$', '**alcool**'],
      ['Réaction', '$\\ce{A -> B}$ sur deux lignes\npuis une', ''], ['cœur', '2\\*x', ''],
    ];
    assert(cards.length === want.length, cards.length + ' cartes: ' + JSON.stringify(cards));
    want.forEach(([term, def, hint], i) => {
      const card = cards[i];
      assert(card.term === term && card.def === def && card.hint === hint, 'carte ' + (i + 1) + ': ' + JSON.stringify(card));
    });
    assert(io.parseCards(source, { chemText: true })[0].def === 'H₂SO₄', 'chimie non écrite en texte');
    assert(io.parseCards('chat;cat').length === 1, 'CSV lu comme du LaTeX');
    const mentions = { cards: [{ term: 'tableau', def: '\\begin{tabular}{ll} a & b \\\\ \\end{tabular}', hint: '' }, { term: 'gras', def: '\\textbf{mot}', hint: '' }] };
    assert(io.parseCards(io.toCSV(mentions)).map((card) => card.term).join() === 'tableau,gras', 'CSV qui cite du LaTeX lu comme du LaTeX');
    const table = (body, options) => io.parseCards('\\begin{tabular}{ll}' + body + '\\end{tabular}', options);
    const pairs = (cards) => cards.map((card) => card.term + '=' + card.def).join(' | ');
    const rows = [
      ['a & \\begin{tabular}{@{}l@{}} x \\\\ y \\end{tabular} \\\\ c & d \\\\', 'a=x\ny | c=d'],
      ['chat & cat \\\\ \\cline{1-2} chien & dog \\\\ \\specialrule{1pt}{2pt}{2pt} lapin & rabbit', 'chat=cat | chien=dog | lapin=rabbit'],
      ['eau & $ \\ce{H2O} $ \\\\ x & $x$2', 'eau=$\\ce{H2O}$ | x=$x$ 2'],
      ['y & \\ce{H2O}2 \\\\', 'y=$\\ce{H2O}$ 2'],
      ['\\hspace*{1em}cat & \\section*{Titre} \\\\', 'cat=Titre'],
      ['\\emph{Note*} & \\textit{a*b} \\\\', 'Note\\*=a\\*b'],
      ['C:\\textbackslash{}Windows & \\textbackslash\\emph{x} \\\\', 'C:\\Windows=\\\u200bx'],
      ['x.org/\\~{}user & x\\^{}2 \\\\', 'x.org/~user=x^2'],
      ['C:\\textbackslash*.txt & \\section*{Titre} x\\hspace*{1em}y \\\\', 'C:\\\\*.txt=Titre x y'],
      ['a\\hspace{2mm}b & c\\hspace{-1em}d \\\\', 'a b=cd'],
      ['$x\\ $ et y & \\(a\\ \\) \\\\', '$x$ et y=$a$'],
      ['{$x$}2 & \\textbf{$x$}2 \\\\ \\emph{\\ce{H2O}}2 & $x${2}', '$x$ 2=$x$ 2 | $\\ce{H2O}$ 2=$x$ 2'],
      ['$x$\\textbf{2} \\emph{Note*} & \\textbackslash\\$ et $x$2 \\\\', '$x$ 2 Note\\*=\\\\$ et $x$ 2'],
      ['\\textbf{Hello }world & un \\emph{grand }chien \\\\ {a }b & a{ }b', '**Hello** world=un *grand* chien | a b=a b'],
      ['\\textbf{x} y \\textbf{a}\\emph{b} & \\textbf{a}{\\em b} \\textbf{c} \\\\', '**x** y ab=ab **c**'],
      ['\\emph{a} {b} & \\color{red}{cat} \\\\ \\cellcolor{gray}{dog} & \\multicolumn{2}{c}{word}', '*a* b=cat | dog=word'],
      ['a\\textbf{b}c & \\textbf{a}\\textbf{b}', 'abc=**ab**'],
      ['\\textbf{H$_2$O} & {\\bf a {\\bf b} c} \\\\ \\textbf{a}\\emph{b} & \\emph{a \\textbf{b} c}',
        'H$_2$O=**a b c** | ab=a **b** c'],
      ['\\toprule[1pt] Nom & Sens \\\\ \\midrule[0.5pt] eau & water \\\\ \\cmidrule[1pt](lr){1-2} feu & fire \\\\* air & air \\\\ \\bottomrule[1pt]',
        'eau=water | feu=fire | air=air'],
      ['a & b \\\\ \\hhline{|=|=|} c & d \\\\ \\Xhline{2pt} e & f \\\\ \\cdashline{1-2} g & h \\\\', 'a=b | c=d | e=f | g=h'],
      ['site & \\url{http://a.b/x%20y} \\\\ lien & \\url{http://a.b/~u} \\\\ ancre & \\url{http://a.b/\\#x} \\\\', 'site=http://a.b/x%20y | lien=http://a.b/~u | ancre=http://a.b/#x'],
      ['\\rotatebox{90}{chien} & dog \\\\ \\hyperlink{s1}{voir} & see \\\\', 'chien=dog | voir=see'],
      ["`chien' & dog \\\\ l'eau & water \\\\", "‘chien’=dog | l'eau=water"],
      ['\\verb|printf| & affiche \\\\ \\verb|50%| & pour cent \\\\ \\lstinline{f(x)} & appel \\\\', 'printf=affiche | 50%=pour cent | f(x)=appel'],
      ['\\verb|&| & sépare \\\\ \\verb|\\hline| & filet \\\\ \\lstinline{50%} & pour cent \\\\ x & y \\\\', '&=sépare | \\hline=filet | 50%=pour cent | x=y'],
      ['$f = \\verb|x|$ & fonction \\\\ \\(\\verb|50%|\\) & pour cent \\\\', '$f = \\text{x}$=fonction | $\\text{50\\%}$=pour cent'],
      ["\\url{a{b}\\verb|x|} & lien \\\\ \\'{\\verb|e|} & accent \\\\", 'a{b}x=lien | é=accent'],
      ["\\'{\\verb|*|}t & étoile \\\\", '\\*\u0301t=étoile'],
    ];
    for (const [body, want] of rows) assert(pairs(table(body)) === want, body + ' donne ' + pairs(table(body)));
    assert(pairs(table('cost $5 & ok \\\\')) === 'cost \\$5=ok', 'dollar seul: ' + pairs(table('cost $5 & ok \\\\')));
    assert(pairs(table('a & \\(x $ y\\) \\\\')) === 'a=$x \\$ y$', 'dollar dans une formule');
    const long = pairs(io.parseCards('\\begin{longtable}{ll}\\textbf{Mot} & \\textbf{Sens} \\\\ \\endfirsthead '
      + '\\textbf{Mot} & \\textbf{Sens} \\\\ \\endhead suite & page \\\\ \\endfoot chat & cat \\\\ \\end{longtable}'));
    assert(long === 'chat=cat', 'longtable: ' + long);
    const flat = pairs(table('a & $\\frac{1}{2}\\ce{H2O}$ \\\\ b & $\\ce{H2O}$', { chemText: true }));
    assert(flat === 'a=$\\frac{1}{2}\\ce{H2O}$ | b=H₂O', 'formule entière écrite en texte: ' + flat);
    const nested = io.parseCards('\\begin{description}\\item[A] a: \\begin{itemize}\\item x \\item y\\end{itemize} \\item[B] b\\end{description}');
    assert(pairs(nested) === 'A=a:\nx\ny | B=b', 'liste dans une liste: ' + pairs(nested));
    const joined = pairs(table('hydro%\n    gen & \\textbf{a}%\n  \\textbf{b} \\\\'));
    assert(joined === 'hydrogen=**ab**', 'commentaire en fin de ligne: ' + joined);
    const first = pairs(table('*a & star \\\\[2pt] b & c \\\\* d & e \\\\')) + ' | ' + pairs(table('[H+] & ion \\\\'));
    assert(first === '\\*a=star | b=c | d=e | [H+]=ion', 'première rangée: ' + first);
    const raised = pairs(table('CO\\textsubscript{2} & XIX\\textsuperscript{e} \\\\ 1\\textsuperscript{er} & x\\textsuperscript{(a)} \\\\'));
    assert(raised === 'CO₂=XIXᵉ | 1er=x(a)', 'exposants et indices: ' + raised);
    const unclosed = pairs(table('a & \\begin{x}\\begin{x} p \\\\ q \\end{x} \\\\ c & d \\\\'));
    assert(unclosed === 'a=p\nq | c=d', 'environnement fermé dans un autre resté ouvert: ' + unclosed);
    return cards.length + ' cartes';
  });

  const utf8 = await io.readText(new Blob(['\ufeffterme;définition\nécole;school\n']));
  const legacy = await io.readText(new Blob([Uint8Array.from('café;coffee', (char) => char.charCodeAt(0))]));
  /* UTF-16 little endian with its byte order mark; every character here fits
     in the low byte. */
  const wideBytes = [0xff, 0xfe];
  for (const char of 'café;coffee') wideBytes.push(char.charCodeAt(0), 0);
  const wide = await io.readText(new Blob([new Uint8Array(wideBytes)]));
  check('lecture des fichiers CSV', () => {
    assert(utf8 === 'terme;définition\nécole;school\n', 'UTF-8: ' + JSON.stringify(utf8));
    assert(legacy === 'café;coffee', 'Windows-1252: ' + JSON.stringify(legacy));
    assert(wide === 'café;coffee', 'UTF-16: ' + JSON.stringify(wide));
    return 'UTF-8, UTF-16 et Windows-1252';
  });

  /* A one pixel PNG and an SVG kept and read back. They stay in the store,
     where the learner's own pictures are, until the start-up clean-up a day
     later. */
  let picture;
  let pictureUrl = null;
  let vectorUrl = null;
  let pictureBackup = {};
  const bytes = Uint8Array.from(atob('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg=='), (char) => char.charCodeAt(0));
  try {
    picture = await images.addImage(new File([bytes], 'test.png', { type: 'image/png' }));
    pictureUrl = await images.imageUrl(picture);
    pictureBackup = await images.exportImages([picture]);
    vectorUrl = await images.imageUrl(await images.addImage(new File(['<svg xmlns="http://www.w3.org/2000/svg"/>'], 'test.svg', { type: 'image/svg+xml' })));
  } catch (error) {
    picture = error;
  }
  /* A set saved right after a picture was picked, while it is still being
     stored. */
  let withPicture = null;
  if (typeof picture === 'string') {
    main.replaceChildren(editorView(null));
    const type = (field, value) => {
      field.value = value;
      field.dispatchEvent(new Event('input', { bubbles: true }));
    };
    type(main.querySelector('input[type="text"]'), 'Photo pressée');
    type(main.querySelector('[data-role="term"]'), 'chien');
    type(main.querySelector('[data-role="def"]'), 'hond');
    const files = new DataTransfer();
    files.items.add(new File([bytes], 'chien.png', { type: 'image/png' }));
    const pick = main.querySelector('.editor-image input[type="file"]');
    pick.files = files.files;
    pick.dispatchEvent(new Event('change'));
    main.querySelector('.sticky-actions .btn-primary').click();
    for (let i = 0; i < 100 && !withPicture; i++) {
      await new Promise((done) => setTimeout(done, 20));
      withPicture = store.getSets().find((entry) => entry.title === 'Photo pressée') || null;
    }
    if (withPicture) store.deleteSet(withPicture.id);
    teardown();
  }
  check('une image se garde, se relit et part dans la sauvegarde', () => {
    if (picture instanceof Error && picture.message === 'unavailable') return 'IndexedDB indisponible: pas d’images ici';
    assert(typeof picture === 'string', 'image refusée: ' + (picture && picture.message));
    assert(pictureUrl && pictureUrl.startsWith('blob:'), 'adresse: ' + pictureUrl);
    assert(vectorUrl && vectorUrl.startsWith('data:image/svg+xml;'), 'un SVG ouvert seul agirait au nom du site: ' + vectorUrl);
    assert(/^data:image\/png;base64,/.test(pictureBackup[picture] || ''), 'absente de la sauvegarde');
    assert(withPicture && withPicture.cards[0].termImage, 'jeu enregistré sans son image');
    return 'ok';
  });

  const reference = i18n.CATALOGS[i18n.DEFAULT_LOCALE];
  const keys = Object.keys(reference);
  for (const { code: locale } of i18n.LOCALES) {
    for (const [name, view] of Object.entries(VIEWS)) {
      /* A key found in no catalogue reaches the screen raw, and a variable
         the call forgot stays as {name}: both fail here. */
      check(`vue ${name} [${locale}]`, () => {
        i18n.setLocale(locale);
        i18n.missingKeys.clear();
        const arg = name === 'shared' ? io.encodeShare(set) : name === 'editor' ? null : set.id;
        const node = view(arg);
        assert(node instanceof Element, 'pas un élément');
        assert(node.textContent.trim(), 'rendu vide');
        assert(!i18n.missingKeys.size, 'clés absentes des catalogues: ' + [...i18n.missingKeys].join(', '));
        const attrs = [...node.querySelectorAll('[placeholder],[aria-label],[title]')]
          .map((n) => [n.getAttribute('placeholder'), n.getAttribute('aria-label'), n.getAttribute('title')].join(' '))
          .join(' ');
        /* LaTeX, shown as typed or drawn by KaTeX, has braces of its own. */
        const shown = node.cloneNode(true);
        for (const literal of shown.querySelectorAll('code, .math')) literal.remove();
        const left = (shown.textContent + attrs).match(/\{\w+\}/g);
        assert(!left, 'variables non remplacées: ' + (left || []).join(', '));
        main.replaceChildren(node);
        return 'ok';
      });
    }
  }
  i18n.setLocale('fr');

  check('un brouillon garde ce qu’un autre onglet a changé', () => {
    const list = (...items) => items.map(([id, term]) => ({ id, term }));
    const merged = (mine, theirs) => mergeLists(list(['a', '1'], ['b', '2'], ['c', '3']), mine, theirs, ['term'])
      .map((item) => item.id + item.term).join(' ');
    const base = list(['a', '1'], ['b', '2'], ['c', '3']);
    assert(merged(list(['a', 'x'], ['n', '9'], ['b', '2'], ['c', '3']), list(['a', '1'], ['b', 'y'], ['m', '8'], ['c', '3'])) === 'ax n9 by m8 c3', 'cartes changées des deux côtés');
    assert(merged(list(['b', '2'], ['c', '3']), base) === 'b2 c3' && merged(base, list(['b', '2'], ['c', '3'])) === 'b2 c3', 'carte supprimée');
    assert(merged(list(['a', 'x'], ['b', '2'], ['c', '3']), list(['b', '2'], ['c', '3'])) === 'ax b2 c3', 'carte supprimée là, changée ici');
    assert(merged(list(['c', '3'], ['a', '1'], ['b', '2']), base) === 'c3 a1 b2' && merged(base, list(['c', '3'], ['a', '1'], ['b', '2'])) === 'c3 a1 b2', 'ordre changé');

    const shared = store.createSet({ title: 'Deux onglets', cards: [{ term: 'un', def: 'een' }, { term: 'deux', def: 'twee' }] });
    try {
      main.replaceChildren(editorView(shared.id));
      const field = main.querySelector('[data-role="term"]');
      field.value = 'une';
      field.dispatchEvent(new Event('input', { bubbles: true }));
      /* What another tab writes meanwhile, read as the page does. */
      const other = JSON.parse(localStorage.getItem(store.STORAGE_KEY));
      const theirs = other.sets.find((entry) => entry.id === shared.id);
      theirs.title = 'Renommé';
      theirs.cards[0].box = 3;
      theirs.cards[1].def = 'tweede';
      theirs.cards.push({ id: 'ailleurs', term: 'trois', def: 'drie' });
      localStorage.setItem(store.STORAGE_KEY, JSON.stringify(other));
      store.load();
      main.querySelector('.sticky-actions .btn-primary').click();
      const saved = store.getSet(shared.id);
      const shown = saved.title + ': ' + saved.cards.map((card) => [card.term, card.def, card.box].join(' ')).join(', ');
      assert(shown === 'Renommé: une een 3, deux tweede 0, trois drie 0', shown);

      /* The set changes in this very tab while a draft of it is open. */
      main.replaceChildren(editorView(shared.id));
      store.updateSet(shared.id, { cards: [...saved.cards.map((card) => ({ ...card, hint: 'aide' })), { term: 'quatre', def: 'vier' }] });
      const name = main.querySelector('input[type="text"]');
      name.value = 'Encore';
      name.dispatchEvent(new Event('input', { bubbles: true }));
      main.querySelector('.sticky-actions .btn-primary').click();
      const again = store.getSet(shared.id);
      assert(again.title === 'Encore' && again.cards.length === 4 && again.cards[0].hint === 'aide', 'changement du même onglet perdu');

      const zones = [{ x: 0.1, y: 0.1, w: 0.2, h: 0.2, text: 'noyau' }];
      const twins = store.updateSet(shared.id, { diagrams: [{ id: 'd', image: 'i1', zones }, { id: 'd', image: 'i2', zones }] }).diagrams;
      assert(twins.length === 2 && twins[0].id !== twins[1].id, 'images de même identifiant');

      /* A zone added in another tab while this one corrects another zone. */
      main.replaceChildren(editorView(shared.id));
      store.updateSet(shared.id, { diagrams: [{ ...twins[0], zones: [...twins[0].zones, { ...zones[0], text: 'paroi' }] }] });
      const label = main.querySelector('.zone-list input');
      label.value = 'le noyau';
      label.dispatchEvent(new Event('input', { bubbles: true }));
      main.querySelector('.sticky-actions .btn-primary').click();
      const labels = store.getSet(shared.id).diagrams.map((diagram) => diagram.zones.map((zone) => zone.text).join('+')).join();
      assert(labels === 'le noyau+paroi', 'zones: ' + labels);
      return shown;
    } finally {
      store.deleteSet(shared.id);
      teardown();
    }
  });

  check('l’éditeur écrit les formules en quittant un champ', () => {
    main.replaceChildren(editorView(null));
    const leave = (field, value) => {
      field.value = value;
      field.dispatchEvent(new Event('change', { bubbles: true }));
      return field.value;
    };
    const def = main.querySelector('textarea[data-role="def"]');
    assert(leave(def, 'SO_4^(2-)') === 'SO₄²⁻', 'définition: ' + def.value);
    def.value = 'x^2 et y^2';
    def.setSelectionRange(4, 4);
    def.dispatchEvent(new Event('change', { bubbles: true }));
    assert(def.value === 'x² et y²' && def.selectionStart === 3, 'curseur après réécriture: ' + def.selectionStart);
    def.value = 'x^2 $x^2$ et y^2';
    def.setSelectionRange(8, 8);
    def.dispatchEvent(new Event('change', { bubbles: true }));
    assert(def.value === 'x² $x^2$ et y²' && def.selectionStart === 7, 'curseur dans le LaTeX: ' + def.selectionStart);
    for (const [typed, at, written, place] of [['e^xy et z^2', 3, 'e^xy et z²', 3], ['$x^2$5 et y^2', 5, '$x²$5 et y²', 4]]) {
      def.value = typed;
      def.setSelectionRange(at, at);
      def.dispatchEvent(new Event('change', { bubbles: true }));
      assert(def.value === written && def.selectionStart === place, typed + ': curseur ' + def.selectionStart);
    }
    const bulk = main.querySelector('textarea.textarea');
    assert(leave(bulk, 'eau; H_2O') === 'eau; H₂O', 'ajout groupé: ' + bulk.value);
    const title = main.querySelector('input:not([data-role])');
    assert(leave(title, 'x^2') === 'x^2', 'le titre ne doit pas changer');
    const description = main.querySelector('textarea:not([data-role]):not(.textarea)');
    assert(description && leave(description, 'x^2\ny') === 'x^2\ny', 'la description ne doit pas changer');
    assert(store.normalizeSet({ description: ' a\r\nb ' }).description === 'a\nb', 'retour de la description');
    return 'ok';
  });

  /* A window without the focus, such as a background tab, gets no focus
     events, so the check sends the one a click in the field would. */
  check('l’éditeur insère un tableau dans une carte', () => {
    main.replaceChildren(editorView(null));
    const insert = main.querySelector('.table-tools button');
    const def = main.querySelector('textarea[data-role="def"]');
    const enter = (field) => {
      field.focus();
      field.dispatchEvent(new Event('focusin', { bubbles: true }));
    };
    def.value = 'avant';
    enter(def);
    def.setSelectionRange(5, 5);
    insert.click();
    assert(def.value === 'avant\n|  |  |\n| --- | --- |\n|  |  |\n|  |  |', 'texte: ' + JSON.stringify(def.value));
    assert(def.selectionStart === 8, 'curseur: ' + def.selectionStart);
    const grid = def.closest('.editor-fields').querySelector('.table-editors .table-grid');
    assert(grid && grid.querySelectorAll('.table-cell').length === 6, 'pas de grille de 2 sur 3');
    assert(document.activeElement === grid.querySelector('.table-cell'), 'le curseur n’est pas dans la première case');
    const title = main.querySelector('input:not([data-role])');
    enter(title);
    insert.click();
    assert(title.value === '', 'tableau dans le titre');
    return 'ok';
  });

  /* A formula goes in where the cursor was in a card, even once its own
     field was used, as text or as LaTeX. */
  check('l’éditeur insère une formule chimique', () => {
    main.replaceChildren(editorView(null));
    const panel = [...main.querySelectorAll('.symbol-palette')].find((node) => node.querySelector('.chem-input'));
    const input = panel.querySelector('.chem-input');
    const insert = panel.querySelector('.chem-tools button');
    const def = main.querySelector('textarea[data-role="def"]');
    const enter = (field) => {
      field.focus();
      field.dispatchEvent(new Event('focusin', { bubbles: true }));
    };
    def.value = 'acide ';
    enter(def);
    def.setSelectionRange(6, 6);
    enter(input);
    input.value = 'H2SO4';
    input.dispatchEvent(new Event('input', { bubbles: true }));
    assert(panel.querySelector('.math-preview').textContent === 'H₂SO₄', 'aperçu: ' + panel.querySelector('.math-preview').textContent);
    insert.click();
    assert(def.value === 'acide H₂SO₄', 'texte: ' + def.value);
    assert(input.value === '', 'formule laissée dans son champ');
    const tex = panel.querySelector('input[value="tex"]');
    panel.querySelector('input[value="text"]').checked = false;
    tex.checked = true;
    tex.dispatchEvent(new Event('change', { bubbles: true }));
    input.value = 'Fe^3+';
    insert.click();
    assert(def.value === 'acide H₂SO₄ $\\ce{Fe^3+}$', 'LaTeX: ' + def.value);
    def.setSelectionRange(6, 6);
    input.value = '2H2O';
    insert.click();
    assert(def.value === 'acide $\\ce{2H2O}$ H₂SO₄ $\\ce{Fe^3+}$', 'formule collée à sa voisine: ' + def.value);
    tex.checked = false;
    panel.querySelector('input[value="text"]').checked = true;
    const toastNode = document.getElementById('toast');
    if (toastNode) {
      input.value = '{H2O';
      insert.click();
      assert(toastNode.textContent === i18n.CATALOGS.fr['editor.chemUnread'], 'accolade sans paire: ' + toastNode.textContent);
      input.value = '';
      insert.click();
      assert(toastNode.textContent === i18n.CATALOGS.fr['editor.chemEmpty'], 'champ vide: ' + toastNode.textContent);
      input.value = '\\ce{}';
      insert.click();
      assert(toastNode.textContent === i18n.CATALOGS.fr['editor.chemEmpty'], 'formule vide: ' + toastNode.textContent);
    }
    input.value = '\\chemfig{H-O-H}';
    input.dispatchEvent(new Event('input', { bubbles: true }));
    assert(panel.querySelector('.field-hint[aria-live]').textContent, 'pas de mot pour une molécule');
    assert(panel.querySelector('.math-preview svg.chemfig'), 'molécule non dessinée');
    return 'ok';
  });

  /* A chemistry set writes the indices of its formulas as a field is
     left, and keeps saying so once saved. */
  check('un jeu de chimie écrit ses formules', () => {
    main.replaceChildren(editorView(null));
    const box = [...main.querySelectorAll('.checkbox input')].find((node) => node.closest('.panel'));
    const def = main.querySelector('textarea[data-role="def"]');
    const leave = (value) => {
      def.value = value;
      def.dispatchEvent(new Event('change', { bubbles: true }));
      return def.value;
    };
    assert(leave('H2SO4') === 'H2SO4', 'formule changée sans la case');
    box.checked = true;
    box.dispatchEvent(new Event('change', { bubbles: true }));
    assert(leave('H2SO4') === 'H₂SO₄', 'formule: ' + def.value);
    const bulk = main.querySelector('textarea.textarea');
    bulk.value = '\\begin{tabular}{ll} eau & H2O \\\\ \\end{tabular}';
    bulk.dispatchEvent(new Event('change', { bubbles: true }));
    assert(bulk.value.includes('H2O \\\\'), 'le LaTeX collé a changé: ' + bulk.value);
    const made = store.createSet({ title: 'chimie', chemistry: true, cards: [{ term: 'eau', def: 'H₂O' }] });
    assert(store.getSet(made.id).chemistry === true, 'case perdue');
    assert(io.decodeShare(io.encodeShare(made)).chemistry === true, 'case perdue dans un lien');
    assert(store.normalizeSet({ chemistry: 'yes' }).chemistry === false, 'case lue d’une valeur quelconque');
    store.deleteSet(made.id);
    return 'ok';
  });

  /* The buttons mark what is selected, and take the marks off again. */
  check('l’éditeur met en gras et en italique', () => {
    main.replaceChildren(editorView(null));
    const def = main.querySelector('textarea[data-role="def"]');
    const [bold, italic] = main.querySelectorAll('.format-tools button');
    const select = (from, to) => {
      def.focus();
      def.dispatchEvent(new Event('focusin', { bubbles: true }));
      def.setSelectionRange(from, to);
    };
    def.value = 'un mot ici';
    select(3, 6);
    bold.click();
    assert(def.value === 'un **mot** ici', 'gras: ' + def.value);
    assert(def.selectionStart === 5 && def.selectionEnd === 8, 'sélection: ' + def.selectionStart + '-' + def.selectionEnd);
    assert(def.closest('.editor-fields').querySelector('.math-preview strong'), 'pas d’aperçu');
    italic.click();
    assert(def.value === 'un ***mot*** ici', 'gras et italique: ' + def.value);
    bold.click();
    assert(def.value === 'un *mot* ici', 'gras retiré: ' + def.value);
    const key = new Event('keydown', { bubbles: true, cancelable: true });
    Object.assign(key, { key: 'i', ctrlKey: true });
    def.dispatchEvent(key);
    assert(def.value === 'un mot ici' && key.defaultPrevented, 'Ctrl+I: ' + def.value);
    const title = main.querySelector('input:not([data-role])');
    title.value = 'titre';
    title.focus();
    title.dispatchEvent(new Event('focusin', { bubbles: true }));
    bold.click();
    assert(title.value === 'titre', 'gras dans le titre');
    /* A long run of stars before the selection is counted quickly. */
    def.value = '*'.repeat(60000) + 'a';
    select(60000, 61001);
    const starred = performance.now();
    bold.click();
    assert(performance.now() - starred < 2000, 'des étoiles comptées en ' + Math.round(performance.now() - starred) + ' ms');
    return 'ok';
  });

  /* The grid under a field is the table of the field: what is typed or
     changed in it is written back as Markdown, around the text left alone. */
  check('la grille d’un tableau écrit le champ', () => {
    main.replaceChildren(editorView(null));
    const def = main.querySelector('textarea[data-role="def"]');
    const side = def.closest('.editor-fields');
    const send = (field, value, kind = 'input') => {
      field.value = value;
      field.dispatchEvent(new Event(kind, { bubbles: true }));
    };
    const cells = () => [...side.querySelectorAll('.table-cell')];
    const actions = () => [...side.querySelectorAll('.table-edit-actions button')];
    const table = () => def.value.split('\n').slice(1, -1).join('\n');
    send(def, 'avant\n|a|b|\n|-|-|\n|c|d|\naprès');
    assert(cells().map((cell) => cell.value).join() === 'a,b,c,d', 'cases: ' + cells().map((cell) => cell.value).join());
    send(cells()[3], 'x | y');
    assert(table() === '| a | b |\n| --- | --- |\n| c | x \\| y |', 'case tapée: ' + table());
    assert(cells()[3].value === 'x | y', 'la grille a été redessinée pendant la frappe');
    send(cells()[2], 'x^2', 'change');
    assert(table().endsWith('| x² | x \\| y |'), 'notation d’une case: ' + table());
    actions()[0].click();
    actions()[1].click();
    assert(table() === '| a | b |  |\n| --- | --- | --- |\n| x² | x \\| y |  |\n|  |  |  |', 'ajouts: ' + table());
    const align = side.querySelectorAll('.table-col-tools select')[1];
    align.value = 'center';
    align.dispatchEvent(new Event('change', { bubbles: true }));
    assert(table().split('\n')[1] === '| --- | :-: | --- |', 'alignement: ' + table().split('\n')[1]);
    side.querySelectorAll('.table-col-tools button')[0].click();
    side.querySelector('tbody button').click();
    assert(table() === '| b |  |\n| :-: | --- |\n|  |  |', 'retraits: ' + table());
    actions()[2].click();
    assert(def.value === 'avant\naprès', 'texte restant: ' + JSON.stringify(def.value));
    assert(!side.querySelector('.table-grid'), 'grille restée');
    return 'ok';
  });

  /* A labelled picture needs no stored picture to be played: a missing one
     only shows as an empty frame. */
  const plant = {
    image: 'plante', caption: 'Une fleur', zones: [
      { x: 0.1, y: 0.1, w: 0.2, h: 0.1, text: 'pétale' },
      { x: 0.5, y: 0.6, w: 0.3, h: 0.1, text: 'tige' },
      { x: 0.5, y: 0.8, w: 0.3, h: 0.1, text: 'racine' },
      { x: 0.8, y: 0.2, w: 0.5, h: 0.1, text: 'feuille' },
      { x: 0.2, y: 0.4, w: 0.1, h: 0.1, text: '  ' },
    ],
  };

  check('une image légendée garde ses zones', () => {
    const labelled = store.createSet({ title: 'Plante', diagrams: [plant, { image: '', zones: plant.zones }] });
    try {
      assert(labelled.diagrams.length === 1, 'image sans fichier gardée');
      const zones = labelled.diagrams[0].zones;
      assert(zones.length === 4, 'zone sans texte gardée: ' + zones.length);
      assert(Math.abs(zones[3].w - 0.2) < 1e-9, 'zone qui déborde: ' + zones[3].w);
      assert(store.imageIds().has('plante'), 'image oubliée par le ménage');
      assert(setView(labelled.id).querySelector('a[href="#/set/' + labelled.id + '/labels"]'), 'pas de mode Légendes');
      assert(!setView(set.id).querySelector('a[href$="/labels"]'), 'mode Légendes sans image');
      return 'ok';
    } finally {
      store.deleteSet(labelled.id);
    }
  });

  /* Cards of pictures alone can be turned and paired, never typed. */
  check('un jeu sans texte ne propose pas les modes écrits', () => {
    const cards = ['a', 'b', 'c', 'd'].map((name) => ({ termImage: name, defImage: name + '2' }));
    const mute = store.createSet({ title: 'Images', cards });
    try {
      const page = setView(mute.id);
      const offered = (mode) => Boolean(page.querySelector('a[href="#/set/' + mute.id + '/' + mode + '"]'));
      assert(offered('cards') && offered('review') && offered('match'), 'modes sans saisie absents');
      for (const mode of ['learn', 'quiz', 'test', 'write']) assert(!offered(mode), 'mode proposé: ' + mode);
      const reason = [...page.querySelectorAll('.mode-card[aria-disabled] small')].map((node) => node.textContent);
      assert(reason.includes(i18n.tn('set.needTextCards', 2)), 'raison: ' + reason.join(' | '));
      for (const view of [learnView, quizView, testView, writeView]) {
        const node = view(mute.id);
        assert(!node.querySelector('.study') && !node.classList.contains('study'), 'série vide ouverte');
        assert(node.textContent.includes(i18n.t('set.noText')), 'message absent');
      }
      return 'ok';
    } finally {
      store.deleteSet(mute.id);
    }
  });

  check('l’éditeur demande le texte de chaque zone', () => {
    const labelled = store.createSet({ title: 'Plante', diagrams: [plant] });
    try {
      main.replaceChildren(editorView(labelled.id));
      const field = main.querySelector('.zone-list input');
      assert(field && field.value === 'pétale', 'zone absente');
      const type = (value) => {
        field.value = value;
        field.dispatchEvent(new Event('input', { bubbles: true }));
        main.querySelector('.sticky-actions .btn-primary').click();
      };
      type(' ');
      assert(store.getSet(labelled.id).diagrams[0].zones[0].text === 'pétale', 'enregistré sans texte');
      assert(document.activeElement === field, 'la zone vide n’a pas le focus');
      type('sépale');
      assert(store.getSet(labelled.id).diagrams[0].zones[0].text === 'sépale', 'texte non enregistré');
      return 'ok';
    } finally {
      store.deleteSet(labelled.id);
    }
  });

  check('le mode Légendes corrige chaque zone', () => {
    const labelled = store.createSet({ title: 'Plante', diagrams: [plant] });
    try {
      main.replaceChildren(labelsView(labelled.id));
      const fields = [...main.querySelectorAll('.diagram-answer')];
      assert(fields.length === 4, fields.length + ' champs');
      ['petale', 'tige', 'racin', ''].forEach((value, i) => { fields[i].value = value; });
      main.querySelector('.study-nav .btn-primary').click();
      const states = fields.map((field) => field.dataset.state).join(',');
      assert(states === 'correct,correct,almost,wrong', 'verdicts: ' + states);
      const score = main.querySelector('.labels-score').textContent;
      assert(score === i18n.t('labels.found', { n: 3, total: 4 }), 'score: ' + score);
      assert(main.querySelectorAll('.labels-result .hint').length === 3, 'réponses attendues');
      main.querySelector('.study-nav .btn-primary').click();
      const total = main.querySelector('.summary-score');
      assert(total && total.textContent === '3/4', 'résultat: ' + (total && total.textContent));
      const [session] = store.getSessions(labelled.id);
      assert(session && session.mode === 'labels' && session.correct === 3, 'séance non enregistrée');
      return 'ok';
    } finally {
      store.deleteSet(labelled.id);
    }
  });

  /* The same words over two pictures are two questions, but a picture on
     one card only leaves both answers right. */
  check('des images différentes font des questions différentes', () => {
    const ask = 'Quel est cet animal ?';
    const animals = store.createSet({ title: 'Animaux', cards: [
      { id: 'chien', term: ask, termImage: 'image-1', def: 'chien' },
      { id: 'chat', term: ask, termImage: 'image-2', def: 'chat' },
      { id: 'canard', term: ask, termImage: 'image-3', def: 'canard' },
      { id: 'hola', term: 'bonjour', termImage: 'image-4', def: 'hola' },
      { id: 'dias', term: 'bonjour', def: 'buenos días' },
    ] });
    try {
      const index = indexCards(animals.cards);
      const asked = (at, kind) => buildQuestion(animals, index, animals.cards[at], kind, true);
      assert(asked(0, 'written').accepted.join() === 'chien', 'réponses acceptées: ' + asked(0, 'written').accepted.join());
      assert(asked(0, 'choice').options.length === 4, 'choix: ' + asked(0, 'choice').options.join());
      assert(asked(3, 'written').accepted.join() === 'hola,buenos días' && asked(4, 'written').accepted.join() === 'buenos días,hola', 'image d’un seul côté');
      const back = buildQuestion(animals, index, animals.cards[0], 'written', false);
      assert(back.accepted.join() === ask, 'sens inverse: ' + back.accepted.join());
      /* Typed for each of the three animals in turn, "chat" is right once. */
      store.updateSet(animals.id, { cards: animals.cards.slice(0, 3) });
      main.replaceChildren(writeView(animals.id));
      let right = 0;
      for (let i = 0; i < 3; i++) {
        main.querySelector('.answer-form input').value = 'chat';
        main.querySelector('.answer-form').dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
        if (main.querySelector('.banner-good')) right++;
        main.querySelector('.study-nav .btn-primary').click();
      }
      assert(right === 1, 'chat juste ' + right + ' fois');
      return 'ok';
    } finally {
      store.deleteSet(animals.id);
      teardown();
    }
  });

  check('le quiz va jusqu’au résultat', () => {
    main.replaceChildren(quizView(set.id));
    main.querySelector('.panel .btn-primary').click();
    let steps = 0;
    while (!main.querySelector('.summary') && steps++ < 200) {
      const option = main.querySelector('.option:not([disabled])');
      if (option) option.click();
      else {
        const input = main.querySelector('.answer-form input:not([readonly])');
        if (!input) break;
        input.value = 'x';
        main.querySelector('.answer-form button').click();
      }
      const next = main.querySelector('.study-nav .btn-primary');
      if (next) next.click();
    }
    assert(main.querySelector('.summary'), 'pas de résultat');
    return steps + ' questions';
  });

  /* True or false only, every answer right: a pairing that was wrong adds
     the correct one under the verdict, a right one adds nothing. */
  check('le vrai ou faux du quiz donne l’association juste', () => {
    const answers = new Map(set.cards.map((card) => [card.term, card.def]));
    main.replaceChildren(quizView(set.id));
    const boxes = main.querySelectorAll('.panel input[type="checkbox"]');
    boxes[0].checked = false;
    boxes[2].checked = false;
    main.querySelector('.panel .btn-primary').click();
    let wrong = 0;
    let steps = 0;
    while (!main.querySelector('.summary') && steps++ < 200) {
      const prompt = main.querySelector('.question-prompt');
      const want = answers.get(prompt.firstElementChild.textContent);
      const shown = prompt.querySelector('.hint span').textContent;
      main.querySelectorAll('.option')[shown === want ? 0 : 1].click();
      const notes = [...main.querySelectorAll('.field-hint')].map((note) => note.textContent).join();
      const expected = shown === want ? '' : i18n.t('quiz.rightPair', { answer: want });
      assert(notes === expected, 'association juste: ' + notes);
      if (shown !== want) wrong += 1;
      main.querySelector('.study-nav .btn-primary').click();
    }
    assert(main.querySelector('.summary'), 'pas de résultat');
    return steps + ' questions, ' + wrong + ' associations fausses';
  });

  /* The digit row of an AZERTY keyboard, pressed without Shift. */
  check('les chiffres choisissent une réponse sur un clavier AZERTY', () => {
    const press = (key, code, shiftKey = false) => {
      const event = new Event('keydown', { bubbles: true, cancelable: true });
      document.body.dispatchEvent(Object.assign(event, { key, code, shiftKey }));
    };
    const start = () => {
      main.replaceChildren(quizView(set.id));
      for (const box of main.querySelectorAll('.panel input[type="checkbox"]')) box.checked = box.dataset.id === 'choice';
      main.querySelector('.panel .btn-primary').click();
    };
    const picked = () => [...main.querySelectorAll('.option')].some((option) => option.disabled);
    try {
      for (const [key, code] of [['&', 'Digit1'], ['é', 'Digit2'], ['3', 'Digit3'], ['4', 'Numpad4']]) {
        start();
        press(key, code);
        assert(picked(), 'touche ' + key + ' sans effet');
        teardown();
      }
      start();
      for (const [key, code, shift] of [['a', 'KeyQ'], ['-', 'Digit6'], ['!', 'Digit1', true], ['&', '']]) press(key, code, shift);
      assert(!picked(), 'une autre touche a répondu');
      return 'ok';
    } finally {
      teardown();
    }
  });

  check('le quiz minuté affiche son décompte', () => {
    main.replaceChildren(quizView(set.id));
    main.querySelectorAll('select')[2].value = '1';
    main.querySelector('.panel .btn-primary').click();
    const clock = main.querySelector('.quiz-timer');
    assert(clock, 'pas de décompte');
    assert(clock.textContent === i18n.t('quiz.timeLeft', { time: '1:00' }), 'décompte: ' + clock.textContent);
    let steps = 0;
    while (!main.querySelector('.summary') && steps++ < 200) {
      const option = main.querySelector('.option:not([disabled])');
      if (option) option.click();
      else {
        main.querySelector('.answer-form input:not([readonly])').value = 'x';
        main.querySelector('.answer-form button').click();
      }
      main.querySelector('.study-nav .btn-primary').click();
    }
    assert(main.querySelector('.summary h2').textContent === i18n.t('quiz.resultTitle'), 'fini avant la limite');
    assert(!main.querySelector('.quiz-timer'), 'le décompte reste affiché');
    return steps + ' questions';
  });

  /* Written questions only: Enter in an empty field leaves the question
     as it is, and giving up is a miss with the answer shown. */
  check('un champ vide n’est pas une réponse', () => {
    const lapses = () => store.getSet(set.id).cards.reduce((sum, card) => sum + card.lapses, 0);
    const before = lapses();
    main.replaceChildren(quizView(set.id));
    const boxes = main.querySelectorAll('.panel input[type="checkbox"]');
    boxes[0].checked = false;
    boxes[1].checked = false;
    main.querySelector('.panel .btn-primary').click();
    main.querySelector('.answer-form button').click();
    assert(!main.querySelector('.banner') && main.querySelector('.answer-form input:not([readonly])'), 'champ vide corrigé');
    const giveUp = [...main.querySelectorAll('.study-toolbar button')]
      .find((button) => button.textContent === i18n.t('test.dontKnow'));
    assert(giveUp, 'pas de bouton pour abandonner');
    giveUp.click();
    assert(main.querySelector('.banner-bad'), 'abandon non corrigé');
    main.querySelector('.study-nav .btn-primary').click();
    assert(lapses() === before + 1, 'oublis: ' + (lapses() - before));
    return 'ok';
  });

  /* Every question answered right from the cards themselves: the first
     line of a prompt is its text, and true or false shows its pairing as a
     hint. Twelve questions over four kinds make three of each, in order. */
  check('le test se rend et se corrige', () => {
    const answers = new Map(set.cards.map((card) => [card.term, card.def]));
    const before = store.getSessions(set.id).length;
    main.replaceChildren(testView(set.id));
    main.querySelector('.panel input[type="number"]').value = '12';
    main.querySelector('.panel .btn-primary').click();
    const counter = () => main.querySelector('.study-head .count').textContent;
    assert(counter() === i18n.t('progress.position', { current: 0, total: 12 }), 'départ: ' + counter());

    const blocks = [...main.querySelectorAll('.test-question')];
    const kinds = [];
    blocks.forEach((block, i) => {
      if (block.querySelector('.match-rows')) {
        kinds.push('matching');
        for (const row of [...block.querySelectorAll('.match-row')]) {
          row.querySelector('.match-slot').click();
          const want = answers.get(row.querySelector('.match-prompt').firstElementChild.textContent);
          const chip = [...main.querySelectorAll('.test-question')[i].querySelectorAll('.match-chip')]
            .find((candidate) => candidate.textContent === want);
          assert(chip, 'pas de réponse ' + want);
          chip.click();
        }
        return;
      }
      const prompt = block.querySelector('.question-prompt');
      const want = answers.get(prompt.firstElementChild.textContent);
      const input = block.querySelector('.answer-form input');
      if (input) {
        kinds.push('written');
        input.value = want;
        input.dispatchEvent(new Event('input'));
        return;
      }
      const options = [...block.querySelectorAll('.option')];
      if (options.length === 2) {
        kinds.push('truefalse');
        const shown = prompt.querySelector('.hint span').textContent;
        options[shown === want ? 0 : 1].click();
      } else {
        kinds.push('choice');
        options.find((option) => option.textContent === want).click();
      }
    });
    assert(kinds.join() === 'truefalse,truefalse,truefalse,choice,choice,choice,matching,written,written,written',
      'ordre: ' + kinds.join());
    const range = main.querySelectorAll('.test-question')[6].querySelector('.count').textContent;
    assert(range === i18n.t('test.positionRange', { first: 7, last: 9, total: 12 }), 'groupe: ' + range);
    assert(counter() === i18n.t('progress.position', { current: 12, total: 12 }), 'avancement: ' + counter());

    main.querySelector('.test-submit').click();
    assert(main.querySelector('.summary'), 'pas de résultat');
    const [session] = store.getSessions(set.id);
    assert(store.getSessions(set.id).length === before + 1 && session.mode === 'test', 'séance absente');
    assert(session.total === 12 && session.correct === 12, 'score: ' + session.correct + '/' + session.total);
    assert(main.querySelectorAll('.test-question').length === blocks.length, 'correction incomplète');
    assert(!main.querySelector('.test-question .banner-bad'), 'réponse juste corrigée comme fausse');
    /* A true or false question that showed a wrong pairing gives the
       correct one, one that showed the right pairing nothing more. */
    for (const block of main.querySelectorAll('.test-question')) {
      if (block.querySelectorAll('.option').length !== 2) continue;
      const prompt = block.querySelector('.question-prompt');
      const want = answers.get(prompt.firstElementChild.textContent);
      const shown = prompt.querySelector('.hint span').textContent;
      const notes = [...block.querySelectorAll('.field-hint')].map((note) => note.textContent).join();
      const expected = shown === want ? '' : i18n.t('quiz.rightPair', { answer: want });
      assert(notes === expected, 'association juste: ' + notes);
    }
    return kinds.length + ' blocs, 12/12';
  });

  check('Entrée passe au champ de la question suivante du test', () => {
    main.replaceChildren(testView(set.id));
    main.querySelector('.panel input[type="number"]').value = '3';
    for (const box of main.querySelectorAll('.panel input[type="checkbox"]')) box.checked = box.dataset.id === 'written';
    main.querySelector('.panel .btn-primary').click();
    try {
      const fields = [...main.querySelectorAll('.test-question .answer-form input')];
      assert(fields.length === 3, fields.length + ' champs');
      const enter = (field, how) => {
        field.focus();
        field.dispatchEvent(Object.assign(new Event('keydown', { bubbles: true, cancelable: true }), { key: 'Enter' }, how));
        return document.activeElement;
      };
      /* The Enter that takes the characters an input method composed, then
         one of an Android keyboard beside a word it still underlines. */
      assert(enter(fields[0], { isComposing: true, keyCode: 229 }) === fields[0], 'Entrée d’une saisie en cours');
      assert(enter(fields[0], { isComposing: true, keyCode: 13 }) === fields[1], 'Entrée d’un clavier Android');
      assert(enter(fields[0]) === fields[1], 'arrivé sur ' + document.activeElement.className);
      assert(enter(fields[2]) === main.querySelector('.test-submit'), 'après la dernière question');
      return 'ok';
    } finally {
      teardown();
    }
  });

  /* A pick draws its question again, and must not send a keyboard back to
     the top of the page. */
  check('une réponse choisie garde le focus dans le test', () => {
    const start = (kind) => {
      main.replaceChildren(testView(set.id));
      main.querySelector('.panel input[type="number"]').value = '4';
      for (const box of main.querySelectorAll('.panel input[type="checkbox"]')) box.checked = box.dataset.id === kind;
      main.querySelector('.panel .btn-primary').click();
    };
    const pick = (button) => {
      button.focus();
      button.click();
      return document.activeElement;
    };
    try {
      start('choice');
      const option = pick(main.querySelectorAll('.test-question .option')[2]);
      assert(option === main.querySelectorAll('.test-question .option')[2] && option.getAttribute('aria-pressed') === 'true', 'choix: ' + option.className);
      const unknown = pick(main.querySelector('.test-dont-know button'));
      assert(unknown === main.querySelector('.test-dont-know button'), 'je ne sais pas: ' + unknown.className);
      teardown();
      start('matching');
      for (let left = 4; left; left--) {
        const next = pick(main.querySelectorAll('.match-chip')[0]);
        assert(main.contains(next) && next.className === (left > 1 ? 'match-chip' : 'match-slot'), 'association: ' + next.className);
      }
      const slot = pick(main.querySelectorAll('.match-slot')[1]);
      assert(slot === main.querySelectorAll('.match-slot')[1], 'case: ' + slot.className);
      return 'ok';
    } finally {
      teardown();
    }
  });

  /* A question left blank counts as missed once the learner confirms. */
  check('un test rendu vide compte tout comme raté', () => {
    main.replaceChildren(testView(set.id));
    main.querySelector('.panel input[type="number"]').value = '5';
    main.querySelector('.panel .btn-primary').click();
    const asked = [];
    const confirm = window.confirm;
    window.confirm = (message) => { asked.push(message); return true; };
    try {
      main.querySelector('.test-submit').click();
    } finally {
      window.confirm = confirm;
    }
    assert(asked.length === 1 && asked[0] === i18n.tn('test.confirmBlank', 5), 'confirmation: ' + asked.join());
    const [session] = store.getSessions(set.id);
    assert(session.mode === 'test' && session.total === 5 && session.correct === 0, 'score: ' + session.correct);
    assert(main.querySelectorAll('.summary-actions .btn').length === 3, 'rejouer les erreurs absent');
    return 'ok';
  });

  check('apprendre mène chaque carte jusqu’à l’écrit', () => {
    const small = store.createSet({ title: 'Petit', cards: [
      { term: 'a', def: 'alpha' }, { term: 'b', def: 'beta' }, { term: 'c', def: 'gamma' },
    ] });
    const answers = new Map(small.cards.map((card) => [card.term, card.def]));
    main.replaceChildren(learnView(small.id));
    main.querySelector('.panel .btn-primary').click();
    let steps = 0;
    while (!main.querySelector('.summary') && steps++ < 50) {
      const answer = answers.get(main.querySelector('.question-prompt span').textContent);
      const options = [...main.querySelectorAll('.option')];
      if (options.length) {
        /* The first answer is a miss, which sends its card back. */
        options.find((option) => option.textContent.endsWith(answer) !== (steps === 1)).click();
      } else {
        main.querySelector('.answer-form input').value = answer;
        main.querySelector('.answer-form button').click();
      }
      main.querySelector('.study-nav .btn-primary').click();
    }
    assert(main.querySelector('.summary'), 'pas de résumé');
    const score = main.querySelector('.summary-score').textContent;
    assert(score === '2/3', 'score: ' + score);
    assert(steps === 7, 'questions: ' + steps);
    store.deleteSet(small.id);
    return steps + ' questions';
  });

  check('écrire valide toute la série', () => {
    const small = store.createSet({ title: 'Petit', cards: [{ term: 'a', def: 'alpha' }, { term: 'b', def: 'beta' }] });
    main.replaceChildren(writeView(small.id));
    let steps = 0;
    while (!main.querySelector('.summary') && steps++ < 50) {
      const input = main.querySelector('.answer-form input:not([readonly])');
      if (input) {
        input.value = main.querySelector('.question-prompt').textContent.trim().startsWith('a') ? 'alpha' : 'beta';
        main.querySelector('.answer-form button').click();
      }
      const next = main.querySelector('.study-nav .btn-primary');
      if (next) next.click();
    }
    assert(main.querySelector('.summary'), 'pas de résumé');
    store.deleteSet(small.id);
    return steps + ' étapes';
  });

  check('associer retire les paires justes', () => {
    main.replaceChildren(matchView(set.id));
    const tiles = [...main.querySelectorAll('.match-tile')];
    assert(tiles.length === 12, 'tuiles: ' + tiles.length);
    const answerOf = new Map(store.getSet(set.id).cards.map((card) => [card.term, card.def]));
    let pairs = 0;
    for (const tile of tiles) {
      const answer = answerOf.get(tile.textContent);
      const partner = answer && tiles.find((other) => other.textContent === answer && !other.disabled);
      if (!partner || tile.disabled) continue;
      tile.click();
      partner.click();
      if (tile.dataset.state === 'hit') pairs++;
    }
    assert(pairs === 6, 'paires trouvées: ' + pairs);
    assert(main.querySelector('.summary'), 'pas de résumé');
    return '6 paires';
  });

  /* A best time is one for the board it was set on. */
  check('le meilleur temps d’Associer suit la taille du plateau', () => {
    const small = store.createSet({ title: 'Petit', cards: ['a', 'b', 'c', 'd'].map((term) => ({ term, def: term + term })) });
    try {
      assert(store.recordBestMatch(small.id, 5000, 4), 'premier temps refusé');
      assert(!store.recordBestMatch(small.id, 6000, 4), 'temps plus lent gardé');
      assert(store.bestMatch(store.getSet(small.id), 6) === null, 'temps de 4 paires à battre sur 6');
      assert(store.recordBestMatch(small.id, 9000, 6), 'plateau plus grand: temps refusé');
      assert(store.getSet(small.id).bestMatchMs === 9000, 'temps: ' + store.getSet(small.id).bestMatchMs);
      const older = store.normalizeSet({ title: 'Ancien', bestMatchMs: 4000, cards: small.cards });
      assert(store.bestMatch(older, 6) === 4000, 'ancien temps perdu');
      return 'ok';
    } finally {
      store.deleteSet(small.id);
    }
  });

  check('la révision note chaque carte due', () => {
    main.replaceChildren(reviewView(set.id));
    let steps = 0;
    while (!main.querySelector('.summary') && steps++ < 300) {
      const buttons = [...main.querySelectorAll('.study-nav button')];
      if (!buttons.length) break;
      buttons[buttons.length - 1].click();
    }
    assert(main.querySelector('.summary'), 'pas de résumé');
    return steps + ' étapes';
  });

  check('quitter la page coupe la lecture à voix haute', () => {
    const calls = [];
    const own = ['speechSynthesis', 'SpeechSynthesisUtterance'].map((name) => [name, Object.getOwnPropertyDescriptor(globalThis, name)]);
    const stub = (name, value) => Object.defineProperty(globalThis, name, { configurable: true, value });
    stub('speechSynthesis', { speak: (said) => calls.push(said.text), cancel: () => calls.push('stop') });
    stub('SpeechSynthesisUtterance', function utterance(said) { this.text = said; });
    try {
      main.replaceChildren(flashcardsView(set.id));
      const button = main.querySelector('.flashcard-tools .icon-btn');
      button.click();
      button.click();
      const read = calls.filter((call) => call !== 'stop').length;
      assert(read === 2 && calls.at(-1) !== 'stop', 'lecture: ' + calls.join());
      teardown();
      assert(calls.length === 5 && calls.at(-1) === 'stop', 'départ: ' + calls.join());
      return 'ok';
    } finally {
      for (const [name, descriptor] of own) {
        if (descriptor) Object.defineProperty(globalThis, name, descriptor);
        else delete globalThis[name];
      }
      teardown();
    }
  });

  check('les flashcards se parcourent en entier', () => {
    main.replaceChildren(flashcardsView(set.id));
    let steps = 0;
    while (!main.querySelector('.summary') && steps++ < 80) {
      const buttons = [...main.querySelectorAll('.study-nav button')];
      if (!buttons.length) break;
      buttons[buttons.length - 1].click();
    }
    assert(main.querySelector('.summary'), 'pas de résumé');
    return steps + ' cartes';
  });

  check('le tri des flashcards laisse le calendrier tel quel', () => {
    const cards = store.getSet(set.id).cards;
    const before = cards.map((card) => [card.box, card.due, card.seen].join()).join();
    main.replaceChildren(flashcardsView(set.id));
    [...main.querySelectorAll('.study-toolbar button')]
      .find((button) => button.textContent === i18n.t('flashcards.sort')).click();
    let steps = 0;
    while (!main.querySelector('.summary') && steps++ < 80) {
      /* Précédent, À revoir, Je sais: every third card is still to learn. */
      const buttons = [...main.querySelectorAll('.study-nav button')];
      buttons[steps % 3 ? 2 : 1].click();
    }
    assert(main.querySelector('.summary'), 'pas de résumé');
    const score = main.querySelector('.summary-score').textContent;
    assert(score === '20/30', 'score: ' + score);
    assert(main.querySelectorAll('.summary-list .card-row').length === 10, 'liste à revoir');
    main.querySelector('.summary .btn-primary').click();
    const counter = main.querySelector('.study-head .count').textContent;
    assert(counter === i18n.t('progress.position', { current: 1, total: 10 }), 'reprise: ' + counter);
    assert(cards.map((card) => [card.box, card.due, card.seen].join()).join() === before, 'calendrier modifié');
    return steps + ' cartes triées';
  });

  check('les statistiques tracent leurs graphiques', () => {
    const node = statsView(set.id);
    assert(node.querySelector('.mastery-bar'), 'barre de maîtrise absente');
    assert(node.querySelector('.chart-columns'), 'colonnes d’activité absentes');
    assert(node.querySelector('.table'), 'tableau absent');
    return 'ok';
  });

  check('les cartes rebelles ont été oubliées au moins une fois', () => {
    const stubborn = store.createSet({ title: 'Rebelles', cards: [
      { term: 'facile', def: 'a' }, { term: 'dur', def: 'b' }, { term: 'neuve', def: 'c' }] });
    const [easy, hard] = stubborn.cards;
    try {
      store.recordAnswer(stubborn.id, easy.id, true);
      assert(statsView(stubborn.id).textContent.includes(i18n.t('stats.hardestEmpty')), 'carte jamais oubliée classée');
      store.recordAnswer(stubborn.id, hard.id, false);
      const page = statsView(stubborn.id);
      assert(!page.textContent.includes(i18n.t('stats.hardestEmpty')) && page.textContent.includes('dur') && !page.textContent.includes('facile'), 'classement: ' + page.textContent);
      return 'ok';
    } finally {
      store.deleteSet(stubborn.id);
    }
  });

  /* Past the goal the figure stops at the goal and the caption carries the
     real count. */
  check('l’objectif du jour s’arrête à l’objectif', () => {
    const goal = store.getSettings().goal;
    store.setSetting('goal', 5);
    try {
      const card = store.getSet(set.id).cards[1];
      for (let i = 0; i < 5; i++) store.recordAnswer(set.id, card.id, true);
      const tile = statTileIn(homeView(), i18n.t('stat.goal'));
      assert(tile.value === '5/5', 'affiche ' + tile.value);
      assert(tile.sub === i18n.t('stat.goalDone', { n: store.summary().today }), 'légende: ' + tile.sub);
      assert(tile.link === '#/settings/goal', 'lien: ' + tile.link);
      return tile.value + ', ' + tile.sub;
    } finally {
      store.setSetting('goal', goal);
    }
  });

  main.replaceChildren(settingsView('goal'));
  await Promise.resolve();
  const focused = document.activeElement;
  check('la tuile d’objectif ouvre son réglage', () => {
    assert(focused && focused.getAttribute('type') === 'number', 'champ actif: ' + (focused && focused.tagName));
    return 'champ de l’objectif sélectionné';
  });

  check('les pourcentages suivent la langue', () => {
    i18n.setLocale('en');
    try {
      const { value } = statTileIn(homeView(), i18n.t('stat.accuracy'));
      assert(/^\d+%$/.test(value), 'affiche ' + value);
      assert(store.normalizeSet({ title: ' ' }).title === 'Untitled', 'jeu sans titre: ' + store.normalizeSet({}).title);
      return value;
    } finally {
      i18n.setLocale('fr');
    }
  });

  check('les dossiers rangent les jeux', () => {
    assert(store.createFolder('   ') === null, 'dossier sans nom');
    const folder = store.createFolder(' Langues ');
    assert(folder && folder.name === 'Langues', 'nom: ' + (folder && folder.name));
    store.updateSet(set.id, { folder: folder.id });
    const shown = homeView().querySelector('details.folder');
    assert(shown && shown.querySelector('a[href="#/set/' + set.id + '"]'), 'jeu absent de son dossier');
    assert(shown.querySelector('a[href="#/new/' + folder.id + '"]'), 'pas de création dans le dossier');
    assert(editorView(null, folder.id).querySelector('select').value === folder.id, 'dossier non choisi dans l’éditeur');
    const older = JSON.parse(store.exportAll());
    delete older.folders;
    for (const entry of older.sets) delete entry.folder;
    store.importPayload(older);
    assert(store.getSet(set.id).folder === folder.id, 'une sauvegarde sans dossiers sort le jeu du sien');
    const spare = store.createFolder('Autre');
    store.updateSet(set.id, { folder: spare.id });
    store.deleteFolder(spare.id);
    assert(store.getSet(set.id) && store.getSet(set.id).folder === '', 'jeu perdu avec son dossier');
    assert(store.updateSet(set.id, { folder: spare.id }).folder === '', 'dossier supprimé encore utilisé');
    store.updateSet(set.id, { folder: folder.id });
    return 'ok';
  });

  /* A drag as the browser reports it: an event with the data it carries. */
  const drag = (node, type, data) => {
    const event = new Event(type, { bubbles: true, cancelable: true });
    Object.defineProperty(event, 'dataTransfer', { value: data });
    node.dispatchEvent(event);
    return event;
  };
  const carried = () => {
    const held = new Map();
    return {
      get types() { return [...held.keys()]; },
      clearData: () => held.clear(),
      setData: (type, value) => held.set(type, value),
      getData: (type) => held.get(type) || '',
    };
  };

  /* The card says which set it is, the place it is dropped on files it.
     Something else dropped there is left alone. */
  check('un jeu se range en le faisant glisser', () => {
    const folder = store.createFolder('Glisser');
    const moved = store.createSet({ title: 'À ranger', cards: [{ term: 'a', def: 'b' }] });
    const card = (home) => home.querySelector('a.set-card[href="#/set/' + moved.id + '"]');
    const zone = (home, selector) => [...home.querySelectorAll(selector)].find((node) => (
      selector !== 'details.folder' || node.querySelector('summary').textContent.startsWith('Glisser')));
    try {
      let home = homeView();
      const data = carried();
      assert(card(home).getAttribute('draggable') === 'true', 'carte non déplaçable');
      drag(card(home), 'dragstart', data);
      assert(data.types.length === 1 && data.getData(data.types[0]) === moved.id, 'données: ' + data.types.join());
      assert(drag(zone(home, 'details.folder'), 'dragover', data).defaultPrevented, 'dossier qui refuse le jeu');
      drag(zone(home, 'details.folder'), 'drop', data);
      assert(store.getSet(moved.id).folder === folder.id, 'jeu non rangé');
      assert(card(home).closest('details.folder') === zone(home, 'details.folder'), 'page non redessinée');
      const other = carried();
      other.setData('text/plain', moved.id);
      assert(!drag(zone(home, '.folder-out'), 'dragover', other).defaultPrevented, 'texte pris pour un jeu');
      home = homeView();
      drag(card(home), 'dragstart', data);
      drag(zone(home, '.folder-out'), 'drop', data);
      assert(store.getSet(moved.id).folder === '', 'jeu resté dans son dossier');
      return 'ok';
    } finally {
      store.deleteSet(moved.id);
      store.deleteFolder(folder.id);
    }
  });

  /* Folders in folders: by the store, by the list of a folder and by a
     drag of its name. Nothing goes into itself or deeper than the limit,
     and a file cannot say otherwise. */
  check('un dossier se range dans un autre', () => {
    const made = [];
    const make = (name, parent) => {
      const folder = store.createFolder(name, parent);
      if (folder) made.push(folder);
      return folder;
    };
    const filed = store.createSet({ title: 'Tout au fond', cards: [{ term: 'a', def: 'b' }] });
    const shown = (home, folder) => home.querySelector('a[href="#/new/' + folder.id + '"]').closest('details');
    const rooted = (folder) => {
      let above = 0;
      for (let up = folder; up && up.parent; up = store.getFolder(up.parent)) {
        above += 1;
        if (above >= store.FOLDER_LEVELS) return false;
      }
      return true;
    };
    try {
      const outer = make('Emboîter');
      const inner = make('Dedans', outer.id);
      const other = make('Voisin');
      assert(inner && inner.parent === outer.id, 'dossier non créé dans un autre');
      assert(make('Nulle part', 'absent') === null, 'dossier créé dans un dossier absent');
      store.updateSet(filed.id, { folder: inner.id });

      let home = homeView();
      assert(shown(home, inner).parentNode === shown(home, outer), 'dossier non dessiné dans le sien');
      assert(shown(home, outer).querySelector('summary .chip').textContent === '1 jeu', 'jeux non comptés sous le dossier');
      assert(setView(filed.id).querySelector('.chip-folder').textContent === 'Emboîter / Dedans', 'chemin du dossier');
      const options = (folder) => [...shown(home, folder).querySelector('.folder-parent select').options]
        .map((option) => option.value);
      assert(!options(outer).includes(outer.id) && !options(outer).includes(inner.id), 'dossier offert à lui-même');
      assert(options(inner).includes(other.id), 'dossier voisin non offert');

      assert(store.moveFolder(outer.id, inner.id) === null && store.moveFolder(outer.id, outer.id) === null,
        'dossier rangé en lui-même');

      const select = shown(home, inner).querySelector('.folder-parent select');
      select.value = other.id;
      select.dispatchEvent(new Event('change', { bubbles: true }));
      assert(store.getFolder(inner.id).parent === other.id, 'liste sans effet');
      assert(shown(home, inner).parentNode === shown(home, other), 'page non redessinée');

      const data = carried();
      const handle = shown(home, inner).querySelector('summary');
      assert(handle.getAttribute('draggable') === 'true', 'dossier non déplaçable');
      drag(handle, 'dragstart', data);
      assert(!drag(shown(home, inner), 'dragover', data).defaultPrevented, 'dossier déposé sur lui-même');
      const over = drag(shown(home, outer), 'dragover', data);
      assert(over.defaultPrevented, 'dossier qui refuse un dossier');
      drag(shown(home, outer), 'drop', data);
      assert(store.getFolder(inner.id).parent === outer.id, 'dossier non rangé par glisser');
      home = homeView();
      drag(shown(home, inner).querySelector('summary'), 'dragstart', data);
      drag(home.querySelector('.folder-out'), 'drop', data);
      assert(store.getFolder(inner.id).parent === '', 'dossier resté dans le sien');
      store.moveFolder(inner.id, outer.id);

      /* A set dropped on the inner folder is not also taken by the outer. */
      const loose = store.createSet({ title: 'Au plus près', cards: [{ term: 'a', def: 'b' }] });
      try {
        home = homeView();
        const sets = carried();
        drag(home.querySelector('a.set-card[href="#/set/' + loose.id + '"]'), 'dragstart', sets);
        drag(shown(home, inner), 'dragover', sets);
        assert(shown(home, inner).dataset.drop === '1' && !shown(home, outer).dataset.drop, 'deux dossiers visés');
        drag(shown(home, inner), 'drop', sets);
        assert(store.getSet(loose.id).folder === inner.id, 'jeu pris par le dossier du dessus');
      } finally {
        store.deleteSet(loose.id);
      }

      const levels = [outer, inner];
      while (levels.length < store.FOLDER_LEVELS) {
        levels.push(make('Niveau ' + (levels.length + 1), levels[levels.length - 1].id));
      }
      const [last, beforeLast] = levels.slice().reverse();
      assert(last, 'niveaux permis refusés');
      assert(make('Trop bas', last.id) === null, 'niveau de trop créé');
      assert(store.moveFolder(other.id, last.id) === null, 'niveau de trop par déplacement');
      const held = make('Sous le voisin', other.id);
      assert(store.moveFolder(other.id, beforeLast.id) === null, 'dossier trop haut rangé');
      assert(store.moveFolder(held.id, beforeLast.id), 'dossier qui tenait refusé');
      home = homeView();
      assert(shown(home, beforeLast).querySelector('.folder-tools').querySelectorAll('button').length
        === shown(home, last).querySelector('.folder-tools').querySelectorAll('button').length + 1,
      'dossier offert au dernier niveau');

      store.deleteFolder(inner.id);
      assert(store.getSet(filed.id).folder === outer.id, 'jeu non remonté');
      assert(store.getFolders().every((folder) => folder.parent !== inner.id), 'dossier resté sous un dossier supprimé');

      const before = store.exportAll();
      const twisted = JSON.parse(before);
      const [first, second] = twisted.folders;
      first.parent = second.id;
      second.parent = first.id;
      twisted.folders.push({ id: 'orphelin', name: 'Orphelin', parent: 'absent' });
      made.push({ id: 'orphelin' });
      store.importPayload(twisted);
      assert(store.getFolders().every(rooted), 'dossiers en rond');
      assert(store.getFolder('orphelin').parent === '', 'parent absent gardé');
      const older = JSON.parse(before);
      for (const entry of older.folders) delete entry.parent;
      store.importPayload(JSON.parse(before));
      store.importPayload(older);
      assert(JSON.stringify(JSON.parse(store.exportAll()).folders.filter((entry) => entry.id !== 'orphelin'))
        === JSON.stringify(JSON.parse(before).folders), 'une sauvegarde plus ancienne déplace les dossiers');
      return 'ok';
    } finally {
      store.deleteSet(filed.id);
      for (const folder of made) store.deleteFolder(folder.id);
    }
  });

  check('une sauvegarde complète se restaure à l’identique', () => {
    const goal = store.getSettings().goal;
    store.setSetting('goal', 35);
    try {
      const backup = JSON.parse(store.exportAll());
      assert(backup.sessions.length && Object.keys(backup.activity).length, 'historique absent de la sauvegarde');
      store.resetAll();
      store.importPayload(backup);
      store.importPayload(backup);
      const restored = JSON.parse(store.exportAll());
      assert(backup.folders.length, 'dossiers absents de la sauvegarde');
      for (const part of ['folders', 'sets', 'sessions', 'activity', 'settings']) {
        assert(JSON.stringify(restored[part]) === JSON.stringify(backup[part]), part + ' différents après restauration');
      }
      return 'jeux: ' + backup.sets.length + ', séances: ' + backup.sessions.length;
    } finally {
      store.setSetting('goal', goal);
    }
  });

  check('une sauvegarde abîmée ne casse rien', () => {
    const before = JSON.parse(store.exportAll());
    const now = Date.now();
    store.importPayload({
      sets: [],
      sessions: [
        { id: 'sans-date', setId: set.id, mode: 'quiz', at: 'hier', total: 3, correct: 2, ms: 10 },
        { id: 'jeu-inconnu', setId: 'inconnu', mode: 'quiz', at: now, total: 3, correct: 2, ms: 10 },
        { id: 'mode-inconnu', setId: set.id, mode: 'danse', at: now, total: 3, correct: 2, ms: 10 },
      ],
      activity: { 'pas-un-jour': 4, '2026-01-01': 'beaucoup' },
      settings: { goal: 'vingt', locale: null },
    });
    const after = JSON.parse(store.exportAll());
    assert(after.sessions.length === before.sessions.length, 'séance invalide acceptée');
    assert(JSON.stringify(after.activity) === JSON.stringify(before.activity), 'activité invalide acceptée');
    assert(JSON.stringify(after.settings) === JSON.stringify(before.settings), 'réglage invalide accepté');
    assert(statsView(set.id).querySelector('.table'), 'statistiques cassées');
    return 'ok';
  });

  check('un jeu supprimé pendant une partie ne garde pas de séance', () => {
    const doomed = store.createSet({ title: 'Éphémère', cards: [{ term: 'a', def: 'b' }] });
    const count = () => JSON.parse(store.exportAll()).sessions.length;
    const before = count();
    store.recordSession(doomed.id, { mode: 'quiz', total: 1, correct: 1, ms: 5 });
    assert(count() === before + 1, 'séance non gardée');
    store.deleteSet(doomed.id);
    store.recordSession(doomed.id, { mode: 'quiz', total: 1, correct: 1, ms: 5 });
    assert(count() === before, 'séance orpheline gardée');
    return 'ok';
  });

  check('des données illisibles sont mises de côté sans perdre les précédentes', () => {
    const state = localStorage.getItem(store.STORAGE_KEY);
    const aside = () => localStorage.getItem(store.SALVAGE_KEY);
    try {
      localStorage.removeItem(store.SALVAGE_KEY);
      for (const raw of ['{abîmé', '{abîmé', '[1]', '[1]']) {
        localStorage.setItem(store.STORAGE_KEY, raw);
        store.load();
      }
      assert(aside() === '{abîmé\n[1]', 'gardé: ' + aside());
      assert(!store.getSets().length && !store.unsaved(), 'la page doit repartir vide');
      return 'ok';
    } finally {
      localStorage.setItem(store.STORAGE_KEY, state);
      localStorage.removeItem(store.SALVAGE_KEY);
      store.load();
    }
  });

  /* Sets and cards are found by their id, so a file must not bring two of
     the same. */
  check('une sauvegarde aux identifiants répétés', () => {
    const twice = { id: 'double', title: 'Un', cards: [{ id: 'c', term: 'a', def: 'b' }, { id: 'c', term: 'x', def: 'y' }] };
    try {
      const count = store.importPayload({ sets: [twice, { ...twice, title: 'Deux' }] });
      assert(count === 1, count + ' jeux importés');
      assert(store.getSets().filter((entry) => entry.id === 'double').length === 1, 'jeu en double');
      const [first, second] = store.getSet('double').cards;
      assert(store.getSet('double').title === 'Un' && first.id !== second.id, 'cartes: ' + first.id + ', ' + second.id);
      store.recordAnswer('double', second.id, true);
      assert(first.seen === 0 && second.seen === 1, 'réponse comptée sur une autre carte');
      /* Each card keeps its id when the file is read again, with a card more
         or in another order, and an id used once is left alone. */
      const read = (terms) => {
        store.importPayload({ sets: [{ ...twice, cards: terms.map((term) => ({ id: term === 'seul' ? 'c-2' : 'c', term, def: 'd' })) }] });
        return new Map(store.getSet('double').cards.map((card) => [card.term, card.id]));
      };
      const ids = read(['un', 'deux', 'seul']);
      const again = read(['trois', 'deux', 'un', 'seul']);
      assert(ids.get('seul') === 'c-2' && new Set(again.values()).size === 4 && [...ids].every(([term, id]) => again.get(term) === id), 'identifiants: ' + [...ids.values(), ...again.values()].join(' '));
      assert(new Set(store.normalizeSet({ ...twice, cards: Array(3).fill(twice.cards[0]) }).cards.map((card) => card.id)).size === 3, 'cartes identiques');
      return 'ok';
    } finally {
      store.deleteSet('double');
    }
  });

  /* A placeholder lost or misspelled in a translation would reach the screen
     as raw {name} text, so each string must carry the same ones as French. */
  const placeholders = (value) => (value.match(/\{\w+\}/g) || []).sort().join(' ');
  for (const { code } of i18n.LOCALES) {
    if (code === i18n.DEFAULT_LOCALE) continue;
    check(`catalogue ${code} aligné sur le français`, () => {
      const catalog = i18n.CATALOGS[code];
      assert(catalog, 'catalogue absent');
      const missing = keys.filter((key) => !Object.hasOwn(catalog, key));
      assert(!missing.length, 'clés manquantes: ' + missing.join(', '));
      const extra = Object.keys(catalog).filter((key) => !Object.hasOwn(reference, key));
      assert(!extra.length, 'clés en trop: ' + extra.join(', '));
      const drift = keys.filter((key) => placeholders(catalog[key]) !== placeholders(reference[key]));
      assert(!drift.length, 'variables différentes: ' + drift.join(', '));
      return keys.length + ' clés';
    });
  }

  /* Both kinds of picture and the fonts of KaTeX are asked for here, since the
     views above may be gone before they are. */
  for (const url of [pictureUrl, vectorUrl].filter(Boolean)) {
    await new Promise((resolve) => {
      const image = new Image();
      image.onload = resolve;
      image.onerror = resolve;
      image.src = url;
    });
  }
  if (document.fonts) await document.fonts.load('1em KaTeX_Main').catch(() => {});

  /* index.html carries French text for the first paint and for visitors
     without JavaScript. It must match the catalogue, or the page changes under
     the reader as soon as the script runs. */
  const shell = new DOMParser().parseFromString(await (await fetch('../index.html')).text(), 'text/html');
  check('le HTML statique reprend le catalogue français', () => {
    const nodes = [...shell.querySelectorAll('[data-i18n]')];
    const stale = nodes.filter((node) => node.textContent.trim() !== reference[node.dataset.i18n]);
    assert(!stale.length, 'textes différents: ' + stale.map((node) => node.dataset.i18n).join(', '));
    const keyed = [...shell.querySelectorAll('[data-i18n-aria-label]')]
      .map((node) => node.getAttribute('data-i18n-aria-label'));
    const unknown = keyed.filter((key) => !Object.hasOwn(reference, key));
    assert(!unknown.length, 'clés inconnues: ' + unknown.join(', '));
    return nodes.length + ' textes, ' + keyed.length + ' attributs';
  });
  /* This page runs under the policy of index.html, so whatever that refuses
     to a view or to KaTeX has been refused here too. */
  check('la politique de sécurité est posée et ne gêne rien', () => {
    const [policy, own] = [shell, document].map((page) => {
      const meta = page.querySelector('meta[http-equiv="Content-Security-Policy"]');
      return meta ? meta.getAttribute('content') : '';
    });
    assert(policy.startsWith("default-src 'none'; script-src 'self';"), 'politique: ' + policy);
    assert(own === policy, 'une autre politique ici: ' + own);
    assert(!shell.querySelector('script:not([src])'), 'script dans la page');
    assert(!refused.length, 'refusé: ' + [...new Set(refused)].join(', '));
    return 'ok';
  });
}

const saved = KEYS.map((key) => localStorage.getItem(key));
function restore() {
  KEYS.forEach((key, i) => {
    if (saved[i] === null) localStorage.removeItem(key);
    else localStorage.setItem(key, saved[i]);
  });
}
/* Closing the page before the run ends still puts the data back. */
window.addEventListener('pagehide', restore);
try {
  await run();
} catch (error) {
  row('FAIL', 'exécution interrompue', String(error));
  failed++;
} finally {
  /* The views were built without the router, so their document key handlers
     are still live: take them down before the learner's data goes back, and
     reload the store so nothing left in memory can write test data over it. */
  teardown();
  restore();
  window.removeEventListener('pagehide', restore);
  store.load();
  main.replaceChildren();
}

summary.replaceChildren();
const title = document.createElement('h2');
title.textContent = failed ? `${failed} échec(s)` : 'Tout passe';
const line = document.createElement('p');
line.textContent = `${passed} réussites, ${failed} échecs.`;
summary.append(title, line);
document.title = (failed ? 'FAIL ' : 'OK ') + passed + '/' + (passed + failed);
