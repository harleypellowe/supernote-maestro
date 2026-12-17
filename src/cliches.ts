import {isNotSung} from './lines';
import {splitWords} from './rhymes';

/** Why a word is marked: part of a worn phrase, common in songs, or often in these lyrics. */
export type MarkKind = 'cliche' | 'common' | 'repeated';

/** A part of the lyrics, which together make up the whole text. */
export interface Piece {
  text: string;
  /** Null for what is between two words. */
  word: string | null;
  mark: MarkKind | null;
  /** Where it starts in the text. */
  start: number;
}

export interface Check {
  pieces: Piece[];
  /** How many times there is a cliché, and a word that is common in songs. */
  cliches: number;
  common: number;
  /** Words in many different lines, the most frequent first. */
  repeated: {word: string; lines: number}[];
}

// In how many different lines a word has to be. A line that comes back, as in a chorus, counts once.
const OFTEN = 4;

// Each phrase is a pattern for words in lower case without apostrophes. MY is any owner.
const PHRASES = [
  // The heart
  '(break|breaks|breaking|broke|broken) (MY|a) hearts?',
  'broken hearts?',
  'hearts? of (gold|stone)',
  '(hearts?|heartbeat) (skips?|skipped|skipping) a beat',
  'hearts? on (MY|a) sleeves?',
  'bottom of MY hearts?',
  '(piece|pieces) of MY heart',
  '(steal|steals|stole|stolen) MY heart',
  'heart and soul',
  // Time
  '(stand|stands|stood) the test of time',
  'till? the end of time',
  'time (stands|stood) still',
  'time (heals|will heal)( all wounds)?',
  'forever and (ever|always|a day)',
  '(now|today) and forever',
  'once in a lifetime',
  'day by day',
  'night and day',
  // Weather, light and fire
  'calm before the storm',
  '(dancing|dance|crying|cry|kissing|kiss) in the rain',
  'light at the end of the tunnel',
  'every cloud has a silver lining',
  'silver lining',
  '(play|plays|playing|played) with fire',
  'burning (desire|love)',
  '(moth|moths) to (a|the) flame',
  'light up MY (life|world|night)',
  '(reach|reaching) for the (stars|sky)',
  '(shine|shining|shines) like (a )?(diamonds?|stars?)',
  'written in the stars',
  // Eyes and tears
  '(lost|drown|drowning|drowned) in (MY|those) eyes',
  '(look|looking|looked) (in|into) MY eyes',
  '(tears|teardrops) (fall|falling|fell|like rain)',
  'cry(ing)? (me )?a river',
  '(blink|twinkle) of an eye',
  'sight for sore eyes',
  // Ways and struggles
  'against all (the )?odds',
  'end of the (road|line)',
  'long and winding road',
  'point of no return',
  '(cross|crosses|crossing|crossed) the line',
  'down on (MY|bended) knees?',
  '(back|up) against the wall',
  '(rise|rising|rose) from the ashes',
  '(spread|spreading) MY wings',
  '(climb|move|moving) (every|any)? ?mountains?',
  'through thick and thin',
  '(lost|won) the (battle|war)',
  'one step at a time',
  '(take|taking|took) (it )?one day at a time',
  // Love
  'love at first sight',
  'love is blind',
  'head over heels',
  'match made in heaven',
  '(meant|born) to be',
  '(sweep|swept) (me|you) off MY feet',
  '(take|takes|took) MY breath away',
  'cant live without (you|me|your love)',
  'made for each other',
  'hand in hand',
  'side by side',
  'two hearts (beat|beating) as one',
  '(all|everything) (i|we) (ever )?need(ed)? is you',
  'youre (my|the) one and only',
  'one and only',
  'never let (you|me) go',
  '(give|gave|giving) (you |me )?MY all',
  // Other worn phrases
  '(dreams?|wishes) come true',
  'cold as ice',
  'sharp as a knife',
  'free as a bird',
  'high as a kite',
  'deep blue sea',
  'on top of the world',
  '(whole )?world (on|upon) MY shoulders?',
  '(wear|wears|wearing) a (mask|smile)',
  'skeletons? in (MY|the) closet',
  '(actions|action) speaks? louder than words',
  'easier said than done',
  'at the end of the day',
  'when all is said and done',
  '(live|living) (a|the) lie',
  '(live|living) on the edge',
  '(live|living) in the moment',
  'only time will tell',
  'better (late )?than never',
  'what goes around comes around',
  '(wild|crazy) and free',
];

const OWNER = '(my|your|his|her|its|our|their|a|the)';

