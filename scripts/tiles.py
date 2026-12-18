"""Draws the pictures on the tiles, as assets/tiles/*.png.

Needs Pillow and Google Chrome, whose path can be given as the first argument. The pictures are
black and white, for e-ink, and the bottom fifth is under the name of the tool.
"""

import math
import pathlib
import subprocess
import sys
import tempfile

from PIL import Image

CHROME = (
    sys.argv[1]
    if len(sys.argv) > 1
    else "C:/Program Files/Google/Chrome/Application/chrome.exe"
)
OUT = pathlib.Path(__file__).parent.parent / "assets" / "tiles"
SIZE = 800


def line(x1, y1, x2, y2, width=6, color="#000"):
    return (
        f'<line x1="{x1}" y1="{y1}" x2="{x2}" y2="{y2}" stroke="{color}" '
        f'stroke-width="{width}" stroke-linecap="round"/>'
    )


def text(x, y, content, size, color="#000", extra=""):
    return (
        f'<text x="{x}" y="{y}" font-family="Georgia, serif" font-size="{size}" '
        f'font-weight="bold" fill="{color}" {extra}>{content}</text>'
    )


def stripes(x, y, width, height, step, stroke):
    """Thin lines across, as a grey that e-ink shows cleanly."""
    return "".join(
        line(x, y + i * step, x + width, y + i * step, stroke)
        for i in range(int(height / step) + 1)
    )


def lyrics():
    """A page with lines of writing, and a fountain pen."""

    def scribble(x, y, length, seed):
        path = f"M{x} {y}"
        step = 26
        for i in range(int(length / step)):
            up = 34 if (i * 7 + seed) % 5 == 0 else 18
            if (i * 3 + seed) % 8 == 7:
                path += f" m{step} 0"
            else:
                path += f" q4 {-up} 12 {-up} q8 0 2 {up} q4 4 {step - 14} 0"
        return (
            f'<path d="{path}" fill="none" stroke="#000" stroke-width="7" '
            'stroke-linecap="round" stroke-linejoin="round"/>'
        )

    rules = "".join(line(0, y, 800, y, 2) for y in range(130, 800, 90))
    words = (
        scribble(150, 124, 560, 1)
        + scribble(150, 214, 480, 4)
        + scribble(150, 304, 590, 2)
        + scribble(150, 394, 400, 6)
        + scribble(150, 484, 190, 3)
    )
    margin = line(105, 0, 105, 800, 4)
    # The nib points at the end of the last line.
    pen = """
    <g transform="translate(352 490) rotate(38)">
      <path d="M0 0 L-52 -128 Q-60 -170 -40 -200 L40 -200 Q60 -170 52 -128 Z"
        fill="#fff" stroke="#000" stroke-width="9" stroke-linejoin="round"/>
      <line x1="0" y1="-8" x2="0" y2="-112" stroke="#000" stroke-width="6"/>
      <circle cx="0" cy="-122" r="13" fill="#000"/>
      <path d="M-46 -200 L46 -200 L54 -262 L-54 -262 Z" fill="#fff" stroke="#000"
        stroke-width="9"/>
      <path d="M-60 -262 L60 -262 L72 -760 L-72 -760 Z" fill="#000"/>
      <path d="M-34 -290 L-42 -740" stroke="#fff" stroke-width="10" fill="none"/>
    </g>"""
    return rules + margin + words + pen


def forms():
    """The lines of a verse, with a block for each syllable and a letter for each rhyme."""
    rows = line(150, 0, 150, 800, 4)
    for i, (letter, count) in enumerate([("A", 8), ("B", 6), ("A", 8), ("B", 6)]):
        y = 40 + i * 152
        rows += text(78, y + 88, letter, 100, extra='text-anchor="middle"')
        for j in range(count):
            # Every second syllable is stressed.
            height = 112 if j % 2 else 56
            fill = "#000" if j % 2 else "#fff"
            rows += (
                f'<rect x="{182 + j * 74}" y="{y + 112 - height}" width="56" height="{height}" '
                f'rx="8" fill="{fill}" stroke="#000" stroke-width="7"/>'
            )
    return rows


