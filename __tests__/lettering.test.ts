import {boundsOf} from '../src/bounds';
import {canDraw, drawName, reachOf} from '../src/lettering';

jest.mock('sn-plugin-lib', () => ({}));

test('writes all letters, accents and common characters', () => {
  const letters = 'abcdefghijklmnopqrstuvwxyz';
  for (const text of [
    letters,
    letters.toUpperCase(),
    '0123456789#&+=/()!?.,:;-',
    'àéîõüåčç ÀÉÎÕÜÅČÇ ñ øØ æœß',
    '“don’t” – so… ‘yes’',
    // With the accent as a character of its own.
    'e\u0301',
  ]) {
    expect(canDraw(text)).toBe(true);
    expect(
      drawName(text, 36)
        .flat()
        .every(p => isFinite(p.x + p.y)),
    ).toBe(true);
  }
  expect(canDraw('歌')).toBe(false);
  expect(canDraw('я')).toBe(false);
});

test('puts accents over the letter, and in place of the dot of an i', () => {
  const top = (text: string) => boundsOf(drawName(text, 100)).top;
  expect(top('é')).toBeLessThan(top('e'));
  expect(top('É')).toBeLessThan(top('E'));
  expect(boundsOf(drawName('ç', 100)).bottom).toBeGreaterThan(10);
  expect(drawName('í', 100)).toHaveLength(2);
  expect(drawName('’', 100)).toEqual(drawName("'", 100));
  expect(reachOf('歌').top).toBe(reachOf('o').top);
});
