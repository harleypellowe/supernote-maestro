import {wordsIn} from './rhymes';
import {MEANINGS} from './thesaurusData';

/** Words that fit one meaning of a word, the closest first. */
export interface Sense {
  /** Such as "verb". */
  kind: string;
  /** What it means. Empty if there is only one meaning to choose from. */
  meaning: string;
  groups: {title: string; words: string[]}[];
}

export interface Synonyms {
  /** As it was asked for, in lower case. */
  word: string;
  /** The words that the meanings are for, such as "love" for "loved". */
  found: string[];
  senses: Sense[];
}

interface Thesaurus {
  lines: string[];
  /** The lines with each word, the most usual meaning first. */
  byWord: Map<string, number[]>;
  /** The lines that link to a line: more exact words, or similar ones for adjectives. */
  linkedFrom: Map<number, number[]>;
}

const KINDS: Record<string, string> = {
  n: 'noun',
  v: 'verb',
  a: 'adjective',
  r: 'adverb',
};

let thesaurus: Thesaurus | null = null;

/** True once the thesaurus is ready, so that a call to findSynonyms is quick. */
export const isThesaurusLoaded = () => thesaurus !== null;

/** Reads the thesaurus into memory. Slow the first time. */
function loadThesaurus(): Thesaurus {
  if (thesaurus) {
    return thesaurus;
  }
  const lines = MEANINGS.split('\n');
  const ranked = new Map<string, {line: number; rank: number}[]>();
  const linkedFrom = new Map<number, number[]>();
  lines.forEach((text, line) => {
    for (const {word, rank} of wordsOf(text)) {
      const list = ranked.get(word);
      if (list) {
        list.push({line, rank});
      } else {
        ranked.set(word, [{line, rank}]);
      }
    }
    for (const link of linksOf(text)) {
      const list = linkedFrom.get(link);
      if (list) {
        list.push(line);
      } else {
        linkedFrom.set(link, [line]);
      }
    }
  });
  const byWord = new Map(
    [...ranked].map(([word, list]) => [
      word,
      list.sort((a, b) => a.rank - b.rank).map(({line}) => line),
    ]),
  );
  thesaurus = {lines, byWord, linkedFrom};
  return thesaurus;
}

/** The words of a line, with how many of their meanings are more usual than this one. */
const wordsOf = (line: string) =>
  line
    .slice(1, line.indexOf('|'))
    .split(',')
    .map(text => {
      const [, word, rank] = /^(.*?)(\d*)$/.exec(text)!;
      return {word, rank: Number(rank)};
    });

const linksOf = (line: string): number[] =>
  line
    .split('|', 2)[1]
    .split(',')
    .filter(Boolean)
    .map(link => parseInt(link, 36));

/** Words with a similar meaning, for each meaning of the given one. */
export function findSynonyms(asked: string): Synonyms {
  const word = wordsIn(asked)[0] ?? '';
  const {byWord, lines, linkedFrom} = loadThesaurus();
  const found = [word, ...baseForms(word)].filter(
    (form, i, all) => byWord.has(form) && all.indexOf(form) === i,
  );
  const senses = found.flatMap(form =>
    byWord.get(form)!.flatMap((number): Sense[] => {
      const [, , opposites, meaning] = lines[number].split('|');
      const kind = lines[number][0];
      const up = linksOf(lines[number]);
      const down = linkedFrom.get(number) ?? [];
      const seen = new Set([word, form]);
      // The words for which this is the main meaning come first.
      const list = (numbers: number[]) =>
        numbers
          .flatMap(n => wordsOf(lines[n]))
          .sort((a, b) => a.rank - b.rank)
          .flatMap(other => {
            if (seen.has(other.word)) {
              return [];
            }
            seen.add(other.word);
            return other.word;
          });
      const groups = [{title: 'Same', words: list([number])}];
      if (kind === 'a') {
        // Those that are similar to the same word as this one, too.
        const siblings = up.flatMap(n => [
          ...linksOf(lines[n]),
          ...(linkedFrom.get(n) ?? []),
        ]);
        groups.push({
          title: 'Similar',
          words: list([...up, ...down, ...siblings]),
        });
      } else {
        groups.push(
          {title: 'More exact', words: list(down)},
          {title: 'Broader', words: list(up)},
        );
      }
      groups.push({
        title: 'Opposite',
        words: opposites.split(',').filter(Boolean),
      });
      const filled = groups.filter(({words}) => words.length > 0);
      return filled.length > 0
        ? [{kind: KINDS[kind], meaning, groups: filled}]
        : [];
    }),
  );
  return {word, found, senses};
}