def rhymes():
    """Words that end the same, with the ending in white on black."""
    ending = '<rect x="392" y="0" width="408" height="800" fill="#000"/>'
    words = ""
    for i, start in enumerate(["n", "l", "br", "fl", "s"]):
        y = 126 + i * 126
        words += text(376, y, start, 132, extra='text-anchor="end"')
        words += text(404, y, "ight", 132, "#fff")
    return ending + words


def thesaurus():
    """A word in the middle of others that mean nearly the same."""
    middle = (400, 320)
    others = [
        ("glad", 150, 110, 84),
        ("merry", 420, 76, 92),
        ("joyful", 668, 160, 98),
        ("cheery", 660, 430, 102),
        ("jolly", 420, 566, 84),
        ("sunny", 146, 490, 98),
        ("elated", 104, 300, 92),
    ]
    links = "".join(line(*middle, x, y, 7) for _, x, y, _ in others)
    bubbles = "".join(
        f'<ellipse cx="{x}" cy="{y}" rx="{r}" ry="56" fill="#fff" stroke="#000" '
        'stroke-width="7"/>' + text(x, y + 15, word, 46, extra='text-anchor="middle"')
        for word, x, y, r in others
    )
    centre = (
        f'<ellipse cx="{middle[0]}" cy="{middle[1]}" rx="172" ry="98" fill="#000"/>'
        + text(*(middle[0], middle[1] + 26), "happy", 88, "#fff", 'text-anchor="middle"')
    )
    return links + bubbles + centre


def themes():
    """A broken heart, a road, a night and a fire."""
    heart = """
    <g transform="translate(200 172)">
      <path d="M0 130 C-190 10 -140 -120 -60 -110 C-25 -106 -6 -80 0 -58
        C6 -80 25 -106 60 -110 C140 -120 190 10 0 130 Z" fill="#000"/>
      <path d="M2 -66 L-26 -24 L24 14 L-16 54 L4 138" fill="none" stroke="#fff"
        stroke-width="16" stroke-linejoin="miter"/>
    </g>"""
    night = """
    <rect x="400" y="0" width="400" height="340" fill="#000"/>
    <path d="M632 70 A105 105 0 1 0 712 232 A88 88 0 1 1 632 70 Z" fill="#fff"/>
    """ + "".join(
        f'<path transform="translate({x} {y}) scale({s})" fill="#fff" '
        'd="M0 -20 L5 -5 L20 0 L5 5 L0 20 L-5 5 L-20 0 L-5 -5 Z"/>'
        for x, y, s in [(470, 70, 1.3), (700, 110, 1), (742, 48, 0.8), (466, 270, 0.9), (752, 290, 1.2)]
    )
    road = """
    <g>
      <path d="M0 470 L90 400 L150 440 L240 376 L330 450 L400 410 L400 500 L0 500 Z"
        fill="none" stroke="#000" stroke-width="8" stroke-linejoin="round"/>
      <path d="M0 500 H400 V800 H0 Z" fill="#fff" stroke="#000" stroke-width="8"/>
      <path d="M186 500 L214 500 L420 800 L-20 800 Z" fill="#000"/>
      <path d="M200 520 V546 M200 570 V606 M200 636 V800" stroke="#fff" stroke-width="10"/>
    </g>"""
    fire = """
    <rect x="400" y="340" width="400" height="460" fill="#fff"/>
    <path d="M600 372 C620 440 706 470 700 566 C696 640 650 668 600 668
      C546 668 500 636 500 566 C500 520 530 500 536 456 C560 476 568 496 570 516
      C596 480 606 430 600 372 Z" fill="#000"/>
    <path d="M604 520 C612 560 648 572 644 612 C641 640 624 652 602 652
      C578 652 560 638 560 610 C560 584 584 570 604 520 Z" fill="#fff"/>"""
    cross = line(400, 0, 400, 800, 8) + line(0, 340, 800, 340, 8)
    return heart + night + road + fire + cross


