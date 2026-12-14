import type {Point, Rect} from 'sn-plugin-lib';

// Simple letters, 6 wide and 10 high.
const LETTERS: Record<string, string> = {
  A: '0,10 3,0 6,10|1,7 5,7',
  C: '6,2 4,0 1,1 0,5 1,9 4,10 6,8',
  D: '0,0 0,10|0,0 5,2 5,8 0,10',
  F: '5,0 0,0 0,10|0,5 4,5',
  G: '6,2 4,0 1,1 0,5 1,9 5,10 6,6 4,6',
  B: '0,0 0,10|0,0 5,2 0,5 6,7 0,10',
  m: '0,4 0,10|0,5 2,4 3,10|3,5 5,4 6,10',
  '7': '0,0 6,0 2,10',
  '#': '2,1 1,9|5,1 4,9|0,3 6,3|0,7 6,7',
  '/': '5,-1 0,11',
  '|': '0,-2 0,12',
  o: '3,4 0,6 1,10 5,9 5,5 3,4',
  i: '1,4 1,10|1,1 1,2',
  f: '4,0 2,1 2,10|0,4 4,4',
};

/** Text as handwriting. Letters are `height` pixels high. */
export function write(
  text: string,
  left: number,
  top: number,
  height = 70,
): Point[][] {
  const scale = height / 10;
  return Array.from(text).flatMap((letter, i) =>
    (LETTERS[letter]?.split('|') ?? []).map(stroke =>
      stroke.split(' ').map(pair => {
        const [x, y] = pair.split(',').map(Number);
        return {x: left + (x + i * 8) * scale, y: top + y * scale};
      }),
    ),
  );
}

export const overlaps = (a: Rect, b: Rect) =>
  a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;
