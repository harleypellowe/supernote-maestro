import {
  barsText,
  chordsOverLyrics,
  detailsOf,
  type Sheet,
} from './exportSong';

// A4 in points, which is what most of the world prints on.
const PAGE = {width: 595.28, height: 841.89};
const MARGIN = 56;
const FOOTER = 32; // From the bottom edge to the footer.

type Font = 'title' | 'text' | 'mono' | 'monoBold';
// The standard fonts, which every PDF reader has, so nothing has to be embedded.
const FONTS: Record<Font, string> = {
  title: 'Helvetica-Bold',
  text: 'Helvetica',
  mono: 'Courier',
  monoBold: 'Courier-Bold',
};
const FONT_ORDER: Font[] = ['title', 'text', 'mono', 'monoBold'];

interface Run {
  font: Font;
  size: number;
  text: string;
  /** From the top of the page to the baseline. */
  y: number;
}

/** Lines that must stay on the same page, such as chords and the lyrics under them. */
interface Block {
  lines: {font: Font; size: number; text: string; height: number}[];
  /** Space over it, unless it starts a page. */
  before: number;
  /** Keeps it on the page of the block after it, as a heading. */
  keepWithNext?: boolean;
}

const MONO = 11;
const CHORD_HEIGHT = 13;
const LYRIC_HEIGHT = 16;

/** About how many characters of a font fit into a width. Courier is exact. */
const charsIn = (width: number, font: Font, size: number) =>
  Math.floor(width / (size * (font.startsWith('mono') ? 0.6 : 0.62)));

/** Breaks a text into lines at spaces, so that it fits. */
function wrap(text: string, chars: number): string[] {
  const lines: string[] = [];
  let line = '';
  for (const word of text.split(' ')) {
    if (line && line.length + 1 + word.length > chars) {
      lines.push(line);
      line = word;
    } else {
      line = line ? `${line} ${word}` : word;
    }
  }
  return [...lines, line];
}

function blocksOf(sheet: Sheet): Block[] {
  const width = PAGE.width - 2 * MARGIN;
  const text = (font: Font, size: number, value: string, height: number) =>
    wrap(value, charsIn(width, font, size)).map(line => ({
      font,
      size,
      text: line,
      height,
    }));
  const blocks: Block[] = [
    {lines: text('title', 22, sheet.title, 28), before: 0},
  ];
  if (sheet.subtitle) {
    blocks.push({lines: text('text', 14, sheet.subtitle, 20), before: 2});
  }
  const details = detailsOf(sheet);
  if (details.length > 0) {
    blocks.push({
      lines: details.flatMap(line => text('text', 11, line, 15)),
      before: 6,
    });
  }
  for (const section of sheet.sections) {
    blocks.push({
      lines: text(
        'title',
        13,
        section.name +
          (section.timeSignature ? ` (${section.timeSignature})` : ''),
        18,
      ),
      before: 20,
      keepWithNext: true,
    });
    for (const line of section.lines) {
      if (line.kind === 'bars') {
        blocks.push({
          lines: [
            {
              font: 'monoBold',
              size: MONO,
              text: barsText(line.bars),
              height: LYRIC_HEIGHT,
            },
          ],
          before: 2,
        });
      } else {
        const [chords, lyrics] = chordsOverLyrics(line.segments);
        blocks.push({
          lines: [
            ...(chords
              ? [
                  {
                    font: 'monoBold' as const,
                    size: MONO,
                    text: chords,
                    height: CHORD_HEIGHT,
                  },
                ]
              : []),
            {font: 'mono', size: MONO, text: lyrics, height: LYRIC_HEIGHT},
          ],
          before: 2,
        });
      }
    }
  }
  return blocks;
}

/** Puts the blocks onto pages. */
function paginate(blocks: Block[]): Run[][] {
  const bottom = PAGE.height - MARGIN;
  const heightOf = (block: Block) =>
    block.lines.reduce((sum, line) => sum + line.height, 0);
  const pages: Run[][] = [[]];
  let y = MARGIN;
  blocks.forEach((block, i) => {
    const isTop = pages[pages.length - 1].length === 0;
    let needed = (isTop ? 0 : block.before) + heightOf(block);
    // A heading needs room for the first line after it.
    if (block.keepWithNext && blocks[i + 1]) {
      needed += blocks[i + 1].before + heightOf(blocks[i + 1]);
    }
    if (!isTop && y + needed > bottom) {
      pages.push([]);
      y = MARGIN;
    }
    if (pages[pages.length - 1].length > 0) {
      y += block.before;
    }
    for (const line of block.lines) {
      // The baseline is about four fifths down the line.
      pages[pages.length - 1].push({
        font: line.font,
        size: line.size,
        text: line.text,
        y: y + line.height * 0.8,
      });
      y += line.height;
    }
  });
  return pages;
}

