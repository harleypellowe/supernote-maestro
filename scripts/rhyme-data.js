// Makes src/rhymeData.ts, the words and pronunciations for the rhyme finder.
//
// Sources, which are not in this repository:
//   cmudict.dict  https://github.com/cmusphinx/cmudict (the file of that name)
//   SCOWL         https://wordlist.aspell.net/ (scowl-2020.12.07.tar.gz, its folder final/)
//
// Usage: node scripts/rhyme-data.js <cmudict.dict> <scowl final folder>

const crypto = require('crypto');
const fs = require('fs');
const path = require('path');

// The most common words are at 10. Higher levels add rarer words.
const LEVELS = [10, 20, 35, 40, 50, 55, 60];
// Slurs, as the start of their SHA-256, so that the words are not in this file.
const LEFT_OUT = new Set([
  '120f6e5b4ea32f65',
  '5b3ae48be122f7ed',
  '8f5083e3e5c7dc89',
  '1e02eec4f1095143',
  'c3de533e9b7fe63b',
  '268651b3ece98010',
  '98b52c4b6b7d1f48',
  '044eb98b18769b88',
  'eef3bd091670c344',
  '0ce875d620076b53',
  '16ea09fc78ca83ca',
  '402f7ebd98864afe',
  '9915ba2d822280f2',
  '17bde8b4064612e2',
  '886d51e97ad7931d',
  '92a9bf818e7e0002',
]);
// One character for each sound. Not a space, a comma or a line break, which separate them.
const ALPHABET =
  'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789!#$%&()*+-./:;<=>?@[]^_{|}~';

const [cmuPath, scowlDir] = process.argv.slice(2);
if (!cmuPath || !scowlDir) {
  console.error(
    'Usage: node scripts/rhyme-data.js <cmudict.dict> <scowl final folder>',
  );
  process.exit(1);
}

const isLeftOut = word =>
  LEFT_OUT.has(
    crypto.createHash('sha256').update(word).digest('hex').slice(0, 16),
  );

// The lowest level of each word.
const levels = new Map();
for (const name of fs.readdirSync(scowlDir)) {
  const match = name.match(
    /^(english|american|british)-(words|contractions)\.(\d+)$/,
  );
  if (!match || !LEVELS.includes(Number(match[3]))) {
    continue;
  }
  const level = Number(match[3]);
  for (const line of fs
    .readFileSync(path.join(scowlDir, name), 'latin1')
    .split(/\r?\n/)) {
    // Names and other words with capitals are left out, but not "I".
    const word = line === 'I' ? 'i' : line;
    if (/^[a-z][a-z']*$/.test(word) && !(levels.get(word) <= level)) {
      levels.set(word, level);
    }
  }
}

const pronunciations = new Map();
for (const line of fs.readFileSync(cmuPath, 'utf8').split(/\r?\n/)) {
  const [entry, ...rest] = line.split(' #')[0].trim().split(' ');
  const word = entry?.replace(/\(\d+\)$/, '');
  if (word && levels.has(word) && !isLeftOut(word) && rest.length > 0) {
    pronunciations.set(word, [...(pronunciations.get(word) ?? []), rest]);
  }
}

// Readings with two main stresses spell out letters, as "I.D." does for "id". Leave them out
// when there is another.
for (const [word, readings] of pronunciations) {
  const spoken = readings.filter(
    p => p.filter(s => s.endsWith('1')).length < 2,
  );
  pronunciations.set(word, spoken.length > 0 ? spoken : readings);
}

const phonemes = [...new Set([...pronunciations.values()].flat(2))].sort();
if (phonemes.length > ALPHABET.length) {
  throw new Error(`There are ${phonemes.length} sounds, too many to write.`);
}
const symbol = new Map(phonemes.map((p, i) => [p, ALPHABET[i]]));

// Each line is the length of the start it shares with the line before, as a character from 0,
// then the rest of the word, a space, and its pronunciations separated by commas.
const words = LEVELS.map(level => {
  let last = '';
  return [...pronunciations.keys()]
    .filter(word => levels.get(word) === level)
    .sort()
    .map(word => {
      let shared = 0;
      while (
        shared < Math.min(word.length, last.length, 40) &&
        word[shared] === last[shared]
      ) {
        shared++;
      }
      last = word;
      const spoken = pronunciations
        .get(word)
        .map(p => p.map(s => symbol.get(s)).join(''))
        .join(',');
      return `${String.fromCharCode(48 + shared)}${word.slice(
        shared,
      )} ${spoken}`;
    })
    .join('\n');
});

const out = `// Made by scripts/rhyme-data.js. Do not change it by hand.
//
// The pronunciations are from the CMU Pronouncing Dictionary, Copyright (C) 1993-2015 Carnegie
// Mellon University. The words and their levels are from SCOWL, Copyright 2000-2018 by Kevin
// Atkinson. Their licenses are in src/notices.ts.

/** How common the words in each part of WORDS are: 10 for the most common. */
export const LEVELS = ${JSON.stringify(LEVELS)};
/** The sounds, in the order of the characters that stand for them. */
export const PHONEMES = '${phonemes.join(' ')}'.split(' ');
export const ALPHABET = ${JSON.stringify(ALPHABET)};
export const WORDS = [
${words.map(text => `  ${JSON.stringify(text)},`).join('\n')}
];
`;
fs.writeFileSync(path.join(__dirname, '..', 'src', 'rhymeData.ts'), out);
console.log(
  `${pronunciations.size} words, ${phonemes.length} sounds, ${Math.round(
    out.length / 1024,
  )} KB`,
);