/** What a word can be a form of, such as "cry" for "cried". Some of them may be no words. */
export function baseForms(word: string): string[] {
  const irregular = IRREGULAR.get(word);
  if (irregular) {
    return [irregular];
  }
  const forms: string[] = [];
  const add = (ending: RegExp, ...others: string[]) => {
    if (ending.test(word) && word.replace(ending, '').length > 1) {
      forms.push(...others.map(other => word.replace(ending, other)));
    }
  };
  add(/'s$/, '');
  add(/in'$/, 'ing', '', 'e');
  add(/([^aeiou])\1in'$/, '$1');
  add(/(ies|ied|ier|iest)$/, 'y');
  add(/es$/, 'e', '');
  add(/([^s'])s$/, '$1');
  for (const ending of ['ed', 'ing', 'er', 'est']) {
    add(new RegExp(`([^aeiou])\\1${ending}$`), '$1');
    add(new RegExp(`${ending}$`), '', 'e');
  }
  return forms;
}

const IRREGULAR = new Map(
  (
    'am:be is:be are:be was:be were:be been:be has:have had:have did:do does:do done:do ' +
    'went:go gone:go goes:go came:come became:become ran:run began:begin begun:begin ' +
    'sang:sing sung:sing rang:ring rung:ring drank:drink drunk:drink sank:sink sunk:sink ' +
    'swam:swim swum:swim said:say paid:pay laid:lay made:make took:take taken:take ' +
    'shook:shake shaken:shake woke:wake woken:wake awoke:awake broke:break broken:break ' +
    'spoke:speak spoken:speak stole:steal stolen:steal froze:freeze frozen:freeze ' +
    'chose:choose chosen:choose rose:rise risen:rise drove:drive driven:drive rode:ride ' +
    'ridden:ride wrote:write written:write hid:hide hidden:hide bit:bite bitten:bite ' +
    'gave:give given:give forgave:forgive forgiven:forgive forgot:forget forgotten:forget ' +
    'got:get gotten:get ate:eat eaten:eat fell:fall fallen:fall felt:feel kept:keep ' +
    'slept:sleep wept:weep swept:sweep crept:creep left:leave lost:lose meant:mean ' +
    'met:meet led:lead fed:feed bled:bleed fled:flee held:hold told:tell sold:sell ' +
    'stood:stand understood:understand thought:think brought:bring bought:buy ' +
    'fought:fight caught:catch taught:teach sought:seek found:find bound:bind wound:wind ' +
    'ground:grind saw:see seen:see knew:know known:know grew:grow grown:grow flew:fly ' +
    'flown:fly blew:blow blown:blow threw:throw thrown:throw drew:draw drawn:draw ' +
    'wore:wear worn:wear tore:tear torn:tear swore:swear sworn:swear bore:bear ' +
    'born:bear sent:send spent:spend bent:bend lent:lend built:build burnt:burn ' +
    'learnt:learn dreamt:dream heard:hear won:win spun:spin hung:hang stuck:stick ' +
    'struck:strike stung:sting swung:swing clung:cling flung:fling dug:dig shot:shoot ' +
    'shone:shine lit:light sat:sit spat:spit slid:slide lain:lie dying:die lying:lie ' +
    'tying:tie men:man women:woman children:child feet:foot teeth:tooth mice:mouse ' +
    'geese:goose lives:life wives:wife knives:knife leaves:leaf thieves:thief ' +
    'wolves:wolf halves:half selves:self better:good best:good worse:bad worst:bad'
  )
    .split(' ')
    .map(pair => pair.split(':') as [string, string]),
);
