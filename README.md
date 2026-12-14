# Maestro: songwriting tools for Supernote

Lasso handwritten chord names, tap **Chords**, and Maestro draws a guitar chord diagram for each one
into your note as pen strokes.

**Version 0.1.0 is an early test build.** It has had a first successful try on a Supernote, but no
thorough testing yet.

## What it does

* Reads major, minor, 5, 6, 7, 9, 11, 13, maj7, sus, add9, dim, aug and altered chords, and slash
  chords such as `G/B`. Chord names with `b` or `#` work, too.
* Shows you every chord before it draws anything. Tap one to correct it or leave it out.
* Puts each diagram **under** its chord name, as songbooks do. If something is written there, such as
  the lyrics, it goes **over** the name. It never draws over your writing. If there is no room, it says
  so and adds nothing.

Diagrams are for standard tuning. There is one shape for each chord, usually the most common one.

**Undo does not remove the diagrams.** They stay selected where possible, so that you can delete them
right away. Otherwise, lasso them or use the eraser.

## Install

1. Copy `Maestro.snplg` to the `MyStyle` folder on your Supernote.
2. Open **Settings > Apps > Plugins > Add Plugin** and choose it.

## Privacy

Maestro has no internet permission. It passes the selected writing to the handwriting recognition of
the Supernote. It needs permission to read files for your selection, and to write files for the diagrams.

## Development

```bash
npm install
npm test
npm run typecheck
npm run build:plugin   # creates build/outputs/Maestro.snplg
```

This is an independent project, not made or endorsed by Supernote. MIT license.
