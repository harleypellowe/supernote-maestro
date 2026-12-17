// Makes src/thesaurusData.ts, the words with similar meanings for the thesaurus.
//
// Sources:
//   src/rhymeData.ts, made by scripts/rhyme-data.js. Only its words are used, so that the rhyme
//   finder knows every word of the thesaurus, and what is left out there is left out here.
//   WordNet 3.0, which is not in this repository: https://wordnetcode.princeton.edu/3.0/
//   (WNdb-3.0.tar.gz, its folder dict/)
//
// Usage: node scripts/thesaurus-data.js <WordNet dict folder>

const fs = require('fs');
const path = require('path');

// Of one word. Later ones are rare.
const MAX_SENSES = 5;
const MAX_MEANING = 42;
// Rarer words than this are left out. The levels are explained in scripts/rhyme-data.js.
const MAX_LEVEL = 50;
// Meanings that are no help for a song.
const LEFT_OUT =
  /sexual intercourse|genital|slang term for|offensive|excrement|insulting terms/;
// Kinds of nouns where WordNet has long lists of things without synonyms: animals, artifacts, the
// body, food, plants, quantities and substances.
const LISTS = new Set(['05', '06', '08', '13', '20', '23', '27']);

const dict = process.argv[2];
if (!dict) {
  console.error('Usage: node scripts/thesaurus-data.js <WordNet dict folder>');
  process.exit(1);
}

const vocabulary = new Set();
const rhymeData = fs.readFileSync(
  path.join(__dirname, '..', 'src', 'rhymeData.ts'),
  'utf8',
);
const [, texts] = rhymeData.split('export const WORDS = [');
const levels = JSON.parse(/LEVELS = (\[.*?\])/.exec(rhymeData)[1]);
[...texts.matchAll(/"(?:[^"\\]|\\.)*"/g)].forEach(([quoted], part) => {
  if (levels[part] > MAX_LEVEL) {
    return;
  }
  let last = '';
  for (const line of JSON.parse(quoted).split('\n')) {
    const shared = last.slice(0, line.charCodeAt(0) - 48);
    last = shared + line.slice(1, line.indexOf(' '));
    vocabulary.add(last);
  }
});

// The senses of each word, the most usual first.
const senses = new Map();
for (const line of fs
  .readFileSync(path.join(dict, 'index.sense'), 'utf8')
  .split('\n')) {
  const [key, offset, number, count] = line.trim().split(' ');
  const [word, rest] = (key ?? '').split('%');
  if (vocabulary.has(word)) {
    const pos = 'nvara'[Number(rest[0]) - 1];
    senses.set(word, [
      ...(senses.get(word) ?? []),
      {id: pos + offset, number: Number(number), count: Number(count)},
    ]);
  }
}
const rankOf = new Map();
for (const [word, list] of senses) {
  list
    .sort((a, b) => b.count - a.count || a.number - b.number)
    .slice(0, MAX_SENSES)
    .forEach(({id}, rank) => rankOf.set(`${word} ${id}`, rank));
}

/** The definition without remarks and examples, up to a whole word. */
function meaningOf(gloss) {
  const text = gloss
    .split(/; "|;|"/)[0]
    .replace(/\([^)]*\)/g, '')
    .replace(/[^\x20-\x7e]|[|~]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
  return text.length <= MAX_MEANING
    ? text
    : `${text.slice(0, MAX_MEANING).replace(/[\s,]+\S*$/, '')}...`;
}

const entries = new Map();
for (const [file, pos] of [
  ['noun', 'n'],
  ['verb', 'v'],
  ['adj', 'a'],
  ['adv', 'r'],
]) {
  for (const line of fs
    .readFileSync(path.join(dict, `data.${file}`), 'utf8')
    .split('\n')) {
    if (!/^\d/.test(line)) {
      continue;
    }
    const [data, gloss] = line.split(' | ');
    const fields = data.trim().split(' ');
    const count = parseInt(fields[3], 16);
    const words = Array.from({length: count}, (_, i) =>
      fields[4 + 2 * i].replace(/\(.*\)$/, ''),
    );
    const at = 4 + 2 * count;
    const pointers = Array.from({length: Number(fields[at])}, (_, i) => {
      const [symbol, offset, kind, ends] = fields.slice(
        at + 1 + 4 * i,
        at + 5 + 4 * i,
      );
      return {
        symbol,
        id: (kind === 's' ? 'a' : kind) + offset,
        target: parseInt(ends.slice(2), 16),
      };
    });
    const id = pos + fields[0];
    entries.set(id, {
      id,
      pos,
      isListed: LISTS.has(fields[1]),
      all: words,
      words: LEFT_OUT.test(gloss)
        ? []
        : words.filter(word => rankOf.has(`${word} ${id}`)),
      // Broader words, and for adjectives similar ones.
      links: pointers
        .filter(({symbol}) => symbol === '@' || symbol === '&')
        .map(p => p.id),
      opposites: pointers.filter(({symbol}) => symbol === '!'),
      meaning: meaningOf(gloss),
    });
  }
}

const isKept = entry => entry && entry.words.length > (entry.isListed ? 1 : 0);
for (const entry of entries.values()) {
  entry.links = entry.links.filter(id => isKept(entries.get(id)));
}
const linked = new Set(
  [...entries.values()].filter(isKept).flatMap(e => e.links),
);
const kept = [...entries.values()].filter(
  entry =>
    isKept(entry) &&
    (entry.words.length > 1 ||
      entry.links.length > 0 ||
      entry.opposites.length > 0 ||
      linked.has(entry.id)),
);
// A definition only helps to tell several meanings of a word apart.
const meaningsOf = new Map();
for (const word of kept.flatMap(entry => entry.words)) {
  meaningsOf.set(word, (meaningsOf.get(word) ?? 0) + 1);
}
const numbers = new Map(kept.map(({id}, i) => [id, i]));
const lines = kept.map(({id, pos, words, links, opposites, meaning}) =>
  [
    pos +
      words
        .map(word => {
          const rank = rankOf.get(`${word} ${id}`);
          return word + (rank || '');
        })
        .join(','),
    links.map(link => numbers.get(link).toString(36)).join(','),
    [
      ...new Set(
        opposites
          .map(o => entries.get(o.id).all[o.target - 1])
          .filter(word => vocabulary.has(word)),
      ),
    ].join(','),
    words.some(word => meaningsOf.get(word) > 1) ? meaning : '',
  ].join('|'),
);

const out = `// Made by scripts/thesaurus-data.js. Do not change it by hand.
//
// From WordNet 3.0, Copyright 2006 by Princeton University. All rights reserved. The license is
// in src/notices.ts.

/**
 * A line for each meaning: the part of speech (n, v, a or r) and the words, each with how many
 * of its meanings are more usual, then the numbers of the lines with broader or similar words,
 * the opposites, and the definition
 * if one of the words has other meanings, too.
 */
export const MEANINGS = ${JSON.stringify(lines.join('\n'))};
`;
fs.writeFileSync(path.join(__dirname, '..', 'src', 'thesaurusData.ts'), out);
console.log(`${kept.length} meanings, ${Math.round(out.length / 1024)} KB`);