def settings():
    """A metronome, with the signatures of a staff behind it."""
    staff = "".join(line(0, y, 800, y, 4) for y in range(150, 331, 45))
    time = (
        text(70, 238, "4", 118, extra='text-anchor="middle"')
        + text(70, 328, "4", 118, extra='text-anchor="middle"')
        + "".join(text(x, y, "♯", 120) for x, y in [(590, 190), (650, 258), (710, 176)])
    )
    ticks = "".join(
        line(378, y, 422, y, 5) for y in range(190, 480, 36)
    )
    metronome = f"""
    <path d="M330 60 L470 60 L600 650 L200 650 Z" fill="#fff" stroke="#000"
      stroke-width="14" stroke-linejoin="round"/>
    {ticks}
    <path d="M226 530 L574 530 L600 650 L200 650 Z" fill="#000"/>
    <g transform="rotate(24 400 540)">
      <line x1="400" y1="540" x2="400" y2="30" stroke="#000" stroke-width="13"
        stroke-linecap="round"/>
      <path d="M360 170 L440 170 L426 240 L374 240 Z" fill="#000" stroke="#fff"
        stroke-width="6"/>
    </g>
    <circle cx="400" cy="592" r="22" fill="#fff"/>"""
    return staff + time + metronome


def chords():
    """The neck of a guitar with a G chord."""
    left, right, top, gap = 130, 670, 96, 168
    strings = [left + i * (right - left) / 5 for i in range(6)]
    neck = f'<rect x="{left - 44}" y="{top}" width="{right - left + 88}" height="720" fill="#fff" stroke="#000" stroke-width="8"/>'
    sides = f'<rect width="{left - 44}" height="800" fill="#000"/><rect x="{right + 44}" width="200" height="800" fill="#000"/>'
    nut = f'<rect x="{left - 44}" y="{top - 22}" width="{right - left + 88}" height="30" fill="#000"/>'
    frets = "".join(
        line(left - 40, top + i * gap, right + 40, top + i * gap, 10) for i in range(1, 5)
    )
    wires = "".join(
        line(x, 0, x, 800, 13 - 2 * i) for i, x in enumerate(strings)
    )
    dots = "".join(
        f'<circle cx="{strings[string]}" cy="{top + (fret - 0.5) * gap}" r="54" fill="#000" stroke="#fff" stroke-width="8"/>'
        + text(strings[string], top + (fret - 0.5) * gap + 22, finger, 64, "#fff", 'text-anchor="middle"')
        for string, fret, finger in [(1, 2, "1"), (0, 3, "2"), (5, 3, "3")]
    )
    return neck + sides + nut + frets + wires + dots


def sequences():
    """Bars with chords and strums."""

    def arrow(x, y, is_up, height=96):
        tip, end = (y, y + height) if is_up else (y + height, y)
        back = tip + (34 if is_up else -34)
        return line(x, end, x, back, 11) + (
            f'<path d="M{x - 22} {back} L{x + 22} {back} L{x} {tip} Z" fill="#000"/>'
        )

    rows = ""
    for row, (first, second) in enumerate([("G", "D"), ("Em", "C")]):
        top = 40 + row * 306
        for column, name in enumerate([first, second]):
            x = 30 + column * 380
            is_black = (row + column) % 3 == 0
            rows += (
                f'<rect x="{x}" y="{top}" width="360" height="276" rx="18" fill="#fff" '
                'stroke="#000" stroke-width="9"/>'
                f'<path d="M{x} {top + 132} V{top + 18} Q{x} {top} {x + 18} {top} H{x + 342} '
                f'Q{x + 360} {top} {x + 360} {top + 18} V{top + 132} Z" '
                f'fill="{"#000" if is_black else "#fff"}" stroke="#000" stroke-width="9"/>'
                + text(x + 30, top + 102, name, 108, "#fff" if is_black else "#000")
            )
            for i, up in enumerate([False, False, True, True, False, True]):
                rows += arrow(x + 42 + i * 55, top + 156, up)
    return rows


