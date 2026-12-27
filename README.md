# Quizzer

A study site in the spirit of Quizlet: card sets you own, seven ways to drill
them, labelled pictures whose labels you type back in, and a spaced
repetition schedule that decides what to show you today.

The interface is **French by default**. English and Dutch are one click away
in the top bar. Adding another language means writing one catalogue file and
registering it (see [Adding a language](#adding-a-language)).

No build step, no package manager, no accounts, no server-side storage.
Plain HTML, CSS and ES modules. The one outside piece, KaTeX for LaTeX, is
copied under `vendor/katex` and only fetched by a page that shows some.

## Running it

ES modules are blocked over `file://`, so the site needs to be served over
HTTP. Anything that serves static files will do:

    cd quizzer
    python3 -m http.server --bind 127.0.0.1 8080

Then open <http://localhost:8080/>. Without `--bind`, the server would show
the whole directory, `.git` included, to every machine on the network.

To publish it, copy the files of the site to any web server, but not the
whole directory, which holds `.git`:

    mkdir -p /var/www/quizzer
    git archive HEAD LICENSE index.html css js data vendor | tar -xf - -C /var/www/quizzer

There is nothing to compile and nothing to configure. A server that serves a
clone as it is should refuse `.git`, in nginx with
`location ~ /\.git { deny all; }`.

## What it does

### Study modes

| Mode | What it is | Feeds the schedule |
|------|------------|--------------------|
| **Flashcards** | Flip through the cards, shuffle them, reverse them, mark the hard ones, or sort them into "je sais" and "à revoir" and go over the second pile | no |
| **Apprendre** | Every card is first picked out in multiple choice, then typed from memory; the cards you know least come first, seven at a time, a miss sends a card back to multiple choice, and the score counts the cards never missed | yes |
| **Révision espacée** | Only the cards that are due, graded by you as "à revoir" or "je savais" | yes |
| **Quiz** | Multiple choice, true or false and written answers, in either direction, with an optional time limit | yes |
| **Test** | Every question on one page, true or false, multiple choice, matching and written, graded once handed in, with an optional time limit | yes |
| **Écrire** | Type every answer; a card you miss returns later in the round, and the score counts the cards right the first time | yes |
| **Associer** | Pair six terms with their definitions against the clock | best time only |
| **Légendes** | Each zone of a labelled picture is hidden under a field where you type its label; shown only for a set that has labelled pictures | no |

Flashcards deliberately change nothing, sorting included: browsing a set is
not self-testing, so it would be dishonest to let it move cards up the ladder,
and grading yourself for the schedule is what Révision espacée is for. The
piles last for the pass. At its end the score counts the cards you knew, the
others are listed, and one button goes through just those; turning sorting
off brings the whole set back.

A true or false question in the quiz that showed a wrong pairing gives the
correct pairing once answered: a miss shows it as the expected answer, and a
correct "false" adds it below.

Associer keeps the best time for the board it was set on: four or five
pairs for a small set, six from six cards on. When cards are added or
removed and the board changes size, the next round sets a new best time
rather than chase one made with fewer pairs.

"Indice", in Écrire, shows the answer with only the first letter of each
word, `é···· p·······` for `école primaire`. A formula has no words: only
its first letter shows, with its digits and signs, and a bullet for each
other letter, `C₂•₅••₂` for `C₂H₅NO₂`, unless it holds a word such as `sin`
or `mol`. What would show whole that way, such as a number, shows its first
digit or letter only, `1•••` for `1789`, and a single sign shows a bullet.
This goes for each answer of a card that takes several, and for one with a
precision in brackets, `1••• (B·······)` for `1789 (Bastille)`.

The quiz can run against a time limit, from one to thirty minutes. The
countdown sits above the question and turns red for the last fifth of the
time, a minute at most. When it runs out the quiz ends: an answer already
given counts, and the questions not reached count as missed in the result and
in the replay of the misses, but leave the schedule alone since they were not
tried.

The test puts every question on one page, as Quizlet does. Its setup asks how
many questions, up to the number of cards, which kinds, which direction and
whether to set a time limit, the same as the quiz's. The questions are shared
out evenly between the kinds ticked, in this order: true or false, multiple
choice, matching, then written. Matching comes in groups of up to five
prompts sharing one list of answers, split as evenly as that allows, seven
making four and three: pick a slot, then an answer from the list below it, and
pick a filled slot to put its answer back. A single matching question would
be a free point, so it goes to another kind instead. Nothing is graded until
the test is handed in, so any answer can change until then, and the keyboard
stays where it was after a pick. Handing it in with questions left blank asks
first. Every question is then recorded: a blank one or "Je ne sais pas" counts
as missed, in the schedule too. The result shows each question again with its
correction. A true or false question that showed a wrong pairing also gives
the correct pairing, which "false" alone does not tell. The misses can be
tested again on their own. When the time runs out the test is handed in as it
stands.

### Spaced repetition

Six Leitner boxes with intervals of 0, 1, 3, 7, 16 and 35 days. A correct
answer on a card that is due moves it up one box, a miss sends it back to
box 0 and therefore back into today's queue. New cards are always due. A
right answer given before the card is due counts in the statistics but leaves
the schedule alone, so a few quizzes in one sitting cannot push a card to the
35 day box.

When nothing is due, "Réviser quand même" goes through up to twenty cards,
those that come due soonest. A card that is not due yet shows when it will
be, and a right answer leaves that date alone.

The four mastery levels shown in the interface fold those boxes together:
box 0 is "à apprendre", boxes 1 and 2 "en cours", boxes 3 and 4
"presque acquis", box 5 "maîtrisé".

### Daily goal

The home page counts today's answers against a daily goal, 20 by default.
Clicking the tile opens the settings with the goal field ready to edit. Any
whole number from 5 to 200 is accepted; other values are rounded or brought
into that range, and emptying the field keeps the current goal. Once the goal
is reached the tile stops at the goal and its caption gives the real count.

### Sample sets

"Charger les exemples" offers the sets that ship with the site, in groups:
three courses for French speakers, in Dutch, English and Italian, the
vocabulary of the Knap 4 Dutch textbook, Spanish basics, French,
mathematics, sciences, history, geography and a few curiosities. Each of
the three courses has twenty-six sets and about 900 words and phrases, on
the same plan. Sets 1 to 12 lay the basics, from first words and numbers to
everyday verbs, adjectives and the small words that hold sentences together.
Sets 13 to 26 go further: work, school, nature and weather, animals, leisure,
shopping, travel and feelings, then telling the time, verbs that behave in
their own way, irregular verbs, everyday expressions, a drill and plurals.
Read aloud speaks each course in its own language.

Where the languages differ, so do the sets:

- Dutch: telling the time, where "half drie" means half past two, separable
  verbs, irregular verbs with their auxiliary, and a de or het drill. Every
  noun comes with its article, de or het, since it has to be learned with
  the word.
- English: telling the time with past, to, a.m. and p.m., phrasal verbs,
  irregular verbs, and false friends in place of an article drill, such as
  actually for en fait, with a hint naming the French word it does not mean.
  Nouns come without an article, since the English one says nothing of
  gender.
- Italian: telling the time, where it is "sono le tre" but "è l'una",
  reflexive verbs, irregular verbs with the present and the passato prossimo
  with its auxiliary, and an il, lo, la or l' drill. Every noun comes with
  its article. After l' the gender no longer shows, so the hint gives it; in
  the plurals set the plural article shows it instead, as in l'amico, gli
  amici. The plurals include the irregular ones, such as l'uovo, le uova.

The Dutch was checked against a machine translator and Wiktionary: meanings,
spelling, articles, plurals and verb forms. The English and Italian were
checked against English and French Wiktionary for spelling, meanings,
plurals and verb forms, and the Italian genders and articles as well, with a
machine translator as a second opinion on the phrases and on the answers the
dictionaries did not confirm. Cards that share a French answer, such as dank
je and dank u for merci, carry a hint that tells them apart, and where a word
has two usual French renderings both are accepted, as with de jas for le
manteau or la veste.

Knap 4 has nineteen sets, one per vocabulary list of the textbook, about
400 words and phrases, transcribed from the book with its French. Nouns
carry their article, irregular verbs their past forms in brackets, which may
be left out, and phrases built on an infinitive say so in their hint. A few
words in the same list differ by a letter or two, such as aanraden and
afraden, maxima and minima, oosten and westen: to drill them by typing, turn
off "Tolérer les fautes de frappe".

Français has four sets: the present of twelve common irregular verbs, with
the three vous forms that do not end in -ez, grammatical homophones, given as
a sentence with a gap and the two choices as the hint, irregular plurals in
-aux and -oux with their exceptions, and thirty-two works with their author.
Homophones that differ only by an accent, such as a and à, are left out: the
grading forgives accents and a slipped letter, so they could not be drilled
by typing, and for the same reason the plurals set suggests turning off
"Tolérer les fautes de frappe". The verb forms and plurals were checked
against the French Wiktionary, the authors against the French Wikipedia
articles, and the completed sentences with a grammar checker.

Mathématiques has eight sets: the multiplication tables from 2 to 9, squares
and cubes, powers of 2 and of 10, algebra identities and the rules for
powers, the trigonometric values of the notable angles, geometry formulas
for perimeters, areas and volumes, and the derivatives of the usual
functions with the rules for sums, products, quotients and composition. The numbers, identities, values and
derivatives were checked by computing them, and every answer was typed as a
plain keyboard would, x^2, sqrt and pi included, to be sure the grading
takes it.

Sciences adds eight sets to the chemical symbols: the prefixes and units of
the International System, physics formulas, common chemical formulas, the
20 standard amino acids, the solar system, and the bones and organs of the
human body. Bones renamed in 1998 accept both names, such as fibula and
péroné. The prefixes, units and chemical formulas were checked against
Wikipedia and Wikidata, the anatomy and the solar system against the French
Wikipedia articles. Each amino acid is a name with its three letter and one
letter codes, which may be left out of a typed answer, and its structure
drawn with chemfig in its neutral form, side chain up. Every drawing was
checked against the SMILES and the molecular formula Wikidata gives, atom
by atom with its hydrogens, so that leucine and isoleucine, or the
tautomer of histidine, cannot be swapped.

Histoire gives the year of thirty-nine events of French history, from Alésia
to the euro, and eighteen of Belgian history, from the 1830 revolution to
King Philippe, one event a year so that no answer is shared. Every date was
checked against its French Wikipedia article.

Géographie adds to the European capitals the rest of Europe and the capitals
of every other member of the United Nations, by region, the 101 French
départements by number, the ten Belgian provinces and their chefs-lieux,
thirty currencies and thirty-nine nationality adjectives. Where a country has
two usual capitals both are accepted, as Sucre and La Paz for Bolivia, and
Equatorial Guinea's hint recalls that Malabo was the capital until 2026. The
capitals, départements and provinces follow the French Wikipedia lists and
articles, the currencies each country's article, and the adjectives the
French Wiktionary.

Curiosités has the Greek alphabet, Roman numerals, the NATO spelling
alphabet, read aloud in English, and the Italian music terms for tempo,
dynamics and articulation. The letter names, spelling words and music terms
follow the French Wikipedia articles, and every numeral was checked by
converting it back.

The button is on the empty home page and above your sets once you have some.
It opens the list of samples by group, each course and each subject with its
number of sets and cards and how many of them you already have. Only the
groups you tick are added, and of those only the sets you do not have yet, so
sets added to the site later can be loaded too, and one you deleted comes
back. The list is asked of the server each time the page opens, so a copy the
browser kept cannot hide new sets.

### Folders

"Nouveau dossier", on the home page, makes a folder to group sets. A set is
filed by dragging its card onto a folder, open or folded, and taken out by
dragging it to the sets in no folder; while a set is dragged the places to
drop it are outlined, and when every set is in a folder a place to drop one
out of them shows for the time of the drag. The "Dossier" field of the
editor does the same without a pointer, and makes a new folder there and
then. A folder goes into another the same way: dragged by its name onto
the other, or out to the sets in no folder, or with its "Rangé dans" list,
which names every folder that can take it; "Nouveau dossier" inside a
folder makes one there. Folders nest six levels deep at most, and one that
would end up deeper is refused with a message. The home page shows each
folder with the folders and the sets it holds, then the sets in none, and
counts next to its name the sets in it and under it. A folder folds away
with a click and stays as it was left, and offers to create a set inside
it, to rename it and to delete it; deleting a folder keeps its sets and its
folders, which move up one level. The editor and the page of a set name a
folder with those it sits in, as in "Langues / Anglais". A search looks
through every set and lists what it finds without the folders, and stays when
another tab saves or the language changes. Folders travel in the JSON backup,
but not in share links or CSV, since they belong to whoever files the sets.

### Editing sets

Blank rows are left out when a set is saved. A card with only one side filled
in, or an existing card that has been emptied, stops the save with a message
naming it, so no card and none of its progress disappears by accident; the
bin button next to a card is the way to delete it. Adding lines in bulk
clears away the blank rows nobody used, and nothing else.

The term, the definition and the hint of a card wrap their text and grow
with it, so a long side never needs a sideways scroll, and their corner can
be dragged to make them taller. Enter starts a new line, which the card
keeps wherever it is shown. Grading and read aloud take the text as one
line. The description of the set wraps and grows the same way, and its
line breaks show on the set's page. On the home page each set shows the
first two lines of its description, whatever the width of its card, and
the set's page shows it whole.

"Symboles et formules", above the cards, opens the signs a keyboard lacks,
in groups: superscripts and subscripts, operations and relations, calculus,
sets and logic, arrows for chemistry, and the Greek letters. A click puts
the sign where the cursor was in the last field used.

Formulas can also be typed in a card's fields, or in the lines added in
bulk, the way a keyboard allows. Once the field is left, a caret makes an
exponent and an underscore an index, and the arrows and comparison signs
take their real shape:

| Typed | Written |
|-------|---------|
| `x^2`, `10^-19`, `e^x` | x², 10⁻¹⁹, eˣ |
| `x^(n-1)` or `x^{n-1}` | xⁿ⁻¹ |
| `H_2O`, `C_6H_12O_6`, `u_(n+1)` | H₂O, C₆H₁₂O₆, uₙ₊₁ |
| `SO_4^(2-)`, `Fe^3+ + 3OH^-` | SO₄²⁻, Fe³⁺ + 3OH⁻ |
| `->`, `<=>`, `<->`, `<-->`, `<<=>`, `=>` | →, ⇌, ↔, ⇄, ⇋, ⇒ |
| `<=`, `>=`, `!=` | ≤, ≥, ≠ |

A caret or an underscore takes a group in brackets or braces, or else a number
or a single letter with no letter or digit after it, so `is_set` and `e^xy`
stay as they are, while `e^(xy)` gives eˣʸ. A caret also takes a closing
charge sign, or a run of them, before the end of the text or of a line, a tab,
a closing quote, an operator, a state, lowered in braces or not, a comma, a
semicolon, a middle dot, a closing bracket, a slash or the bar of a cell set
apart by spaces that a capital follows, or the point of a hydrate, as in
`Cu^2+(s)`, `[Cu^2+]`, `Ca^++`, `Cu^2+/Cu`, `Cu^2+ | Cu` or `Cu^2+.nH2O`,
while the sign of `10^3+/-5` stays as it is. An underscore takes none: `NO_3-`
gives NO₃-, and NO₃⁻ in a chemistry set. A state lowered in braces is the
state, as in `\ce`: `H2O_{(l)}` and `H2O_{ (l) }` give H2O(l). Unicode has no
superscript or subscript form of some letters, such as q, and of signs such as
`/` or a decimal point: those stay as typed, `x^q`, `x^(1/2)` or `x^1.5`,
which the grading reads just as well. The title and the description are never
changed, and neither is a LaTeX document pasted in the bulk box, which is read
as LaTeX.

### LaTeX

LaTeX between dollars is typeset wherever the card is shown: `$\frac{1}{2}$`,
`$\sqrt{b^2-4ac}$`, `$\int_0^1 x^2\,dx$`, `$x \in \mathbb{R}$`. A side may
mix text and LaTeX, as in `aire du disque : $\pi r^2$`, and double dollars
set a formula apart, larger. Chemistry is written as mhchem writes it, in
`\ce{}`: `$\ce{SO4^2-}$`, `$\ce{CuSO4.5H2O}$` and
`$\ce{N2 + 3H2 <=> 2NH3}$`. In the editor a preview of each field holding
LaTeX shows under it as it is typed, and the keyboard notation above leaves
what sits between dollars alone.

As in Pandoc, an opening dollar has no space after it and a closing dollar
no space before it nor a digit after it, so `5 $ et 10 $` and `$5 et $10`
stay text. `\$` is a dollar sign, at the start of a formula too: `$\$x$`
is the formula `\$x`.

The drawing is done by KaTeX 0.19.0 with its mhchem extension, MIT
licensed, which lives in `vendor/katex` with its fonts. The site fetches it
from there the first time a card holds LaTeX, and never from anywhere else.
Until it has arrived, or if it cannot be loaded, each formula shows written
on one line. After such a failure, a formula shown five seconds later or more
tries again. A mistake in the LaTeX shows in red rather than breaking the
card. Commands that could reach a link, a picture or the page, such as
`\href` or `\includegraphics`, are refused.

### Chemistry

"Formule chimique", above the cards, adds a formula where the cursor was in a
card's field or in a cell of its tables. It takes the formula typed as mhchem
reads it, `H2SO4`, `Fe^3+`, `CuSO4.5H2O` or `2H2 + O2 -> 2H2O`, in the
keyboard notation above, `H_2O`, already written, `H₂SO₄` or the nuclide
`¹⁴₆C`, or pasted in LaTeX, `\ce{…}`, `$H_2SO_4$` or `\mathrm{SO_4^{2-}}`,
between dollars or not, and shows it under the field before it goes in. It
goes in as text, `H₂SO₄`, or as LaTeX, `$\ce{H2SO4}$`, as chosen; a formula
that text cannot write, such as an arrow carrying a condition, `->[\Delta]`,
goes in as LaTeX, and so does a `\chemfig` molecule. A per cent sign or an
ampersand goes in as itself, `\%` or `\&` in LaTeX, and a formula whose braces
do not close is refused, with a message that says so. The formula is set apart
from the text around it by a space.

"Jeu de chimie", among the settings of a set, writes the formulas of its cards
with their indices and charges once a field is left, as mhchem would draw
them: `H2SO4` becomes `H₂SO₄`, `(NH4)2SO4` becomes `(NH₄)₂SO₄`, `CuSO4.5H2O`
becomes `CuSO₄·5H₂O`, `CuSO4.nH2O` becomes `CuSO₄·nH₂O`, `NH3.H2O` becomes
`NH₃·H₂O`, `CuSO4*5H2O` becomes `CuSO₄·5H₂O` too, `CuSO4(s).5H2O` becomes
`CuSO₄(s)·5H₂O`, `N3^-.nH2O` becomes `N₃⁻·nH₂O`, `Fe^{3}+` becomes `Fe³⁺`,
`Fe^{3+}.6H2O` becomes `Fe³⁺·6H₂O`, `HC#CH` becomes `HC≡CH`, `2e-` becomes
`2e⁻` and `Na+ + Cl-` becomes `Na⁺ + Cl⁻`. As in `\ce{}`, the digits after an
element are its index, so `Mg2+` gives `Mg₂⁺` and the magnesium ion is written
`Mg^2+`. Every word made of capitals, each with at most one small letter after
it, brackets and digits, that holds a digit after a letter or a bracket, a
charge or a triple bond `#` changes this way, and so does the electron `e-`,
`B12` included, which is why the setting belongs to a set and is off by
default. A formula typed as it was written stays right, `CuSO4.5H2O` and
`CuCl2.2KCl` for `CuSO₄·5H₂O` and `CuCl₂·2KCl`, `CaSO4.1/2H2O` for
`CaSO₄·½H₂O` and `OH^-.2H^+` for `OH⁻·2H⁺`. A card that then holds an index or
a charge is graded as one formula, words included, so a word beside it can no
longer be left out, unless it is a precision in brackets at the end, as
described under grading. LaTeX between dollars, the title and the description
are left alone. The setting travels in backups and share links.

A molecule is drawn from chemfig code between dollars, as in
`$\chemfig{H-C(-[2]H)(-[6]H)-H}$`, with the geometry the chemfig manual
gives: single, double and triple bonds `-`, `=` and `~`, Cram bonds `<`,
`>`, `<:`, `>:`, `<|` and `>|`, double bonds shifted with `=^` and `=_`,
angles `[1]` in steps of 45°, `[:30]` absolute and `[::60]` relative, a
length coefficient and the departure and arrival atoms of a bond, default
values at the start of a molecule or a branch, branches in brackets,
rings `*6(…)`, fused rings and rings with a circle `**6(…)`, hooks `?` that
join distant atoms, `draw=none` for a bond left undrawn, and the
`angle increment` option. Groups of atoms are cut into atoms as chemfig
cuts them, `|` included, and may hold indices, charges, `\oplus`,
`\ominus`, Greek letters and `\phantom`, which keeps its room but is
drawn and read as nothing, in a formula too. The drawing is an SVG in the
colour of the text, sized with it and shrunk to fit a narrow side, and needs
no KaTeX. Code chemfig has but this does not, such as `\charge`, `\lewis`,
`\chemabove`, submolecules with `!` or `\setchemfig`, shows in red, as a
LaTeX mistake does; `@{name}` marks and the bond offsets `#(…)` are read and
ignored. A molecule fills its pair of dollars alone. A molecule of more than
400 atoms, 32 branches or rings one inside the other or 4000 characters is
refused, and so is a bond more than five times its usual length or a ring of
fewer than 3 or more than 20 sides.

### Tables

A side of a card, or its hint, may hold a table, written as in Markdown:
one row per line between pipes, and under the first row a line of dashes
that makes it the header.

    | Singulier | Pluriel  |
    | :-------- | :------: |
    | cheval    | chevaux  |
    | travail   | travaux  |

Colons in the dashes align a column, `:--` to the left, `:-:` in the centre
and `--:` to the right. Cells may hold LaTeX, and `\|` writes a pipe inside
a cell, in its LaTeX too, as in `$\|x\|$` for an absolute value. A row
with too few cells gets empty ones and one with too many loses the extra
ones, as on GitHub, and a header left empty does not show. Grading and
read aloud take a table cell after cell, row by row.

Nobody has to type the pipes. In the editor every table of a field shows
under it as a grid: type in its cells, where Enter goes down a row and adds
one under the last, and use its buttons to add a row or a column, delete
one, align a column or delete the table. The field keeps the Markdown,
which the grid writes again at every change, and text typed in the field
redraws the grid, so either can be used. Symbols and the keyboard notation
work in a cell as in the field. "Insérer un tableau", above the cards,
writes an empty table of the chosen number of columns and rows where the
cursor was in a card's field and puts the cursor in the first cell of its
grid.

### Bold and italic

A word or a passage of a card is set in bold between two stars and in italic
between one, as in Markdown: `**gras**`, `*italique*`, and
`**gras et *italique***` for italic inside bold. "Gras" and "Italique",
above the cards in the editor, put the stars around what is selected in a
card's field or in a cell of its tables, and take them off the same way;
Ctrl+B and Ctrl+I do the same, and with nothing selected the cursor waits
between the stars. The preview under the field shows the result. Where the
text around is already heavy, as a term in a list, a prompt or the face of
a flashcard, bold also takes the accent colour, since many fonts have no
weight above bold to tell it apart.

The stars hug the text they mark and stand apart from what is around: the
opening ones come first or after a space, an opening bracket or quote or an
apostrophe, the closing ones last or before a space or a closing sign. A star
that multiplies is then never taken for one, as in `2*x*y`, `a * b` or
`(a)*(b)*(c)`. A bold run holds no pair of stars of its own, so `**a**b**c**`
is not bold. `\*` writes a star, and what sits between dollars is left to
LaTeX. Grading, read aloud and the comparison of prompts ignore bold and
italic: `chat` is right for `**chat**`. The title and the description of a set
are plain text.

### Pictures

A card side can hold a picture, with or without text. The "Image" button
under each side picks one, and a picture pasted into a side's field, or
dropped on the side, lands there too. Pictures are shrunk to 800 pixels on
their longest side before they are kept, and one still over 2 MB is refused.
They live in the browser's IndexedDB, apart from the cards, so they leave the
room localStorage has for the rest. Saving a set waits for a picture still
being shrunk, so its card is never kept without it. When the browser fails to
open that store, the next picture tries again.

An SVG can hold a script, which runs when the picture is opened on its own.
It is handed to the page as a data URL, so such a script belongs to no site
and cannot read the sets.

A side may be a picture alone, such as a photo of a dog with `de hond` as the
answer. Answers are always typed or picked as text, so a quiz, test, Apprendre
or Écrire question asks toward the side that has text, whatever direction was
chosen, and a card with pictures on both sides and no text only appears in
flashcards, review and Associer. Quiz, Test, Apprendre and Écrire count the
cards that have text: a set without enough of them shows the mode greyed
out with the reason, and a set with none gets a message rather than an
empty round. Read aloud skips a side that is only a
picture, and screen readers announce it as an image: put a few words next to
the picture when what it shows matters.

Pictures no card or labelled picture uses any more are let go at start-up
once they are a day old, so a draft still open elsewhere keeps its own.
"Tout effacer" removes them all.

### Labelled pictures

A set can also hold pictures whose labels are to be found, such as a plant
and its parts, with or without cards. "Ajouter une image légendée", under
the cards in the editor, adds one; then a drag over each label draws a
zone, and the text the zone hides is typed in the numbered list under the
picture, where the bin deletes a zone. A click on a zone goes to its text.
Nothing is read from the picture: the labels are the ones you type. A
picture may have a title, and a set saves only once every zone has its text
and every picture at least one zone. Zones are kept as fractions of the
picture, so they stay in place at any size, and the picture follows the
same rules as card pictures: shrunk to 800 pixels, kept in IndexedDB, in
the JSON backup but not in share links or CSV.

Légendes, on the set's page, covers each zone with a field. Enter moves to
the next zone, and "Vérifier" grades every field as a written answer, with
the same allowances for accents, typos and articles, then lists each zone
with what was expected where it was not exactly right. An almost right label
counts as found. The round goes through every picture of the set and ends on
the share of labels found. It is kept in the session history but leaves the
review schedule alone, since labels have no boxes of their own.

### Grading written answers

Answers are compared after case folding and punctuation stripping, French
quotes, dashes and hyphens included, with spaces ignored: `leau` matches
`l'eau` and `pays bas` matches `Pays-Bas`. A minus sign `−` reads as the hyphen
it looks like, so `Cl-·Fe` is right for `Cl−·Fe`, while one that opens a
number stays a minus, as in `−5`. A raised minus `⁻` typed in a text answer
reads as a hyphen too, so `ion chlorure Cl⁻` is right for `ion chlorure Cl-`,
but not the minus of an exponent, which counts: `xe^-x` and `xe⁻ˣ` are wrong
for `xeˣ`. The ligatures œ, æ and ß always
match oe, ae and ss, so `coeur` is right for `cœur`. Symbols that carry
meaning, such as `#`, `/` or `%`, are kept, and an answer made only of
punctuation, such as `?`, is compared exactly as typed.

The signs of other scripts read as the ones they stand for: `你好` is right for
`你好！`, `كيف حالك` for `كيف حالك؟`, and `１２`, typed full width, for `12`. A
`、` or `،` parts the items of a list as a comma does, a `；` or `؛` parts two
answers as a semicolon does, and full-width brackets hold a precision that may
be left out, so `犬` is right for `犬（いぬ）`. An answer made only of such signs
is compared exactly as typed too.

Numbers keep their meaning. A point, comma or colon between digits still
separates them, so `314` is wrong for `3,14` while `3.14` and `3 14` are
right; a space before a group of three digits only groups them, so `1000`
matches `1 000`; a minus sign in front of a number counts, so `5` is wrong
for `-5`, and so does one that opens the answer before a letter, for a card
made of single letters and functions, so `-sin x` is wrong for `sin x`,
while `-ment` and `-l'eau` are right for `ment` and `l'eau`; a point or a
comma that starts a number stands for `0.`, so `0.5` is
right for `.5`, `(0.5)` for `(.5)` and `x = ,5` for `x = 0,5`, while `5` is
not, though in a formula a comma after a sign parts two formulas, so
`OH^-.2H^+` is wrong for `OH⁻, 2H⁺`; and a number gets no typo allowance,
since one digit more or less
makes another number: `0,01` is wrong for `0,001`. The same holds for the
numbers of a longer answer: `14 juilet 1789` is "presque" for
`14 juillet 1789`, `14 juillet 1790` is wrong.

Formulas are graded as formulas. An answer that holds an operator or a maths
sign, such as `+`, `=`, `×`, `^`, `√`, `≤`, `²` or the prime `′`, a factorial
such as `5!`, or that is built only from single letters, digits, operators and
primes, such as `x-y`, `f(x)` or `u'/u`, a function name such as `sin`, `cos`,
`ln` or `exp` counting as one letter, glued after a number or a letter too, as
in `2ln(x)` or `xln(x)`, but not before a digit, as in `log2(n)`, keeps its
brackets, minus signs and primes: `2x+1` is wrong for `2(x+1)`, `xy` is wrong
for `x-y`, `sin(x)` is wrong for `-sin(x)` and `u/u` is wrong for `u'/u`. Only
case, spaces and a decimal comma are overlooked, and there is no typo
allowance, since one sign more or less makes another formula, nor for a
formula of `\ce` or a quantity of `\pu` alone on its card, so `100 Pa` is
wrong for `$\pu{100 kPa}$` and `NaCO` for `$\ce{NaClO}$`. A point after a
number that has its decimal mark already is a times sign, as French writes it:
`6,02.10^23` is right for `6,02·10²³`. A star that ends a term is part of it,
as in `ℕ*` or `z* + 1`, so `N` is wrong for `ℕ*`, while `N*` and `N^*` are
right. A point that ends the answer as it ends a sentence is overlooked, so
`Cl-` is right for `Cl⁻.`, while an ellipsis counts. An index or a charge
makes the whole answer a formula, words included: `eau / H2O` is right for
`eau / H₂O`, while `eau` or `H2O` alone is wrong, and `acide H2SO4` is right
for `acide H₂SO₄`. The accents of its words are forgiven as in text, and its
ligatures typed, so `acide ethanoique CH3COOH` is right for
`acide éthanoïque CH₃COOH`, `Na^+ et ethanoate` for `Na+ et éthanoate` and
`oeuf H2O` for `œuf H₂O`, and a precision in brackets at its end may be left
out when it is words, commas included, or the formula of the words before it:
`H2O` is right for `H₂O (eau)` and `acide sulfurique` for
`acide sulfurique (H₂SO₄)`, while `eau` is wrong for both. Its words may hold
the numeral of a charge, as `Fe^3+` is right for `Fe³⁺ (ion fer(III))`.
Superscript letters such as `ˣ` or `ᵐ` count as maths signs too, as in `eˣ`,
`2ⁿ` or `eⁱᵗ`, unless a word sits beside them, as in `XIXᵉ siècle`, or they
end an abbreviation: two or more of them, or a lone `ᵉ`, after a digit or a
capital, as in `1ᵉʳ`, `2ᵉ`, `2ⁿᵈ` or `Mᵐᵉ`. In text they count as their plain
letters, so `1er` is right for `1ᵉʳ` and `Mlle` for `Mˡˡᵉ`, as `Ksp`, `K_sp`
or `K_{sp}` is for `Kₛₚ`, and a lowered digit as a digit, so `H₂O` is right
for a card written `H2O`, as one of a chemistry set is until its fields are
edited. The underscore of an index and the caret of an exponent may be left
out in text, so `V_max`, `Vmax` and `V_{max}` are all right for one another,
as `snakecase` is for `snake_case`, and `xe^x` is right for `xeˣ`, but not
between two digits, so `2^10` is wrong for `210`.

Signs a keyboard lacks are typed the usual way: `x^2` for `x²`, `H2O` or
`H_2O` for `H₂O`, `x_n` for `xₙ`, `*` for `×` or `·`, `/` for `÷`, `<=`, `>=`
and `!=` for `≤`, `≥` and `≠`, the first two also for the slanted `⩽` and `⩾`,
`+-` for `±`, `~=` for `≈`, `->`, `=>`, `<->` and `<=>` for `→`, `⇒`, `↔` and
`⇌` or `⇔`, `<-->` and `<<=>` for `⇄` and `⇋`, `<=>>` as `\ce` has it for `⇌`
too, `<-` for `←`, `#` for the triple bond `≡`, `^` and `v` for the gas and
precipitate arrows `↑` and `↓`, as in `CO2 ^` and `AgCl v`, `sqrt2` or
`sqrt(2)` for `√2`, `1/2` for `½`, as `2 1/3` for `2⅓`, `...` for `…` or `⋯`,
`||` for `‖` or `∥`, `inf` or `infinity` for `∞`, `int`, `sum`, `prod`,
`partial`, `nabla`, `oplus` and `ominus` for `∫`, `∑`, `∏`, `∂`, `∇`, `⊕` and
`⊖`, `in` for `∈`, `R` for `ℝ` and the like, within a formula as in `x in R`
for `x ∈ ℝ`, and `pi`, `alpha`, `theta` and the other Greek letters by name.
The dot operator `⋅`, which KaTeX draws for mhchem, and the bullet `∙` are the
point `·`. The micro sign `µ` of a keyboard is the letter `μ`, so `5 µmol` and
`5 mumol` are both right for `5 μmol`. In a formula, a star between anything
but two digits may be left out, so `2*x+1` is `2x+1`, and so may a point
before a letter, so `mol.L^-1` is `mol·L⁻¹`, `J.mol^-1.K^-1` is `J·mol⁻¹·K⁻¹`
and `NH3.H2O` is `NH₃·H₂O`. After a function name the brackets around a single
term may be left out too, so `sin x` is `sin(x)` and `log_2 x` is `log₂(x)`, a
base staying apart from the argument, so `log(2x)` is not, and a straight
quote `'`, or a curly one `’`, stands for the prime `′`. An exponent is typed
after a caret, letters included, `e^x` for `eˣ`, and an index after an
underscore, `x_1` or `x1` for `x₁`, the two in either order on one base, so
`x^2_1`, `x²_1` and `x²₁` are right for `x₁²` and not for `x²¹`, as `v^2_max`
is for `v²ₘₐₓ`, while a charge keeps its state after it. One with a sign
inside goes in brackets: `x^(n-1)` is right for `xⁿ⁻¹`, `x^n-1` is not, and
`u_(n+1)` is right for `uₙ₊₁`. A sign that comes first needs none: `10^-3` and
`10^(-3)` are both right for `10⁻³`.

A sign at the end of a chemical formula is its charge when nothing or another
operator follows it, or a state, `(aq)` always and `(s)`, `(l)` or `(g)` after
a letter or a bracket and its index, also `Cr_2O_7^2-(s)` or `NH₄+(l)`:
`Na+ + Cl- -> NaCl` is right for `Na⁺ + Cl⁻ → NaCl`, `SO4^2-` for `SO₄²⁻`,
`Cu^2+(aq)` for `Cu²⁺(aq)` and `Na^(+).5H2O` for `Na⁺.5H₂O`. A card that is a
formula alone ending on a minus, as `Cl-` or `NO3-`, is graded as a formula
too, so `Cl⁻` is right for it and `Cl` is not, as `Cl-` is not right for a
card `Cl`. So each ion of a list or a text keeps its minus: `F, Cl` is wrong
for `F-, Cl-` and `F et Cl` for `F- et Cl-`, and so are `CH3COOH/CH3COO` for
`CH3COOH/CH3COO-` and `chlorure (Cl)` for `chlorure (Cl-)`, punctuation around
an ion leaving it one, while `Cl-` is right for `Cl-.` or `(Cl-)`. Nor may an
answer type more ions than the card has minuses: `F-, Cl-` is wrong for
`F, Cl`, as `Cl-` is for `Cl`, and so are `F^-, Cl^{-}`, a minus after a caret
being the same minus, so `F^- et Cl^-` is right for `F- et Cl-`. The minus may
be typed `−`, `–` or `⁻` as well: `F– et Cl⁻` is right for `F- et Cl-`, and
apart from its ion too, so `Cl -` is wrong for `Cl` as `Cl-` is. A hyphen
inside a word stands for no ion's minus, so `Cl : anion mono-atomique` is
wrong for `Cl- : anion mono-atomique`, and one typed with a space after it is
that hyphen still, so `X- ray` is right for `X-ray`, while the minus of an ion
of the card glued to the next word stays its minus, case aside, so `cl-et f-`
is right for `Cl- et F-`. A minus before `>` is a charge too, as in
`F- > Cl-`, unless it touches the `>` or has a space on both sides, as in
`x - > 0`, an arrow. A charge of more than one needs its caret, since `Fe3+`
could be read as an index: `Fe^3+` is right for `Fe³⁺`, and so is `Fe^{3}+` or
`Fe^(3)+`, as `OH^{-}` is for `OH⁻` and `M^n+` for `Mⁿ⁺`. Where a chemistry
set raised a sign that a typed one would not read as a charge, before anything
but the end, an operator, a state or another raised sign, the answer may be
typed as it was written, all of it or part of it, a charge with its caret or
without it: `Na+ et Cl-`, `Na⁺ et Cl-` and `Na^+ et Cl-` are right for
`Na⁺ et Cl⁻`, `(Na+) et (Cl^-)` for `(Na⁺) et (Cl⁻)`, `CuSO4.5H2O` for
`CuSO₄·5H₂O` and `CuSO4.nH2O` for `CuSO₄·nH₂O`. So is a charge with its caret
among words for one written without it, either way: `Na^+ et Cl^-` is right
for `Na+ et Cl-`, and so are `Na^{+} et Cl^{-}` and, after an index,
`NO_3^- et Na^+` for `NO3- et Na+`, a space before the sign after it aside, as
`Ag^+ / Ag` is for `Ag+ / Ag`, and so is one before the bar of a cell, as
`Ag^+ | Ag` is for `Ag+ | Ag`. The point of a hydrate may be typed as a point
or a star on a card of text too, as `CuSO4·5H2O`, for which `CuSO4.5H2O` and
`CuSO4*5H2O` are right, or `Ni(NO3)2·6H2O`, for which `Ni(NO3)2.6H2O` is, and
after a charge, as `Fe^3+.6H2O` is right for `Fe³⁺·6H₂O`, the point ending the
charge and its count no decimal, so `Fe^3 + 0.6H2O` is wrong. Arrows and the
signs of sets and logic, such as `∈` or `∪`, make a formula only when no word
sits in the answer, so `x → 0` is a formula and `cheval → chevaux` is text,
for which `cheval -> chevaux` is right as well. A colon may sit in a formula,
and so may the semicolon of an interval: `f : R -> R` is right for `f : ℝ → ℝ`
and `x in [0;1]` for `x ∈ [0 ; 1]`, while `x ∈ ]0 ; 1[` is wrong for it.
Between brackets or braces the semicolon reads as a comma, so `x ∈ [0, 1]` is
right as well, and an interval or a set of numbers alone is a formula too, so
`0` and `]0 ; 1[` are wrong for `[0 ; 1]`, with doubled brackets or a fraction
as bound as well, as in `[[1 ; 10]]`, `⟦1 ; 10⟧` or `[0 ; 1/2]`, and so is a
union of them. A bound that starts with its point gets its zero, so `[0 ; .5]`
is right for `[0 ; 0,5]`. A semicolon elsewhere parts two answers in text, as
in `x-1 ; 1-x`, while a card that holds a sign such as `+` or `=` is one
formula, graded whole: `x = 2` alone is wrong for `x = 2 ; x = -2`.

Between single letters, a slash with a space beside it and a bracket after a
space mean what they mean in text: `y / e` lists two answers and `α (Α)`
ends on an optional precision, so `y` and `α` are right. `u/v` and `f(x)`
are formulas, and so is anything that holds another operator, such as
`a - b / c`: write a division of single letters without spaces.

LaTeX is graded as it reads on one line, so the answer is typed the way the
rest of a formula is. `\frac{a}{b}` reads `a/b`, in brackets when a power or
an index follows it, as `$\frac{a}{b}^2$` reads `(a/b)²`, and so do a group
that holds a power or a fraction, as `${x^2}^3$` reads `(x²)³`, and a root of
another index, as `$\sqrt[3]{x}^2$` reads `(x^(1/3))²`, or a number or a slash
before it, as `$2\frac{1}{x}$` reads `2(1/x)` and not `21/x`, and
`$x/\frac{1}{2}$` reads `x/(1/2)`, while a fraction of whole numbers below one
after a whole number reads as its figures, as in a mixed number, so
`$2\frac{1}{3}$` reads `21/3` as `2⅓` does and `$3\,\frac{1}{2}$` reads
`3 1/2`, other spaces counting for nothing in math as in TeX, so `$1 / 2$`
reads `1/2`, a division and not two answers, while `\text{…}` keeps its
spaces, with brackets around a side that holds more than one term, so
`(x+1)/2` is right for `$\frac{x+1}{2}$` and `x+1/2` is not, and around a
denominator in which a root or a sum in brackets follows a term, so `1/(2√x)`
is right for `$\frac{1}{2\sqrt{x}}$` and `1/2√x` is not, as `1/(x(x^2+1))` and
`1/(2!(n-2)!)` are, a function called on a sum being one term, so `1/ln(1+x)`
is right for `$\frac{1}{\ln(1+x)}$` as `1/(ln(1+x))` is, while `x^2/2` is
right for `$\frac{x^2}{2}$`, `[A]/[B]` for `$\frac{[A]}{[B]}$` and `ln(x)/x`
or `(ln x)/x` for `$\frac{\ln x}{x}$`, a function and its argument being one
term, while two of them are not, so `1/sin x cos x` is wrong for
`$\frac{1}{\sin x \cos x}$`. Brackets around a call and a term after it stay
in a denominator, so `1/(sin(2)x)` is wrong for `1/sin(2x)`. Brackets that
change nothing may be typed too: around a numerator with no sum, a sign before
it aside, so `(x^2)/2` is right for `$\frac{x^2}{2}$` and `-1/x^2` for
`$\frac{-1}{x^2}$`, and around a denominator of a single factor, a letter, a
number or an absolute value with its powers, indices or factorial, or a letter
and its argument, so `1/(x^2)`, `1/(|x+1|)` and `1/(f(x))` are right for
`$\frac{1}{x^2}$`, `$\frac{1}{|x+1|}$` and `$\frac{1}{f(x)}$`, while brackets
around a product stay, so `1/(2x)` is wrong for the text `1/2x`. A fraction
may be typed with brackets that show how it groups too, around a denominator
of several factors or around the fraction beside a term, so `1/(2x)` is right
for `$\frac{1}{2x}$`, `h/(2π)` for `$\frac{h}{2\pi}$` and `(1/2)x` for
`$\frac{1}{2}x$`, while `1/2x`, which a calculator reads as `(1/2)x` and a
hand often writes for `1/(2x)`, stays right for both. A function is set apart
from what it follows, as TeX sets it, so `$x\ln x - x$` reads `x ln x - x`, a
formula in which `-x ln x - x` is wrong. A command that reads as a letter, or
as `∂` or `∇`, takes the letter after it, the space between them aside, as in
TeX: `$\frac{\Delta x}{\Delta t}$` reads `Δx/Δt`, `$\pi r^2$` reads `πr²` and
`$\frac{\partial f}{\partial x}$` reads `∂f/∂x`. Two Greek letters keep the
space between them, so that `$\alpha \pi/2$` reads `α π/2`, a formula in which
`alpha pi/2` is right. `\sqrt{x}` reads `√x`, which `sqrt x` matches, its
content in brackets unless it is letters and digits, as `\sqrt{x^2}` reads
`√(x²)`, and a root of another index, as in `\sqrt[3]{x}`, reads `x^(1/3)`, as
`\sqrt[3]{x^2}` reads `(x²)^(1/3)`. Exponents and indices read as above,
`$u_{n+1}$` as `uₙ₊₁`, an index after a power before it, as KaTeX draws them,
so `$x^2_1$` reads `x₁²` while `$Cu^{2+}_{(aq)}$` keeps its state after its
charge, and the commands as the signs they stand for, `\alpha` as `α`, `\leq`
or `\leqslant` as `≤`, `\|` or `\Vert` as `‖`, `\longrightarrow` as `→`,
`\mathbb{R}` as `ℝ`, `\binom{n}{k}` as `C(n, k)`, old font switches as
nothing, as `{\rm d}x` reads `dx`, `^\circ` as `°`, a charge `^\oplus` as `⊕`,
`^{\prime}` as `′`, a star after a caret as a star, so `$\mathbb{N}^*$` reads
`ℕ*`, and an arrow with its condition as in `\ce`, `\xrightarrow{\Delta}` as
`→[Δ]`. In `\ce{}` the digits after an element or a bracket are its index and
a final sign is the charge, as mhchem draws them: `$\ce{Fe3+}$` reads `Fe₃⁺`,
so write `$\ce{Fe^3+}$` for the iron ion. A sign before the digits makes them
the index too, after an element or a bracket with none, as `$\ce{Fe+3}$` and
`$\ce{Fe^+3}$` read `Fe₃⁺`, while after an index they stay on the line, as
`$\ce{CO3^-2}$` reads `CO₃⁻2` and `$\ce{S_n^-2}$` reads `Sₙ⁻2`. An index in
braces is its digits, so `$\ce{NO_{3}-/NO}$` reads `NO₃⁻/NO`, a sign after any
index in braces is the charge, as `$\ce{C_nH_{2n+1}-}$` reads `CₙH₂ₙ₊₁⁻`, and
a decimal one is lowered with its point, as `$\ce{Na_{0.5}CoO2}$` reads
`Na₀.₅CoO₂`. A radical dot in braces is the dot, as `$\ce{O2^{.-}}$` reads
`O₂·-` as `$\ce{O2^.-}$` does, and spaces just inside the braces of an index
or an exponent count for nothing, as `$\ce{NO_{ 3 }-}$` reads `NO₃⁻`. A state,
`(aq)`, `(s)`, `(l)` or `(g)`, may follow the charge: `$\ce{Cu^2+(aq)}$` reads
`Cu²⁺(aq)`, and so does `$\ce{Cu^{2+}_{(aq)}}$`, its state lowered. So may a
slash, a comma, a semicolon, a bar or a closing bracket, as mhchem draws them:
`$\ce{Cu^2+/Cu}$` reads `Cu²⁺/Cu` and `$\ce{[H+]}$` `[H⁺]`, but a minus before
a round bracket is a bond, as in `$\ce{(OH-)}$`, and a sign after a number
alone stays on the line, as in `$\ce{Fe(2+)}$`. A plus before a letter is a
charge too, as mhchem draws it: `$\ce{Na+Cl-}$` reads `Na⁺Cl⁻`, so a reaction
needs its spaces, as in `$\ce{2H2 + O2}$`. A charge after its caret is raised
before a formula too, as `$\ce{Ca^2+(OH)2}$` reads `Ca²⁺(OH)₂`. A run of signs
is one charge, as mhchem draws it: `$\ce{Ca++}$` and `$\ce{Ca^++}$` read
`Ca⁺⁺` and `$\ce{O^--}$` reads `O⁻⁻`, while minuses that no caret raises stay
on the line, as in `$\ce{O--}$`, and so does the last of them before an arrow
or a hydrate, as `$\ce{Cl^--->Cl}$` reads `Cl⁻−→Cl`. `Ca++`, `Ca^++` and
`Ca⁺⁺` are all right for `Ca⁺⁺`. An arrow needs none: `$\ce{Na+->Na}$` reads
`Na⁺→Na` and `$\ce{A<-B}$` reads `A←B`, though a minus that no caret raises is
a bond before it, as in `$\ce{Cl-->Cl}$`, which reads `Cl−→Cl`. A minus that
no caret raises is a bond before the point of a hydrate, so `$\ce{NO3-*5H2O}$`
reads `NO₃−·5H₂O`, and before a point and a number the point stays one, as
`$\ce{X^2-.5H2O}$` reads `X²⁻.5H₂O`, as mhchem draws them. `\bond{=}` and the
other bonds read as their signs, and `\%`, `\&`, a spacing command such as
`\,` or a tilde as LaTeX reads them, so `$\ce{H2O2 30\%}$` reads `H₂O₂ 30%`
and `$\ce{H2O~(l)}$` reads `H₂O (l)`. `(^)` and `(v)` set apart are a gas and
a precipitate, as `^` and `v` are, `(^)` closing a formula keeps its brackets,
as in `$\ce{CO2(^)}$`, read `CO₂(↑)`, and a card that is a `\ce` formula or a
`\pu` quantity alone, between single or double dollars, is right typed as its
source too, its commands typed as their signs or not, a spacing as a space:
`1 μm-1` and `1 \mu m-1` are right for `$\pu{1 \mu m-1}$`, and `1 mol Ω-1` for
`$\pu{1 mol\,\Omega-1}$`. A quantity is right typed as `\pu` reads it as well,
its notations mixed, so `6.02e23 mol^-1` and `6.02*10^23 mol-1` are right for
`$\pu{6.02e23 mol-1}$`. The condition over an arrow is read too, so
`$\ce{A ->[\Delta] B}$` reads `A →[Δ] B` and `->[\text{T = 300 K}]` reads
`→[T = 300 K]`. A command elsewhere stands for its sign, as in
`$\ce{^4_2\alpha}$`, read `⁴₂α`, an empty group is nothing, as in
`$\ce{{}^{14}C}$`, read `¹⁴C`, and another group is written as it stands, as
mhchem does. A point between digits, or before them, at the start of a formula
is a decimal point: `$\ce{0.5 O2}$` reads `0.5 O₂`, `$\ce{.5O2}$` `.5O₂` and
`$\ce{CaSO4.0.5H2O}$` `CaSO₄·0.5H₂O`, and so is one whose digits are no index,
as in `$\ce{x=0.5}$`, while digits after a charge sign are, as
`$\ce{Fe+3.5H2O}$` reads `Fe₃⁺·5H₂O`. A nuclide starts with its numbers,
braced or not: `$\ce{^14_6C}$` reads `¹⁴₆C`, for which `^14_6C`, `_6^14C` and
`₆¹⁴C` are all right, whichever order the card writes its numbers in, and so
are `¹⁴6C` and `^(14)6C`, its atomic number on the line. `^146C` and `^14 6C`
are not, as their numbers could be cut anywhere, and the editor leaves
`^14 6C` as typed rather than raise it into one. A quantity in `\pu{}` reads
as mhchem draws it, its exponent as a power of ten and the signed number after
a unit as its power: `$\pu{1.2e3 kJ}$` reads `1.2·10³ kJ`,
`$\pu{1.2x10^3 kJ}$` and `$\pu{1.2E3 kJ}$` read `1.2×10³ kJ`, `$\pu{1.0e+3}$`
reads `1.0·10⁺³`, `$\pu{1.2+-0.1 m}$` and `$\pu{1.2+/-0.1 m}$` read
`1.2±0.1 m`, as `$\pu{+-0.1 m}$` reads `±0.1 m`, and
`$\pu{8.314 J K-1 mol-1}$` reads `8.314 J K⁻¹ mol⁻¹`. A point or a star
between units is their product: `$\pu{m.s-2}$` reads `m·s⁻²`, as do `m . s-2`
and `m*s-2`, a percent being a unit, so `$\pu{0.4 \%.K-1}$` reads `0.4 %·K⁻¹`,
and a double slash is a fraction, read on one line: `$\pu{123 kJ//mol}$` reads
`123 kJ/mol`, with brackets around a denominator of several units, as
`$\pu{4.18 J//g.K}$` reads `4.18 J/(g·K)`. Its commands read as in LaTeX:
`$\pu{1 \mu mol}$` reads `1 μmol`, `$\pu{25 ^\circ C}$` reads `25 °C`,
`$\pu{1.5 \AA}$` reads `1.5 Å` and a tilde is a space, as `$\pu{1~m}$` reads
`1 m`. As mhchem draws it, a number after a command is no power, as
`$\pu{1 \Omega-1}$` reads `1 Ω-1`, and a point after it is a product, as
`$\pu{1 \Omega-1.m-1}$` reads `1 Ω-1·m⁻¹`, unless a unit, a group or a spacing
comes right before the command, as `$\pu{1 k\Omega-1}$` and
`$\pu{1 mol\,\Omega-1}$` read `1 kΩ⁻¹` and `1 mol Ω⁻¹`, and so does `\%`, as
`$\pu{1 mol\,\%-1}$` reads `1 mol %⁻¹`, or the command takes a group, as
`$\pu{1 \mathrm{m}2}$` reads `1 m²`. A group in braces reads as what it holds,
as `$\pu{{n} mol}$` reads `n mol`, and an empty one as a space, as
`$\pu{1.5{}e3 m}$` reads `1.5 e³ m`. An `e3` that opens the quantity is a
power of ten, as `$\pu{e3 g}$` reads `10³ g`, and so is one that opens a side
of a fraction, after the number and a space or after the slash, as mhchem
reads each side again: `$\pu{1.2 e3 g/L}$` reads `1.2 10³ g/L`, a product, for
which `1.2·10^3 g/L` is right and `1.210^3 g/L` is not, while
`$\pu{1.2 e3 g}$` reads `1.2 e³ g`. An answer may also be typed in LaTeX, with
or without its dollars: `\frac{1}{2}` is right for `1/2` and `\{1,2\}` for
`$\{1,2\}$`, while a backslash that the card writes as it stands, as in `A\B`,
is right typed as it stands too.

A molecule drawn with `\chemfig` is read, graded and read aloud as its
molecular formula, in Hill order: carbon, then hydrogen, then the other
elements alphabetically, or all of them alphabetically when there is no
carbon, so `$\chemfig{H-Cl}$` reads `ClH`. A count after a dot counts what
follows it that many times, a point after an element or its index being one
too, so `$\chemfig{CuSO_4\cdot5H_2O}$` and `$\chemfig{CuSO_4.5H_2O}$` read
`CuH₁₀O₉S`, and a molecule with a count that is no whole number, as
`\cdot0.5H_2O`, `\cdot xH_2O` or `C_nH_{2n+1}`, or with groups told apart by a
number or a prime wherever they stand, as `R_1` and `R_2`, `R1` and `R2`,
`R^1` and `R^2` or `R` and `R'`, has no formula and reads as its code. When
the drawing is the whole answer, a precision in brackets aside, its elements
may be typed in any order and any case, with their counts, so `HCl`, `NH3` and
`CH3CH2OH` are right for the molecules drawn, though not with groups in
brackets, an index typed in braces or brackets after its underscore aside, as
in `NH_{3}`, and so are `CuSO4·5H2O` and `CuSO4.5H2O` for the hydrate. A bond
typed between two atoms is left out and a group the molecule is drawn with
counts as an element, so `CH3-CH2-OH` and `R-OH` are right as well. With text
around the drawing, as in `acide $\chemfig{H-Cl}$`, it is typed in Hill order:
`acide ClH`. A precision in brackets after the drawing, as `(gaz)`, may be
typed or left out. An empty vertex is a carbon with the hydrogens its four
bonds leave room for, a vertex of a ring with a circle sharing one more unless
a double bond is written there, and a labelled atom counts as written, its
charge aside, so a drawn ion is typed without its charge, `NH4` for
`$\chemfig{NH_4^+}$`, and `C2H6O` is right for `$\chemfig{-[:30]-[:-30]OH}$`.
Two isomers share their formula, but a multiple choice and a match tell them
apart by how they are drawn.

Two tolerances are on by default and can be turned off in the settings:

- **Accents.** `ecole` is accepted for `école`, and the verdict then shows
  the exact spelling. Letters with a stroke such as ø or ł count as
  accented. With the tolerance off the answer is graded "presque" and the
  interface says accents count. The vowel points of Hebrew and Arabic follow
  the same rule, so `שלום` is accepted for `שָׁלוֹם`, while a hamza is a letter
  and has to be typed. The point of a letter that stands alone, as `بَ`, or a
  point alone, has to be the right one, in an answer that holds no whole
  Hebrew or Arabic word.
- **Typos.** One wrong letter up to eight letters, two beyond that, gives
  "presque" rather than "raté". Under five letters nothing is forgiven,
  and in a number nothing ever is, even inside a longer answer.
  The length that counts is the expected answer's, not what was typed.

A definition may list alternatives with ` / ` or `;`, and a parenthesised
precision is optional: `voiture / auto (familier)` accepts `voiture`, `auto`,
`auto familier` and the whole definition. A slash only separates alternatives
when a space sits next to it, so `km/h` and `24/7` are answers in their own
right and must be typed whole. In `collègue (m/f)` the slash stays inside the
optional precision: `collègue` is right, `m` alone is not. Only a bracket that
opens the answer or follows a space is a precision: `f(x) (fonction)` accepts
`f(x)`, not `f`, while a gender or a plural glued to a word, as in `ami(e)`,
`ami(e)(s)`, `directeur(-trice)` or `AMI(E)`, may be left out too, though not
the argument of an operator name, as in `Re(z)`, `ker(f)`, `ch(x)` or
`rang(A)`, unless the name is a word too and the bracket holds its plural, as
in `rang(s)` or `floor(s)`, or the name is in capitals and the bracket holds a
plural or a gender in small letters, as in `ID(s)` beside `KER(f)`, nor a
Roman numeral, as in `fer(III)` or `FER(III)`. A modulus, as in `3 (mod 7)`,
is never optional.

A comma separates the items of a list, which all belong in the answer:
`heureux, heureusement` is right with both items, in either order, and one
item alone gives "presque", which counts as right just as a typo does. Each
item gets its own accent and typo allowance. Two lists whose items, multiplied
together, come to more than ten thousand, as a hundred against a hundred and
one, are compared whole, in their order, so that grading stays fast.
A comma between two digits is a decimal comma and separates nothing, and a
comma or a semicolon inside an interval or a set separates nothing either, so
`1` alone is wrong for `pour tout x de [0 ; 1]`. In the
samples this also applies to the irregular verbs, where `was` alone is
"presque" for `was, been`, and to phrases such as `bien, merci`.

The definite article may be left out, or added, in French and English:
`Maroc` is right for `Le Maroc`, `eau` for `l'eau` and `moon` for
`the moon`. Only le, la, les, l' and the count, since an indefinite article
changes the meaning, as in `un peu` or `a few`. The language is the one the
set gives to the side being typed, and a set with none takes both. Other
languages keep their articles, so the Dutch and Italian courses still drill
de and het, il and la. When both the typed answer and the expected one
start with an article, they are compared as written, so a wrong article
counts like any other wrong letter.

When several cards share a prompt, such as `hola` and `buenos días` which both
mean `bonjour`, each of their answers is right: the quiz, the test and
Apprendre never offer one as a wrong option, and a typed or matched answer may
be any of them. Prompts are shared when they differ only by case or
punctuation; accents count, so `ou` and `où` stay two different prompts.
Different pictures under the same words make different prompts too, so "Quel
est cet animal ?" can be asked of a dog, then of a cat, while a picture on one
card only does not set it apart. In Associer, tiles that read exactly the same
are interchangeable, and whichever of them is used, the rest of the board can
still be paired.

A wrong answer can still be claimed with the "Je l'avais" button. Nothing is
written to the store until you move to the next card, so the override never
counts the card twice. The test has no such button: it records every answer
the moment it is handed in.

A field left empty is not an answer. Enter does nothing there, so pressing it
once too often, or holding it down, cannot run through a round and count its
cards as missed. Giving up on a card has its own button, "Je ne sais pas"
under a written question of the quiz and of Apprendre and "Passer" in
Écrire, and counts as a miss.

### Manual

"Manuel" in the top bar opens a guide for learners, in the interface
language: making a set, the study modes, the review schedule, writing cards,
formulas on the keyboard, LaTeX, how answers are graded, import and export,
and where the data lives. Each part has its own address, such as
`#/help/latex`. The buttons it names are filled in from the interface's own
labels, the keyboard notation and LaTeX tables are worked out by the same
code the editor and the grading use, and the test page checks every typed
answer its table calls right, so the manual cannot drift from the site.

### Security

`index.html` carries a content security policy: scripts, styles, fonts and
data come from the site itself, pictures from the site or the browser's own
store, and no inline script runs. Inline styles are let through, since KaTeX
sizes some of its drawings with them. Card text is never parsed as HTML. The
policy needs no server setting.

## Layout

    index.html            page shell, written in French with data-i18n hooks
    css/style.css         design tokens, components, print sheet
    data/samples.json     sample sets by group, loaded on demand
    js/
      app.js              bootstrap, route table, top bar wiring
      router.js           hash router with per route cleanup
      store.js            localStorage state, import and export
      srs.js              Leitner boxes and mastery levels
      study.js            widgets shared by the study modes, time limit
      question.js         questions shared by quiz, test and learn
      chart.js            stat tiles, mastery bar, activity columns
      text.js             answer comparison, hint masking, formula notation,
                          tables, bold and italic, LaTeX read on one line,
                          chemical formulas typed or pasted
      math.js             card text drawn: tables, line breaks, bold and
                          italic, molecules, and LaTeX by KaTeX, loaded on
                          first use
      chemfig.js          chemfig molecules laid out and their formula
      tex.js              cards read from a LaTeX document
      io.js               delimited text, LaTeX documents, downloads, share
                          links
      images.js           card pictures, kept in IndexedDB
      merge.js            a draft put together with what another tab saved
      diagram.js          a labelled picture with its zones laid over it
      util.js             identifiers, shuffling, dates
      theme.js            light, dark and system
      language.js         language choice shared by top bar and settings
      dom.js              element builder and icon set
      i18n/index.js       translation engine
      i18n/fr.js          French catalogue, the reference
      i18n/en.js          English catalogue
      i18n/nl.js          Dutch catalogue
      views/              home, set, editor, tables, chemical formulas and
                          labelled pictures in the editor, stats, settings,
                          transfer, samples, help
      modes/              flashcards, learn, review, quiz, test, write, match,
                          labels
    vendor/katex/         KaTeX 0.19.0 and mhchem, with their fonts and licence
    tests/harness.html    smoke test, open it in a browser
    tests/harness.js      the checks it runs

## Checking it still works

Serve the directory and open <http://localhost:8080/tests/harness.html>. It
exercises the store, the Leitner ladder, answer grading, the formula notation
the editor writes, LaTeX read on one line and drawn by KaTeX, the line
breaks a card keeps, tables on cards, the empty one the editor inserts and
the grid that edits one, bold and italic and the buttons that set them,
molecules drawn from chemfig and read as their formula, chemical formulas
typed or pasted, the formula panel and chemistry sets in the editor, cards
read from a LaTeX document,
the typed answers the manual calls right, the CSV and share link round
trips, and
reading CSV files in UTF-8, UTF-16 and Windows-1252. It renders all eighteen
views in every interface language, failing on any key that no catalogue
holds and on any `{placeholder}` left unfilled, LaTeX aside. It checks
that each catalogue has exactly the French keys, with the same
`{placeholders}` in every string, and that the French text built
into `index.html` matches the French catalogue and its attribute keys
exist. The test page runs under the content security policy of `index.html`,
and fails when the two differ or when the policy refuses anything. On the home page it checks that
the daily goal figure stops at the goal, that the goal tile opens its setting
with the field focused, and that percentages follow the interface language. It
checks that every sample set belongs to a group, and that folders hold their
sets on the home page, take a set dragged onto them and let it go when it
is dragged out, survive an older backup and let their sets go when
deleted. Folders must go one into the other by the list and by a drag,
refuse to go into themselves, into a folder they hold or deeper than six
levels, hand what they hold to the folder above when deleted, and come
out of a backup that nests them in a circle as a tree. It keeps a picture and
an SVG, and checks the kind of address each is shown from. It restores a full backup into an emptied store and compares every
part, imports it a second time to show that nothing doubles, and feeds in a
damaged backup that must change nothing. It also plays a full quiz, a timed
one, a learn round, a full write round, a match round, a Légendes round over a
labelled picture, whose zones must each get their own verdict, a review
session, a flashcard pass and a sorted one to their summary screens, the
sorted pass leaving the schedule alone. It hands in a test of twelve questions
answered right from the cards, which must come in the order of their kinds and
score twelve out of twelve, and a blank one, which must ask first and count
every question as missed. It checks too that the editor will not save a zone
of a labelled picture without its text.

Your own data, including any unreadable copy set aside, is read out of
`localStorage` before the run and put back after it, or as the page closes if
the run is cut short, so the page is safe to open on a browser that already
holds real data.

## Data and privacy

Everything lives under a single `localStorage` key, `quizzer.v1`, on the
machine that runs the browser. Nothing is sent anywhere. Clearing the site
data clears the sets, so save a backup from time to time if the work matters.
Tabs of the same browser stay in step: what one saves, the others pick up at
once, so an older tab never writes stale data back. A study page or a draft
keeps showing what it had until you move on. Saving a draft whose set was
changed in another tab meanwhile writes only what the draft changed: cards,
labelled pictures and zones added, edited or deleted there stay so, and a
field changed on both sides takes the draft's text.

When the browser refuses to save, because its storage is full or blocked, a
notice stays at the top of every page until saving works again, no message
claims that a change was saved, and closing the tab asks first. A backup can
still be downloaded in the meantime. Such a
tab keeps its own changes rather than take up what other tabs save, and once
it can save again, its copy is the one written.

If the stored data is ever unreadable, it is copied aside to
`quizzer.v1.unreadable` rather than overwritten, and the app starts empty. If
it happens again, the new copy goes on a line under the earlier one.
When the browser has no room left for that copy, nothing is saved during the
visit, so the original is never lost. "Tout effacer" removes the copy too, and
the storage figure in the settings counts it.

### Import and export

- **JSON** is a full backup: the folders, the sets with each card's
  progress, the pictures the cards use, the session history, the daily
  activity behind the streak and the activity chart, and the settings.
  Restoring it merges rather than overwrites: a set already known by its id
  is replaced and new ones are added in file order, folders are matched by
  id, pictures come back with their cards, sessions are matched by id, each
  day keeps the higher of the two counts, and the settings in the file are
  applied at once. Importing the same backup twice changes nothing. If the
  pictures cannot be read when a backup is made, it is saved without them
  and a message says so.
  Sessions whose set is missing, entries that are not valid, pictures that
  are not images or are over 2 MB, and settings of the wrong type, such as
  `"false"` for a switch, are skipped. So is a second set with the id of an
  earlier one in the file, while cards, labelled pictures or zones that
  share an id each get a new one, made from what they hold, so that a
  corrected file read again does not mix them up. Older
  exports that only hold sets still import, and a set they replace keeps the
  folder it was in, as a folder keeps the one it sits in when the file was
  made before folders went into folders. A folder the file puts inside
  itself, in a folder that is not there or more than six levels deep is
  taken out of the folder it names.
- **CSV** is quote aware on both sides, so a definition may contain a comma,
  a semicolon or a line break. A header row is recognised and skipped, in
  French, English or Dutch. It holds text only: pictures stay behind, a card
  that is a picture alone on one side is left out, and the export says so.
- **Pasted text** accepts tab, semicolon or comma as the separator: the one
  found on the most lines that hold data wins, tab first, then semicolon, then
  comma on a tie, and quoted fields are taken into account.
  A line that starts with `#`, spaces and tabs aside, is a comment and is
  ignored, and a line of spaces or tabs holds no data; quote a term that
  starts with `#` to keep it. The CSV export does this by itself.
- **LaTeX documents**, texts that start with a command, comments and blank
  lines aside, opened as `.tex` files or pasted, on the import page or in the
  editor's bulk box, give a card for each row of their `tabular`, `tabular*`,
  `tabularx`, `tabulary` and `longtable` environments, the first cell the
  term, the second the definition and the third the hint, and one for each
  `\item[term]` of their `description` lists. Lines that start with a command
  and give no card read as LaTeX, as cards about LaTeX commands do, are read
  as delimited lines when each of two or more gives a card that way, or when
  they close no environment. A first row whose cells are all bold, or that a
  `\midrule` follows, or whose first two cells name the columns as a CSV
  header does, is a header and no card, and so are the rows a `longtable`
  repeats on its pages, before its `\endhead` or `\endfoot`. Comments and the
  rules between rows, such as `\hline`, `\midrule` or `\cline`, are dropped,
  `\verb|…|` and `\lstinline` give their text as it stands, nothing in it
  starting a comment, a cell or a row, as `\verb|50%|` gives `50%` and
  `\verb|&|` gives `&`, and in a formula as text, as `$f = \verb|x|$` gives
  `$f = \text{x}$`, a line break of the source is a space and `\\` or an empty
  line a new line. A table or a list inside a cell or an item gives its text,
  a row or an entry on each line, the cells of a row still apart by their `&`.
  `\textbf`, `\emph`, `\textit`, `{\bf …}` and `{\em …}` become bold and
  italic, except where a card cannot mark them: inside a word, around a
  formula, as italic around bold, or right against another run, as in
  `\textbf{a}\emph{b}`, which leaves both plain. Two runs of bold side by
  side, or bold inside bold, join into one. Where a card would still show
  stars, as with `\emph{Note*}`, the text of the cell between its formulas is
  left plain. Accents such as `\'e`, `\^{\i}` or `\c{c}` and the letters `\oe`
  or `\ss` become letters, text symbols such as `\textmu`, `\textperthousand`,
  `\pounds`, `\S` or `\textquoteright` their signs, the spaces after a
  command's name going with it as in TeX, so `25~\textdegree C` gives `25 °C`,
  `\textsuperscript` and `\textsubscript` the raised or lowered signs Unicode
  has, as in `CO₂` or `XIXᵉ`, or plain letters where it has none, as in `1er`,
  `--`, `---` and the TeX quotes, double or single, a backquote opening one,
  become dashes and quotes, siunitx's `\SI{3}{\mole\per\litre}` or `\qty` and
  `\si` or `\unit` give `3 mol/L` and their unit, `\num{6.02e23}` or
  `\num{6.02d23}` gives `6.02×10²³`, `\num{3.0 +- 0.1}` gives `3.0 ± 0.1`,
  `\num{1.5 +- 0.2 e3}` gives `(1.5 ± 0.2)×10³`, `\num{\approx 3}` gives
  `≈ 3`, `\num{2x3}` gives `2 × 3` and `\num{.5}` gives `0.5`,
  `\num{3.141 59}` gives `3.14159`, `\num{+345}`, `\num{-0}`, `\num{007}`,
  `\num{12.3(0)}`, `\num{10.}`, `\num{444e0}` and `\num{1e-05}` give `345`,
  `0`, `7`, `12.3`, `10`, `444` and `1×10⁻⁵` as siunitx prints them by
  default, `\num{- 5}` gives `-5`, `\of{Hg}` gives `(Hg)` after its unit, a
  `\ce` formula in a unit is written as text, `\SIrange`, `\SIlist` and `\ang`
  give `1–2 m`, `1 m, 2 m` and `90°`, the sign of the degrees going to the
  minutes when the degrees are zero, as `\ang{-0;1;}` gives `-1′`, with the
  usual prefixes, units and short forms such as `\kg`, and `\per`, `\squared`,
  `\cubic`, `\tothe`, `\pm` or `\times` read, `\per` taking the next unit
  only, so that `\joule\per\mole\kelvin` gives `J·mol⁻¹·K` while
  `\joule\per\mole\per\kelvin` gives `J/(mol·K)`, a value with its uncertainty
  set in brackets before its unit, `(3 ± 0.1) g`, `\text{…}` read as text,
  another unit command kept by its name, as `\furlong` gives `furlong`, a unit
  written out, as `m/s^2` or `entit\'es`, with its powers raised and its
  accents read, `\multicolumn` and other commands give their last argument,
  and `\label`, `\cite`, `\footnote`, colours and vertical spacing are
  dropped, `\quad` and `\hspace` give a space. Math stays LaTeX between
  dollars, a siunitx command inside it, which KaTeX does not know, written as
  its text, as `$v = \SI{3}{\metre\per\second}$` gives `$v = \text{3 m/s}$`,
  its signs that text mode does not take as they are escaped, as a caret,
  `\(…\)` and `\[…\]` included, without the spaces just inside its dollars,
  which a card would not read as LaTeX, and with a space before a digit that
  follows it. So do `\ce`, `\pu` and `\chemfig` written in the text, with the
  same space before a digit, math between dollars inside `\ce` or `\pu` going
  in braces, as `\ce{$n$ H2O}` gives `$\ce{{n} H2O}$`, which reads `n H₂O`.
  "Écrire la chimie du LaTeX en texte" writes as text a `\ce` formula alone
  between its dollars or written in the text, when text can write it; math
  that holds more than the formula stays LaTeX. Groups more than 8 deep are
  read as the text they hold.
- **CSV and LaTeX files** open into the same box as pasted text, so the lines
  can be checked before the set is created. The file name becomes the title
  unless one was typed. UTF-16 files with a byte order mark, such as Excel's
  "Unicode Text" export, are read as such, and a file that is not UTF-8 is
  read as Windows-1252, the encoding Excel on Windows still uses for CSV.
  Lines may end the Unix, the Windows or the old Mac way, which Excel's "CSV
  (Macintosh)" still writes.
- **Share links** carry the cards in the URL fragment, base64url encoded, so
  the recipient needs no account and the link never reaches a server.
  Progress is deliberately left behind, and so are pictures: a link carries
  text, leaves out the cards that are a picture alone on one side, and says
  so when it is made. Very long sets make very long links. A set with no
  text card, such as one of labelled pictures alone, has no link to give,
  and the button says so. A set that arrives without a title, by a link or
  a backup, is named "Sans titre", in the language of the interface.

## Keyboard

| Key | Where | What |
|-----|-------|------|
| `Space` / `Enter` | cards, review | flip or reveal |
| `←` `→` | cards | previous, next; while sorting, à revoir and je sais |
| `1` `2` | review | à revoir, je savais |
| `1` to `4` | quiz, learn | pick an answer |
| `Enter` | quiz, learn, write | check what was typed, then continue |
| `Enter` | test | go from a typed answer to the next question |
| `S` | cards | mark as hard |
| `A` | cards | read aloud the side in view |

The digits need no Shift on an AZERTY keyboard, whose digit row gives other
signs without it. In a field, an `Enter` that only confirms the characters of
an input method, as for Chinese or Japanese, moves nowhere.

## Adding a language

1. Copy `js/i18n/fr.js` to `js/i18n/xx.js` and translate the values.
2. Import it in `js/i18n/index.js` and add it to `CATALOGS` and `LOCALES`.
3. Open `tests/harness.html`. It picks the new language up from `LOCALES`,
   renders every view in it and holds its keys and placeholders against
   French.

French stays the fallback for any key a catalogue is missing, and remains the
default for a visitor who has never chosen a language. To follow the browser
instead, change the one line in `savedLanguage` in `js/language.js` that falls
back to `DEFAULT_LOCALE`.

## Accessibility and theming

Light and dark are separate token sets, not an automatic inversion, and both
follow the OS unless the top bar toggle overrides it. Printing always uses the
light set, since paper stays white. Every text colour meets
the WCAG AA ratio of 4.5:1 against the surfaces it sits on, in both themes. Charts carry a table
view alongside the picture, tooltips reach the keyboard as well as the
pointer, and the mastery ramp was checked for lightness ordering, step
separation and contrast against both surfaces. Animations step aside under
`prefers-reduced-motion`.

The flip card is a plain button. Only the side in view is exposed to screen
readers, so the answer is not read out before the card is turned, and turning
it announces the side that comes into view. Read aloud sits under the card and
speaks whichever side is showing.

Term and definition text carries its own `lang` attribute when the set
declares one, which is what makes read aloud pronounce a Spanish card in
Spanish. The announcement of a turned card carries it too. The same
language decides whether a typed answer may leave its article out.

Moving to another page puts the focus on the page and scrolls to the top.
Rebuilding the same page, after a language change or another tab's save,
does neither: the language menu keeps the focus, so it can be stepped through
with the arrow keys, and the page stays where it was scrolled.

## Known limits

- Card sets live in one browser. There is no sync between devices; that is
  what export and share links are for.
- Leaving the editor through the top bar without saving loses the draft. The
  save button is always visible in the sticky bar, and closing the tab warns.
- Read aloud depends on the voices the browser and system provide. It stops
  when you leave the page.
- Molecules are drawn from a part of chemfig only (see
  [Chemistry](#chemistry)). The width of an atom is guessed from its letters
  before it is drawn, so a bond may stop a little short of or into an
  unusual label.
- The zones of a labelled picture are drawn with a mouse, a pen or a finger;
  there is no way to draw one from the keyboard. Typing the labels back in
  needs no pointer.
- Switching language on a study page, or while a draft is in progress, does
  not rebuild that page, so no round, result or draft is lost. What is already
  on screen keeps its language and only what the page draws afterwards, such
  as the next question, comes in the new one; the top bar switches at once,
  and so does every page opened afterwards.

## License

BSD 2-Clause, copyright (c) 2026 Renaud Allard <renaud@allard.it>. See
[LICENSE](LICENSE).