// What Windows-1252 has between 0x80 and 0x9f, which is what the standard fonts use.
const WIN_ANSI: Record<string, number> = {
  '€': 0x80, '‚': 0x82, 'ƒ': 0x83, '„': 0x84, '…': 0x85, '†': 0x86, '‡': 0x87,
  'ˆ': 0x88, '‰': 0x89, 'Š': 0x8a, '‹': 0x8b, 'Œ': 0x8c, 'Ž': 0x8e, '‘': 0x91,
  '’': 0x92, '“': 0x93, '”': 0x94, '•': 0x95, '–': 0x96, '—': 0x97, '˜': 0x98,
  '™': 0x99, 'š': 0x9a, '›': 0x9b, 'œ': 0x9c, 'ž': 0x9e, 'Ÿ': 0x9f,
  '♯': 0x23, '♭': 0x62, // As # and b, which is how chords are written anyway.
};

/**
 * A text as the bytes of Windows-1252, one character for each byte. Characters that it does
 * not have become "?".
 */
export function winAnsi(text: string): string {
  let normal = text;
  try {
    normal = text.normalize('NFC');
  } catch {
    // Without normalize, accents that are separate characters become "?".
  }
  return [...normal]
    .map(char => {
      const code = char.codePointAt(0)!;
      if ((code >= 0x20 && code < 0x7f) || (code >= 0xa0 && code <= 0xff)) {
        return char;
      }
      const mapped = WIN_ANSI[char];
      return mapped ? String.fromCharCode(mapped) : '?';
    })
    .join('');
}

const pdfString = (text: string) =>
  `(${winAnsi(text).replace(/[\\()]/g, match => `\\${match}`)})`;

const number = (value: number) => String(Math.round(value * 100) / 100);

/**
 * The song as a PDF of A4 pages, as a string with one character for each byte, to be
 * written as Latin-1.
 */
export function toPdf(sheet: Sheet): string {
  const pages = paginate(blocksOf(sheet));
  const objects: string[] = [];
  const add = (body: string) => objects.push(body);
  // 1 is the catalog, 2 the page tree, 3 the information, and then the fonts.
  const fontId = (font: Font) => 4 + FONT_ORDER.indexOf(font);
  const firstPage = 4 + FONT_ORDER.length;
  add('<< /Type /Catalog /Pages 2 0 R >>');
  add(
    `<< /Type /Pages /Kids [${pages
      .map((_, i) => `${firstPage + 2 * i} 0 R`)
      .join(' ')}] /Count ${pages.length} >>`,
  );
  add(`<< /Title ${pdfString(sheet.title)} /Producer (Maestro) >>`);
  for (const font of FONT_ORDER) {
    add(
      `<< /Type /Font /Subtype /Type1 /BaseFont /${FONTS[font]} /Encoding /WinAnsiEncoding >>`,
    );
  }
  const fonts = FONT_ORDER.map(
    (font, i) => `/F${i + 1} ${fontId(font)} 0 R`,
  ).join(' ');
  pages.forEach((runs, i) => {
    // Only if there is more than one page.
    const footer: Run = {
      font: 'text',
      size: 9,
      text: `${sheet.title} · Page ${i + 1} of ${pages.length}`,
      y: PAGE.height - FOOTER,
    };
    const content = [...runs, ...(pages.length > 1 ? [footer] : [])]
      .filter(run => run.text.length > 0)
      .map(
        run =>
          `BT /F${FONT_ORDER.indexOf(run.font) + 1} ${run.size} Tf ${number(
            MARGIN,
          )} ${number(PAGE.height - run.y)} Td ${pdfString(run.text)} Tj ET`,
      )
      .join('\n');
    add(
      `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${number(
        PAGE.width,
      )} ${number(PAGE.height)}] /Resources << /Font << ${fonts} >> >> /Contents ${
        firstPage + 2 * i + 1
      } 0 R >>`,
    );
    add(`<< /Length ${content.length} >>\nstream\n${content}\nendstream`);
  });

  // The characters over 127 in the second line tell programs that the file is binary.
  let out = '%PDF-1.4\n%âãÏÓ\n';
  const offsets = objects.map((body, i) => {
    const offset = out.length;
    out += `${i + 1} 0 obj\n${body}\nendobj\n`;
    return offset;
  });
  const xref = out.length;
  out += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  out += offsets
    .map(offset => `${String(offset).padStart(10, '0')} 00000 n \n`)
    .join('');
  out += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R /Info 3 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  return out;
}