// Words that turn up in a great many songs.
const COMMON = new Set(
  (
    'alone angel angels baby babe beautiful broken crazy desire destiny dream dreams dreaming ' +
    'eternity fire flame flames forever goodbye heart hearts heartache heartbreak heaven kiss ' +
    'kisses lonely love loves loved loving lover moonlight pain paradise passion rain shine ' +
    'sky soul souls star stars sunshine tears tonight'
  ).split(' '),
);

// Words that are in many lines of any text, and sounds that are only sung.
const PLAIN = new Set(
  (
    'a about after again ah aint all am an and any are arent around as at away back be because ' +
    'been before being but by came can cannot cant cause come could couldnt did didnt do does ' +
    'doesnt doing done dont down each every for from get gets getting go goes going gone gonna ' +
    'got gotta had has have havent having he hed her here hers hes hey him his how i id if ill ' +
    'im in into is isnt it its ive just know la let lets like made make me mine more much my na ' +
    'no nor not now of off oh on one only ooh or our ours out over own put said say see she ' +
    'shed shell shes should so some still such take than that thats the their them then ' +
    'there theres these they theyll theyre theyve this those though through till to too under ' +
    'until up upon us very wanna want was wasnt we well went were weve what whats when where ' +
    'which while who whos why will with without wont would wouldnt yeah yes yet you youd youll ' +
    'your youre yours youve'
  ).split(' '),
);

// Between the words of a line there is one space, so a phrase stays inside its line.
let pattern: RegExp | null = null;
const phrases = () =>
  (pattern ??= new RegExp(
    `(?<= )(?:${PHRASES.map(p => p.replace(/MY/g, OWNER)).join('|')})(?= )`,
    'g',
  ));

/** A word as the lists have it: "burnin'" is "burning", and "can’t" is "cant". */
const plain = (word: string) =>
  word
    .toLowerCase()
    .replace(/in['’]$/, 'ing')
    .replace(/['’]/g, '');

interface Found {
  word: string;
  key: string;
  start: number;
  mark: MarkKind | null;
}

/** The words of a line with their places, where `offset` is the start of the line. */
function findWords(line: string, offset: number): Found[] {
  let from = 0;
  return splitWords(line).map(word => {
    const at = line.indexOf(word, from);
    from = at + word.length;
    return {word, key: plain(word), start: offset + at, mark: null};
  });
}

/** Marks the worn phrases in the words of a line, and returns how many there are. */
function markPhrases(words: Found[]): number {
  const text = ` ${words.map(({key}) => key).join(' ')} `;
  const matches = [...text.matchAll(phrases())];
  for (const match of matches) {
    let at = 1;
    for (const found of words) {
      if (at >= match.index! && at < match.index! + match[0].length) {
        found.mark = 'cliche';
      }
      at += found.key.length + 1;
    }
  }
  return matches.length;
}

/** Finds clichés and overused words. Lines that are not sung, such as chord names, are left out. */
export function checkLyrics(text: string): Check {
  let offset = 0;
  const lines = text.split('\n').map(line => {
    const words = isNotSung(line.trim()) ? [] : findWords(line, offset);
    offset += line.length + 1;
    return words;
  });
  let cliches = 0;
  const counts = new Map<string, number>();
  const seen = new Set<string>();
  for (const words of lines) {
    cliches += markPhrases(words);
    const keys = words.map(({key}) => key);
    const line = keys.join(' ');
    if (!seen.has(line)) {
      seen.add(line);
      new Set(keys).forEach(key => counts.set(key, (counts.get(key) ?? 0) + 1));
    }
  }
  const repeated = [...counts]
    .filter(([word, count]) => count >= OFTEN && !PLAIN.has(word))
    .sort((a, b) => b[1] - a[1]);
  const often = new Set(repeated.map(([word]) => word));

  const all = lines.flat();
  const pieces: Piece[] = [];
  let end = 0;
  const addGap = (to: number, mark: MarkKind | null) => {
    if (to > end) {
      pieces.push({text: text.slice(end, to), word: null, mark, start: end});
    }
  };
  let common = 0;
  all.forEach((found, i) => {
    if (!found.mark && COMMON.has(found.key)) {
      found.mark = 'common';
      common++;
    } else if (!found.mark && often.has(found.key)) {
      found.mark = 'repeated';
    }
    const {word, start, mark} = found;
    const isInside =
      mark === 'cliche' &&
      all[i - 1]?.mark === 'cliche' &&
      !text.slice(end, start).includes('\n');
    addGap(start, isInside ? 'cliche' : null);
    pieces.push({text: word, word, mark, start});
    end = start + word.length;
  });
  addGap(text.length, null);
  return {
    pieces,
    cliches,
    common,
    repeated: repeated.map(([key, count]) => ({
      // As the user writes it, with its apostrophe.
      word: all.find(found => found.key === key)!.word.toLowerCase(),
      lines: count,
    })),
  };
}