def songs():
    """A record."""
    middle = (400, 336)
    grooves = "".join(
        f'<circle cx="{middle[0]}" cy="{middle[1]}" r="{r}" fill="none" stroke="#fff" stroke-width="{w}"/>'
        for r, w in [(282, 3), (262, 3), (242, 5), (220, 3), (200, 3), (180, 5), (160, 3)]
    )

    def shine(start, end):
        points = [
            (middle[0] + r * math.cos(a), middle[1] + r * math.sin(a))
            for r, a in [(300, start), (300, end), (140, end), (140, start)]
        ]
        return f'<path d="M{" L".join(f"{x:.0f} {y:.0f}" for x, y in points)} Z" fill="#fff"/>'

    note = """
    <g transform="translate(400 336)" fill="#000">
      <ellipse cx="-30" cy="46" rx="26" ry="19" transform="rotate(-20 -30 46)"/>
      <ellipse cx="44" cy="30" rx="26" ry="19" transform="rotate(-20 44 30)"/>
      <path d="M-14 44 V-46 L68 -64 V28 H56 V-28 L-2 -14 V44 Z"/>
    </g>"""
    return (
        stripes(0, 10, 800, 800, 22, 3)
        + f'<circle cx="{middle[0]}" cy="{middle[1]}" r="322" fill="#fff"/>'
        + f'<circle cx="{middle[0]}" cy="{middle[1]}" r="308" fill="#000"/>'
        + grooves
        + shine(-0.95, -0.72)
        + shine(math.pi - 0.95, math.pi - 0.72)
        + f'<circle cx="{middle[0]}" cy="{middle[1]}" r="122" fill="#fff"/>'
        + note
    )


def performance():
    """A music stand with a lead sheet, and an arrow for the scrolling."""
    sheet = '<rect x="150" y="50" width="440" height="380" fill="#fff" stroke="#000" stroke-width="10"/>'
    rows = ""
    for i, y in enumerate([130, 230, 330]):
        rows += text(190 + (i % 2) * 120, y - 22, "GCD"[i], 40)
        rows += line(190, y + 14, 550, y + 14, 12)
    stand = (
        '<rect x="130" y="430" width="480" height="28" fill="#000"/>'
        + line(370, 458, 370, 600, 14)
        + line(370, 600, 270, 636, 12)
        + line(370, 600, 470, 636, 12)
        + line(370, 600, 370, 636, 12)
    )
    arrow = line(690, 110, 690, 360, 14) + (
        '<path d="M650 340 L690 400 L730 340 Z" fill="#000"/>'
    )
    return sheet + rows + stand + arrow


OUT.mkdir(parents=True, exist_ok=True)
with tempfile.TemporaryDirectory() as folder:
    for draw in [
        lyrics,
        forms,
        rhymes,
        thesaurus,
        themes,
        settings,
        chords,
        sequences,
        songs,
        performance,
    ]:
        name = draw.__name__
        page = pathlib.Path(folder) / f"{name}.html"
        shot = pathlib.Path(folder) / f"{name}.png"
        page.write_text(
            '<!doctype html><meta charset="utf-8"><style>body{margin:0}svg{display:block}</style>'
            f'<svg xmlns="http://www.w3.org/2000/svg" width="{SIZE}" height="{SIZE}" '
            f'viewBox="0 0 800 800"><rect width="800" height="800" fill="#fff"/>{draw()}</svg>',
            encoding="utf8",
        )
        subprocess.run(
            [
                CHROME,
                "--headless=new",
                "--disable-gpu",
                "--hide-scrollbars",
                f"--user-data-dir={folder}/profile",
                f"--window-size={SIZE},{SIZE + 200}",
                f"--screenshot={shot}",
                page.as_uri(),
            ],
            check=True,
            capture_output=True,
        )
        # 16 greys keep the edges smooth and the file small.
        picture = Image.open(shot).convert("L").crop((0, 0, SIZE, SIZE))
        picture.quantize(16).save(OUT / f"{name}.png", optimize=True)
        print(name, (OUT / f"{name}.png").stat().st_size)
