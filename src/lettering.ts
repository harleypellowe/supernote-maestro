import type {Point} from 'sn-plugin-lib';
import {boundsOf} from './bounds';
import {densify} from './diagram';

// A single-line font for chord names and other words. A letter is a list of strokes of "x,y" points, where
// y 0 is the top of a capital and 10 the line it stands on. "~" marks a curve: its corners
// get rounded.
const GLYPHS: Record<string, string> = {
  A: '0,10 3,0 6,10|1,7 5,7',
  B: '0,5 0,0 0,10|~0,0 5,0 5,5 0,5|~0,5 6,5 6,10 0,10',
  C: '~6,2 5,0 0,0 0,10 5,10 6,8',
  D: '0,0 0,10|~0,0 6,0 6,10 0,10',
  E: '5,0 0,0 0,10 5,10|0,5 4,5',
  F: '5,0 0,0 0,10|0,5 4,5',
  G: '~6,2 5,0 0,0 0,10 6,10 6,6|6,6 3.5,6',
  H: '0,0 0,10|6,0 6,10|0,5 6,5',
  I: '0,0 3,0 1.5,0 1.5,10 0,10 3,10',
  J: '~5,0 5,7 5,10 0,10 0,7',
  K: '0,0 0,10|6,0 0,6|2,4 6,10',
  L: '0,0 0,10 5,10',
  M: '0,10 0,0 4,7 8,0 8,10',
  N: '0,10 0,0 6,10 6,0',
  O: '~3.5,0 0,0 0,10 7,10 7,0 3.5,0',
  P: '0,0 0,10|~0,0 6,0 6,6 0,6',
  Q: '~3.5,0 0,0 0,10 7,10 7,0 3.5,0|4.5,7.5 7,10.5',
  R: '0,0 0,10|~0,0 6,0 6,5 0,5|3,5 6,10',
  S: '~6,2 5,0 0,0 0,5 6,5 6,10 1,10 0,8',
  T: '0,0 6,0|3,0 3,10',
  U: '~0,0 0,6 0,10 6,10 6,6 6,0',
  V: '0,0 3,10 6,0',
  W: '0,0 2,10 4.5,2 7,10 9,0',
  X: '0,0 6,10|6,0 0,10',
  Y: '0,0 3,5 6,0|3,5 3,10',
  Z: '0,0 6,0 0,10 6,10',
  '0': '~3,0 0,0 0,10 6,10 6,0 3,0',
  '1': '1,2 3,0 3,10',
  '2': '~0,2 0,0 6,0 6,4 3,7 0,10|0,10 6,10',
  '3': '~0,1 1,0 6,0 6,5 2,5|~2,5 6,5 6,10 1,10 0,9',
  '4': '4,10 4,0 0,7 6,7',
  '5': '6,0 1,0 0,5|~0,5 1,4 6,4 6,10 1,10 0,9',
  '6': '~5,0 2,1 0,5 0,10 6,10 6,5 1,5 0,7',
  '7': '0,0 6,0 2,10',
  '8': '~3,5 0,5 0,0 6,0 6,5 3,5|~3,5 0,5 0,10 6,10 6,5 3,5',
  '9': '~6,3 5,5 0,5 0,0 6,0 6,5 4,9 1,10',
  '#': '2,1 1.2,9|4.8,1 4,9|0,3.5 6,3.5|0,6.5 6,6.5',
  a: '~5,4 0,4 0,10 5,10 5,6|5,4 5,10',
  b: '0,0 0,10|~0,6 0,4 5,4 5,10 0,10 0,8',
  c: '~5,5 4,4 0,4 0,10 4,10 5,9',
  d: '5,0 5,10|~5,6 5,4 0,4 0,10 5,10 5,8',
  e: '~0,7 5,7 5,4 0,4 0,10 4,10 5,9',
  f: '~4,0 1.5,0 1.5,10|0,4 3.5,4',
  g: '~5,6 5,4 0,4 0,10 5,10 5,8|~5,4 5,11 5,13 1,13 0,12',
  h: '0,0 0,10|~0,6 1,4 5,4 5,7 5,10',
  i: '1,4 1,10|1,1 1,1.6',
  j: '~3,4 3,11 3,13 1,13 0,12|3,1 3,1.6',
  k: '0,0 0,10|4.5,4 0,8|1.5,7 4.5,10',
  l: '1,0 1,10',
  m: '0,4 0,10|~0,6 1,4 4,4 4,7 4,10|~4,6 5,4 8,4 8,7 8,10',
  n: '0,4 0,10|~0,6 1,4 5,4 5,7 5,10',
  o: '~2.5,4 0,4 0,10 5,10 5,4 2.5,4',
  p: '0,4 0,13|~0,6 0,4 5,4 5,10 0,10 0,8',
  q: '5,4 5,13|~5,6 5,4 0,4 0,10 5,10 5,8',
  r: '0,4 0,10|~0,7 1,4 4,4',
  s: '~5,5 4,4 0,4 0,7 5,7 5,10 1,10 0,9',
  t: '~1.5,1 1.5,10 3.5,10|0,4 3.5,4',
  u: '~0,4 0,7 0,10 4,10 5,8|5,4 5,10',
  v: '0,4 2.5,10 5,4',
  w: '0,4 1.75,10 3.5,5 5.25,10 7,4',
  x: '0,4 5,10|5,4 0,10',
  y: '0,4 2.5,10|5,4 1.5,13',
  z: '0,4 5,4 0,10 5,10',
  "'": '1,0 0.6,3',
  ',': '1,9.5 0.3,12',
  '-': '0,7 4,7',
  '.': '1,9.4 1,10',
  ':': '1,5 1,5.6|1,9.4 1,10',
  ';': '1,5 1,5.6|1,9.5 0.3,12',
  '!': '1,0 1,7|1,9.4 1,10',
  '?': '~0,2 0,0 5,0 5,4 2.5,5 2.5,7|2.5,9.4 2.5,10',
  '"': '0.5,0 0.5,3|2.5,0 2.5,3',
  '/': '4,0 0,11',
  '(': '~3,-1 0,2 0,8 3,11',
  ')': '~0,-1 3,2 3,8 0,11',
  '&': '~6,10 1,3 1,0 4,0 4,3 0,6 0,10 4,10 6,6',
  '+': '0,6 5,6|2.5,3.5 2.5,8.5',
  '=': '0,5 5,5|0,8 5,8',
  ø: '~2.5,4 0,4 0,10 5,10 5,4 2.5,4|5,3 0,11',
  Ø: '~3,0 0,0 0,10 6,10 6,0 3,0|6.5,-1 -0.5,11',
};
// Accents by their Unicode character, with the middle of the letter at x 0 and its top at y 0.
const ACCENTS: Record<string, string> = {
  '\u0300': '-1.5,-2.6 0.5,-1',
  '\u0301': '1.5,-2.6 -0.5,-1',
  '\u0302': '-1.5,-1 0,-2.6 1.5,-1',
  '\u0303': '~-2,-1.2 -1,-2.8 1,-0.8 2,-2.4',
  '\u0308': '-1.2,-2.2 -1.2,-1.6|1.2,-2.2 1.2,-1.6',
  '\u030a': '~0,-2.8 -1.4,-2.8 -1.4,-0.8 1.4,-0.8 1.4,-2.8 0,-2.8',
  '\u030c': '-1.5,-2.6 0,-1 1.5,-2.6',
  // Under the letter, which stands 10 lower than the top of a capital.
  '\u0327': '~0,0 1.2,1 0.8,2.6 -1,2.4',
};
const CEDILLA = '\u0327';
// Written with other characters.
const OTHERS: Record<string, string> = {
  '‘': "'",
  '’': "'",
  '“': '"',
  '”': '"',
  '–': '-',
  '—': '-',
  '…': '...',
  æ: 'ae',
  Æ: 'AE',
  œ: 'oe',
  Œ: 'OE',
  ß: 'ss',
};
const HEIGHT = 10;
const GAP = 2;
const SPACE = 3;

