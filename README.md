# Maestro: songwriting tools for Supernote

Lasso handwritten chord names, tap **Chords**, and Maestro draws a guitar chord diagram for each one
into your note as pen strokes.

**This is an early version.** It has had a first successful try on a Supernote, but no thorough testing
yet.

## What it does

* Reads major, minor, 5, 6, 7, 9, 11, 13, maj7, sus, add9, dim, aug and altered chords, and slash
  chords such as `G/B`. Chord names with `b` or `#` work, too.
* Shows you every chord before it draws anything. Tap one to choose another shape,
  correct it or leave it out.
* Puts each diagram **under** its chord name, as songbooks do. If something is written there, such as
  the lyrics, it goes **over** the name. It never draws over your writing. If there is no room, it says
  so and adds nothing.

Diagrams are for standard tuning. Maestro starts with one shape for each chord, usually the most common
one. Tap the chord to pick from up to eight, such as an easier version or one further up the neck.
Your choice applies to that one diagram, so the same chord can have different shapes in a song.

Tick **Default for G in this note** to start with your shape whenever you use that chord in the same note.
Other notes are not affected, and you can still choose another shape for a single diagram. To go back to
the usual shape, remove the tick from your default. Maestro finds the defaults by the folder and name of
the note, so **renaming or moving a note loses them**, and a new note with the same name in the same folder
picks up the old ones. Two names for the same chord, such as `Db` and `C#`, share one default.

**Undo does not remove the diagrams.** They stay selected where possible, so that you can delete them
right away. Otherwise, lasso them or use the eraser.

## Install

1. Download `Maestro.snplg` from the
   [releases page](https://github.com/harleypellowe/supernote-maestro/releases).
2. Copy it to the `MyStyle` folder on your Supernote.
3. On the Supernote, open **Settings > Apps > Plugins > Add Plugin** and choose it.

To update, install the new version over the old one.

## Privacy

Maestro has no internet permission. It passes the selected writing to the handwriting recognition of
the Supernote. It needs permission to read files for your selection, and to write files for the diagrams.

Your default shapes stay in Maestro's own folder on the Supernote, together with the folder and name of the
note they belong to.

## Development

```bash
npm install
npm test
npm run typecheck
npm run build:plugin   # creates build/outputs/Maestro.snplg
```

This is an independent project, not made or endorsed by Supernote. MIT license. The packages inside the
plugin keep their own licenses, which are in `THIRD_PARTY_LICENSES.txt` on the releases page.