/** The letters to write, each followed by its accents. */
const lettersOf = (text: string): string[][] =>
  [...text]
    .flatMap(character => [...(OTHERS[character] ?? character)])
    .map(character => [...character.normalize('NFD')]);

const isKnown = ([letter, ...accents]: string[]) =>
  letter in GLYPHS && accents.every(accent => accent in ACCENTS);

/** True if `drawName` can write every character of the text. */
export const canDraw = (text: string) =>
  lettersOf(text.normalize('NFC')).every(
    letter => letter[0] === ' ' || isKnown(letter),
  );

/** The strokes of a letter, as in GLYPHS. */
function glyphOf([letter, ...accents]: string[]): Point[][] {
  const strokes = GLYPHS[letter].split('|').map(parseStroke);
  const above = accents.filter(accent => accent !== CEDILLA);
  const isDotted = letter === 'i' || letter === 'j';
  // An accent takes the place of the dot.
  const body = isDotted && above.length > 0 ? strokes.slice(0, 1) : strokes;
  const box = boundsOf(body);
  const middle = (box.left + box.right) / 2;
  return [
    ...body,
    ...accents.flatMap(accent =>
      ACCENTS[accent].split('|').map(stroke =>
        parseStroke(stroke).map(({x, y}) => ({
          x: x + middle,
          y: y + (accent === CEDILLA ? HEIGHT : box.top),
        })),
      ),
    ),
  ];
}

/**
 * Where a word reaches when its capitals are 1 high and it stands on y 0, so that the size
 * of a handwritten word can be told from its letters: "on" is lower than "old".
 */
export function reachOf(word: string): {top: number; bottom: number} {
  const known = [...word]
    .map(c => (canDraw(c) && c !== ' ' ? c : /[A-Z0-9]/.test(c) ? 'A' : 'o'))
    .join('');
  const {top, bottom} = boundsOf(drawName(known, 100));
  return {top: top / 100, bottom: bottom / 100};
}

/**
 * Writes a chord name as pen strokes, with its left edge at x 0 and standing on y 0.
 * Capitals are `height` pixels high. With a `stretch` below 1, the letters are narrower.
 */
export function drawName(name: string, height: number, stretch = 1): Point[][] {
  const scale = height / HEIGHT;
  const strokes: Point[][] = [];
  let left = 0;
  for (const letter of lettersOf(name.normalize('NFC'))) {
    if (letter[0] === ' ') {
      left += SPACE;
      continue;
    }
    const glyph = glyphOf(letter);
    for (const stroke of glyph) {
      const points = stroke.map(({x, y}) => ({
        x: (left + x) * scale * stretch,
        y: (y - HEIGHT) * scale,
      }));
      strokes.push(densify(points));
    }
    left += Math.max(...glyph.flat().map(p => p.x)) + GAP;
  }
  return strokes;
}

function parseStroke(text: string): Point[] {
  const points = text
    .replace('~', '')
    .split(' ')
    .map(pair => {
      const [x, y] = pair.split(',').map(Number);
      return {x, y};
    });
  return text.startsWith('~') ? round(round(round(points))) : points;
}

/** Chaikin's method: cuts every corner, keeping the two ends. */
function round(points: Point[]): Point[] {
  const at = (a: Point, b: Point, t: number) => ({
    x: a.x + (b.x - a.x) * t,
    y: a.y + (b.y - a.y) * t,
  });
  const cut = points
    .slice(1)
    .flatMap((p, i) => [at(points[i], p, 0.25), at(points[i], p, 0.75)]);
  return [points[0], ...cut.slice(1, -1), points[points.length - 1]];
}
