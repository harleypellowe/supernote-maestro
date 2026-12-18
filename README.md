# Bard: poetry and songwriting tools for Supernote

Write lyrics and chord names by hand, lasso them and tap **Bard**. It finds rhymes and other words, counts syllables and compares your lines
with a form such as common meter, a haiku or a limerick. It draws chord diagrams into your note as pen strokes, for guitar,
ukulele, banjo or mandolin, and divides your song into bars.

## Contents

* [What it does](#what-it-does)
  * [Open Bard](#open-bard)
  * [Type lyrics and chords](#type-lyrics-and-chords)
  * [Song settings](#song-settings)
  * [Chord diagrams](#chord-diagrams)
  * [Chords that are misread](#chords-that-are-misread)
  * [Instruments](#instruments)
  * [Other tunings](#other-tunings)
  * [Capo](#capo)
  * [The key](#the-key)
  * [Tempo](#tempo)
  * [Time signature](#time-signature)
  * [Ideas for chords](#ideas-for-chords)
  * [Transposing](#transposing)
  * [Words for your lyrics](#words-for-your-lyrics)
  * [Find clichés](#find-clichés)
  * [Rhyming Dictionary](#rhyming-dictionary)
  * [Thesaurus](#thesaurus)
  * [Themes](#themes)
  * [Forms](#forms)
  * [Sections](#sections)
  * [Songs](#songs)
  * [Perform](#perform)
  * [Undo](#undo)
* [Install](#install)
* [Support](#support)
* [Privacy](#privacy)
* [Security](#security)
* [Development](#development)

## What it does

* Reads major, minor, 5, 6, 7, 9, 11, 13, maj7, sus, add9, dim, aug and altered chords, and slash
  chords such as `G/B`. Chord names with `b` or `#` work, too.
* Shows you every chord before it draws anything. Tap one to choose another shape,
  correct it or ignore it.
* Draws the diagrams for the instrument you choose.
* Transposes the chords, and replaces the handwritten names with the new ones.
* Finds the key of the song and the role of each chord in it. You can choose another key.
* Finds a capo position that makes the chords easier to play.
* Remembers the tempo of the song in beats per minute (BPM) and its time signature, and writes them over the first chord.
* Suggests chords that could come next, or that could replace one, and writes them into the note.
* Has a rhyming dictionary, a thesaurus, and words for themes such as lost love.
* Divides a song into bars, with chords, strumming and lyrics in each, and keeps them with the note.
* Puts those sections in order as a song, with several versions to compare.
* Exports a song as a PDF, a ChordPro file or plain text, with the chords over the lyrics.
* Shows a song as a lead sheet to play from, which can scroll by itself, with a metronome that clicks through Bluetooth.
* Puts each diagram **under** its chord name, as songbooks do. If something is written there, such as
  the lyrics, it goes **over** the name. It never draws over your writing. If there is no room, it says
  so and adds nothing.

### Open Bard

There is one **Bard** button in the toolbar of the note, and one in the toolbar that appears when you lasso something. Both
open the same screen. It has two tabs, with a tile for each tool:

| Tab | Tile | What it is for |
| --- | --- | --- |
| **Text** | **My text** | All your lyrics in one box |
| | **Forms** | The syllables and rhymes of each line, compared with a form |
| | **Rhyming Dictionary** | Rhymes for a word of your lyrics, or any other |
| | **Thesaurus** | Words that mean the same, nearly the same or the opposite |
| | **Themes** | Words for subjects such as lost love or leaving home |
| **Music** | **Song settings** | Title, tempo, key signature, time signature, instrument, tuning and capo |
| | **Chords** | Diagrams, transposing, ideas and more |
| | **Sections** | The parts of a song, such as a verse or a chorus, divided into bars |
| | **Songs** | Your sections in order |
| | **Perform** | A song to play from, with scrolling and a metronome |

* **To work on what is in the note,** lasso it and tap **Bard** in the toolbar of the lasso. Bard reads the selection once, for
  all tools. The button in the toolbar of the note removes the selection, so it can't be used for this.
* **To start from nothing,** tap **Bard** in the toolbar of the note, and type.

**← Back** goes to the screen you came from, such as from the Thesaurus to your lyrics. Tap the open tab again to go straight to the
tiles. Each tool stays as you left it. If there is more than fits on the screen, a bar on the right shows where you are.

**×** in the top right corner closes Bard, and **i** next to it shows the credits. Both **← Back** and **×** keep lyrics and chords that
you are typing, and what you changed in Forms. Only **Cancel** gives them up.

**Bard closes when it writes something into the note.** Sections, songs and what you typed are saved, but changes to
selected chords and words that you have not written into the note yet are lost.

### Type lyrics and chords

Without a selection, you can type in Bard instead of writing by hand first:

* **My text:** type your lines, with an empty line between verses. Bard saves them as you type. Tap a word to look
  for another one, or **Analyze form** to count the syllables.
* **Rhyming Dictionary** and **Thesaurus:** type any word, or tap one of your lyrics.
* **Chords:** type chords such as `C G Am F`, with a new line for each line of the song. **What comes next?** adds more with a tap.
  Transposing, a capo and other chords work as for handwritten ones, but change only what you typed.
* **Sections:** **New from what you typed** puts the first line of chords over the first line of lyrics, and so on. In a bar, your
  chords are there as buttons.

**Insert into the note** writes your lyrics, or your chords with diagrams, where the page is free, or on a new page. What is written is
a copy, so later changes in Bard do not change it. To have chords over the lyrics, make a section and insert that.

Bard keeps what you typed for this note, until you change it. It is lost if you rename or move the note. When something is
selected, the lyrics and chords that Bard shows are those of the selection.

### Song settings

This tile has everything that is the same for the whole song: **title, tempo, key signature, time signature, instrument, tuning** and
**capo**. Bard remembers them for the note, and the other tools use them. The sections below explain each.

The title is at the top of the screen while Bard is open. New songs get it as their name, and it goes over a song that you insert
into the note.

### Chord diagrams

Lasso chord names and open **Chords** on the Music tab. Bard starts with one shape for each chord, usually the most common
one. Tap the chord to pick from up to eight, such as an easier version or one further up the neck.
Your choice applies to that one diagram, so the same chord can have different shapes in a song.

Tick **Default for G in this note** to start with your shape whenever you use that chord in the same note.
Other notes are not affected, and you can still choose another shape for a single diagram. To go back to
the usual shape, remove the tick from your default. Bard finds the defaults by the folder and name of
the note, so **renaming or moving a note loses them**, and a new note with the same name in the same folder
picks up the old ones. Two names for the same chord, such as `Db` and `C#`, share one default.

### Chords that are misread

The handwriting recognition of the Supernote sometimes reads a chord as something else, such as an `A` as `n`. Tap the chord, or
the line in Sections, and correct it. For a name that it can't read, Bard offers chords to tap: first those that came after the
chord before it elsewhere in the song, then the other chords of the song, and then chords of its key.

**Bard learns from your corrections.** The next time it reads `n`, in any note, it takes it for `A` and asks **Is this right?**
Correct it again to change what it learned. It only learns from readings that are not chord names already, and not from
what looks like a word, so that your lyrics stay as they are.

### Instruments

Diagrams are for a guitar at first. Tap **Instrument** in Song settings to choose another one:

| Instrument | Usual tuning | Other tunings to choose from |
| --- | --- | --- |
| Guitar | E A D G B E | Drop D, DADGAD, Open G and others |
| Ukulele | G C E A, with a high G | Low G, D tuning, half step down |
| Baritone ukulele | D G B E | C tuning |
| Banjo (5 strings) | G D G B D | C tuning, Double C, Sawmill, Open D |
| Tenor banjo (4 strings) | C G D A | Irish, Chicago |
| Mandolin | G D A E | Cross A, GDAD, Open G |

Bard remembers the instrument for the note, in the same way as default shapes. Each instrument keeps its own tuning,
capo and default shapes, so you can switch back and forth. Diagrams that are already in the note do not change, and they
do not say which instrument they are for.

* On the **5-string banjo**, the short string is on the left of the diagram. It is open (`o`) if its note is in the chord, and
  otherwise marked as not played (`x`).
* With only four strings, the lowest note can be any note of the chord. For a slash chord such as `G/B`, the B is in the
  chord, but it is not always the lowest note. Chords with many notes can lose the fifth, or sometimes the root.

### Other tunings

Diagrams are for the usual tuning of the instrument at first. Tap **Tuning** in Song settings to choose another one, such as Drop D, DADGAD or
Open G, or to set each string yourself. The tuning applies to the whole note and is remembered for it, in the
same way as the instrument. Each tuning has its own defaults. Diagrams that are already in the note do not
change, and they do not say which tuning they are for.

Chord names are the notes that sound. With all strings a half step down, the usual G shape sounds as Gb, so
Bard draws it for `Gb`. If you still call it `G`, keep the usual tuning.

### Capo

Tap **Capo** in Song settings to see where a capo makes the song easier. For `Bb F Gm Eb`, Bard suggests fret 3, where you play
`G D Em C` and need no barre. It looks at frets 1 to 7, and counts barres, fingers and stretches for the shapes it would
draw, including your default shapes. You can also choose any of these frets yourself, or no capo.

Chord names are the notes that sound, so **your names stay as they are**. New diagrams show what to play, counted from
the capo: under `Bb` goes the shape for G. The diagrams do not say where the capo is, so write that down yourself.

Bard remembers the capo for the note, in the same way as the tuning. Default shapes belong to the chord that you
play, so your shape for G is also used for `Bb` with a capo on fret 3. Diagrams that are already in the note do not change.

On a 5-string banjo, a capo does not reach the short string. Bard assumes that you raise it by the same number of frets.

### The key

**Key signature** in Song settings shows the key that fits the chords best, such as `Your chords suggest G major`. Tap it to see other
likely keys, and the role of each chord as a Roman numeral, such as `V7`. Small numerals are minor or diminished
chords. In minor keys, the numerals count from the natural minor scale, so G in A minor is `VII`.

This is a guess from the chords alone. Lasso the whole song for the best result: the first and last chord count more,
and G major and E minor share most of their chords. If it is wrong, choose the right key and tap **Use this key**.
Bard remembers it for the note, in the same way as the tuning. **Let Bard find the key** goes back to the guess.

There is one chosen key for each note. If a note has several songs in different keys, the guess works
better. The key does not change your chords or diagrams, and Bard does not write it into the note.

### Tempo

Tap **Tempo** in Song settings to enter the beats per minute, from 20 to 300. Type a number, or tap **−** and **+**. Bard remembers it
for the note. There is one tempo for each note. Bard has no metronome.

If you selected chords, **Write it into the note** also writes `96 BPM`, after the time signature if you have set one, over the first chord you selected, with the pen and size of your handwriting.
If there are lyrics under the chords, it leaves room for the diagrams, which then go over the names. The new tempo is selected,
so you can move or delete it right away. Bard does not remove an older tempo from the page, so erase that first.

### Time signature

Tap **Time signature** in Song settings to choose one, such as `3/4` or `6/8`. Bard remembers it for the note.
There is one time signature for each note. It does not change the chords or diagrams.

To have it on the page, set it first, and then use **Write it into the note** on the tempo screen. That writes both, such as
`6/8  96 BPM`.

### Ideas for chords

Lasso the chords up to where you are stuck, and tap **What comes next?** Bard suggests chords to follow the last one:

* those in the key, with the most usual first
* seventh chords that lead to another chord, such as `B7` to `Em`
* a few from outside the key, for a surprise

For ideas to replace a chord, tap the chord and then **Other chords instead**. You get the same chord with another color,
such as `Cadd9` for `C`, and other chords that can take its place.

Tap an idea to see its role in the key and a diagram. You can add a chord that comes next with or without the diagram. It goes
after the last one, or on the next line if there is no room.

A chord to play instead first goes into the list, as `C → Cadd9`, so you can change several chords. **Replace names** then writes
the new names where the old ones are, and **Replace names and add diagrams** also draws diagrams for all chords in the list.
**Undo does not bring your handwriting back.** To keep the old chord after all, tap it and then **Go back to C**.

The ideas follow common habits of songs, and are not rules. They depend on the key, so check that first. Bard adds one
next chord at a time, and not while some are changed on the screen: replace the names first. While the chords are transposed,
there are no ideas at all.

### Transposing

Tap **Transpose** to move all chords up or down, one semitone at a time. Check the new chords, and then choose:

* **Replace names** writes the new names where the old ones are, with your pen and at the size of your
  writing. A longer name, such as `Db` instead of `C`, gets narrower or smaller if something is next to it.
* **Replace names and add diagrams** also draws the diagrams for the new chords.

Bard removes your handwritten names only once the new ones are in the note, and it removes nothing else.
Names that it could not read, or that you ignored, stay as they are. So check that it read all of them, or
the song ends up in two keys.

**Your handwriting does not come back.** Undo does not restore it, and transposing back writes the old names in
Bard's letters. Copy the page first if you want to keep the original.

If you chose a key, it moves with the names that you replace. If you transpose a song in several parts, check the key
after the last one.

Diagrams that are already in the note do not change. Delete them before you transpose, and lasso only the
chord names.

### Words for your lyrics

Lasso a word, a line or a whole verse, and tap **Bard**, or type your lyrics in **My text**.

**Tap any word in My text**, and then **Find rhymes** or **Thesaurus** under the box to look it up. Words in Forms have the same
buttons. Tap a word that you like there, and then choose what to do with it:

* **Replace “mother”** puts it where your own word is. The button names the word that goes away. This is there if you came from a word
  of your lyrics, or tapped one of them in the tool.
* **Add to the end of my text** keeps it for later. You can choose several words first. They go into a last line that starts with
  `Words:`. This line is not counted, and does not go into sections. To take a word out of it, change it in My text.
* **Add to the note** writes it on the page.

With a selection, Bard changes your handwriting in the note instead of typed lyrics:

* **Replace “mother”** writes the new word with your pen and at the size of that word. A comma or another mark right after the word is
  kept. Bard removes your word only once the new one is in the note, and **undo does not bring it back**. If it can't tell which
  strokes are the word, or there is no room for a longer one, it changes nothing and says so. If it can't find the word, lasso only
  that word.
* **Add to the note** writes the words as a list, `light, bright, fight`, in Bard's own letters with your pen. The list goes under
  the selection, a little further down if the next lines are written on, or else next to it. It never writes over your writing, and
  it leaves the list selected, so that you can move or delete it. **Undo does not remove it.**

A line that you correct in My text or Forms is also corrected in the other tools of the Text tab, but not in those of the Music tab.

### Find clichés

Tap **Find clichés** under your lyrics to see worn phrases and overused words in them:

* **White on black** is a cliché, such as `head over heels`.
* **Underlined** is a word that is in very many songs, such as `baby`, or one that is in at least four different lines of yours. A line
  that comes back, as in a chorus, counts once.

Tap any word there, and then **Thesaurus** or **Find rhymes**, to look for another one. **Edit lyrics** goes back to typing. Bard
has its own list of English phrases and words, so it does not find every cliché. A marked word is not wrong, only worth a second look.

### Rhyming Dictionary

It has a button for each different word of your lyrics, and starts with the last one, because lines usually rhyme at their end. Type
any other word in the box at the top.

In a long text, only the last 40 different words and the last word of each line are there at first. Tap **Show all words** for the
others. Words that are not in the dictionary are there, too. Lines that are left out in Forms are not.

Choose which rhymes to see with the two rows of options. Bard keeps your choice for the next word, or takes the
closest one that has rhymes.

**Rhyme:**

* **Perfect**, such as `light` for `night`
* **Near**, with alike consonants, such as `mine` for `time`
* **Same vowels**, such as `drive` for `night`
* **End of word**, such as `away` for `yesterday`. This is only there for words that have such rhymes.

**Syllables:** 1, 2, 3, or 4 and more.

Common words come first. A long list starts with 60 words, and **Show all** has the rest.

Some words are said in more than one way, such as `live`. Bard then asks how you say it.

The rhymes are for English, as most
dictionaries give it for American speech, so some rhymes may not work in your accent. The dictionary has about
48,000 common words. For a word it does not know, it uses one that ends with the same letters, and says so.

### Thesaurus

Choose a word of your lyrics, or type one. Many words have several meanings, and each has its own list:

* **Same** and **Similar** words can often take the place of yours.
* **More exact** words say it in a more special way, such as `whisper` for `speak`, and **Broader** ones more generally.
* **Opposite** words can help with a contrast.

Not every word fits every sentence, so read the line again after replacing one. The thesaurus is for English. Very common words such as
`the`, and names, are usually not in it.

### Themes

Tap a theme, such as **Lost love** or **Rebelling against parents**, to see about 40 words for it. Tap the words you like, and tap one
again to remove it. You can go on to other themes and collect more. **Use these** adds them to the end of your lyrics, or writes them
into the note if you selected something there.

### Forms

Tap **Analyze form** under your lyrics, or the **Forms** tile. **Save** keeps what you change there in your lyrics, and **Cancel**
gives it up. The form that you choose is remembered either way.

#### Syllables

**Forms** shows the number of syllables in each line, with the number for each longer word, as in
`I walk alone (2) tonight (2)`. If more than half of the lines have the same count, the others are marked,
such as **2 syllables fewer than most**, so that you can find the lines that do not scan.

* Some words are said in more than one way, such as `fire`, so the count is a range: `fire (1–2)`.
* Words that are not in the dictionary get a count guessed from their spelling, with a question mark:
  `flurbing (2?)`.
* Lines that have only chord names are left out. Tap **Leave out** for others that are not sung, such as
  `Chorus`, or **Put back** to count a line after all.
* Tap next to the words of a line to correct what Bard read, or to type it as you sing it, and it counts it again.

The counts come from the same dictionary as the rhymes, so they are for English as it is said in America.
Bard does not write anything into the note for this.

#### Choose a form

Tap **Form** to choose a pattern for your lines. Bard explains it in a sentence or two, and marks each line
that does not fit, such as **2 over (target 8)**. It remembers the form for the note, until you rename or move
the note.

| Form | Syllables |
| --- | --- |
| Common meter | 8-6-8-6 |
| Ballad stanza | 7–10, 5–7, 7–10, 5–7 |
| Long meter | 8-8-8-8 |
| Short meter | 6-6-8-6 |
| Iambic pentameter, tetrameter, trimeter | 10–11, 8–9 or 6–7 in every line |
| Haiku | 5-7-5 |
| Tanka | 5-7-5-7-7 |
| Limerick | 7–10, 7–10, 5–7, 5–7, 7–10 |
| Shakespearean sonnet | 14 lines of 10–11 |

* After its last line, a form starts again, so you can lasso several verses at once.
* If you lasso only part of a form, tap **Starts at line 1** to choose the line that your selection starts with.
* **Make your own** saves a pattern such as `8-6-8-6` for all your notes. Type `7:9` for a line of 7 to 9 syllables.
* For forms with a rhythm, each line also shows its stress, as in `da DUM da DUM`, with `?` for words that are not
  in the dictionary. This is only a guide: many short words can be strong or weak, depending on how you sing them.

Some forms also have a rhyme scheme, such as ABAB: lines with the same letter should rhyme. Each line shows its
letter, and Bard compares its last word with the earlier lines of the verse that have the same letter:

* A perfect rhyme, such as `night` and `light`, gets no mark.
* **Near rhyme** is for a looser one, such as `time` and `mine`. Songs use these all the time.
* **Does not rhyme with** marks a line to look at. Tap **Find rhymes** next to it for words that rhyme with the
  earlier line. You can replace the last word of the marked line with one of them, or add some to the note.
* If a word is not in the dictionary, Bard says that it can't tell.

Common meter and long meter are often written with only the second and fourth lines rhyming. Choose the ballad
stanza, or make your own form with `ABCB`, if yours are.

### Sections

A section is a part of a song, such as a verse or a chorus, divided into bars. Lasso the chords together with the lyrics under them, tap
**Bard**, and then **Sections** on the Music tab and **New from the selection**. Bard shows what it read as a lead sheet,
with each chord over the word it was written over, and chords it does not know in black. Tap a line to correct it, and tap the
word on its left (**Chords**, **Lyrics** or **Name**) if Bard took a line for something else. Then tap **Make the bars**.

Each chord starts a new bar, with the words under it and a strum down on every beat. If you drew bar lines, those divide the line
instead. Draw them between the chords, between the words or through both, upright or slanted. Bard shows each one as `|`. If one
is missing, tap the line and type it.

If Bard joined two lines, tap it and start a new line where the first should end. Bard guesses again what each part is: a name,
chords or lyrics. If it divided a line, tap the first part and **Join with the next line**.

The section starts with the time signature of the note, or with 4/4 if you have not set one.

**From the names of sections:** if you write names such as `Verse 1`, `Chorus` or `Bridge` over the parts of your song, Bard can make all
sections at once. When you open **Sections**, it looks for them in the selection, or on the open page if nothing is selected, and
says which ones it found. Tap **Create sections from my handwriting** to check what it read, and then **Create**, which
names the sections it makes. Each part becomes a section with that name.

* A name has to be alone on its line, or be a Supernote heading or highlighted with the marker. Then chords or lyrics can be next to it.
* Short forms work, too, in capitals or small letters: `V2`, `Ch`, `Br`, `In`, `Out`, `Pre-Chorus`, `Solo` and others.
* If Bard took a line for something else, tap the word on its left until it says **Chords**, **Lyrics** or **Name**.
* What is above the first name, such as the title, is left out. So is a name with nothing under it, if that part is there already.
* Only the open page is read. For a song on several pages, do this on each page.

In an open section:

* **Bars:** tap a bar to edit, copy, cut or delete it, or to add one after it. After **Copy** or **Cut**, tap another bar and then
  **Paste before** or **Paste after**. The chords, strumming and lyrics go along with the bar.
* **Lyrics:** tap a word, or the first and the last of several, and then the bar to move them to. Words from an earlier bar go to its
  beginning, and words from a later bar go to its end. The words in between move along, so the lyrics keep their order.
* **Chords and strumming:** **Edit** shows the bar as eighth notes. Tap one to set a chord there, with a button for each chord
  from the Chords tool or by typing another one, or to change the strum: down, up
  or none. **Use this strumming in all bars** copies it to the others.
* **Shapes:** under the eighth notes are the diagrams of the bar. Tap one, or the chord above it, to choose another shape for that
  chord in this bar only. The first is the shape of the note, which you choose in the Chords tool. The same chord can come
  several times in a bar, each with its own shape. Charts, exports with diagrams and Perform use these shapes. If you
  change the instrument, tuning or capo later, a shape that no longer fits goes back to the one of the note.
* **Undo** takes back your changes one by one, until you leave the section.
* **Duplicate** copies a section with its lyrics, or only the music for another verse.

Every change is saved right away. To open the sections of a note again, tap **Bard** in its toolbar and then **Sections**. No selection is needed.
Like the other settings, they are lost if you rename or move the note.

**Insert into the note** writes the bars as a chart, with chord names, diagrams, strums and lyrics. Choose whether a chord gets a
diagram the first time, every time or not at all. The shapes are those of the bars, or else the usual ones of the note. The chart goes where the page is free,
and never over your writing. If there is not enough space, Bard asks before it adds new pages after this one. It also asks if the
chart needs more than one new page. They get the same
template where possible, and otherwise a white one. A verse of 16 bars takes about 7 seconds.

The chart is a copy, so later changes to the section do not change it. Bard can write Latin letters with the usual accents, but
no other alphabets. Transposing the chords does not change sections.

### Songs

**Songs** puts your sections in order, such as Intro, Verse, Chorus, Verse. Make the sections
first, and give them names with **Rename**. While there are no songs, **Sections** takes you there. Then tap **New song**, and tap the sections in the order of the song. You can use one as
often as you like.

* Tap a section to move it up or down, or to remove it. While it is selected, the next section that you tap goes after it.
* **Undo** takes back your changes one by one, until you leave the song.
* To try another order, go back to the list with **← Back** and tap **Duplicate**. The list shows the order and the number of bars of
  each song.

A song does not copy the sections. If you change the chorus, it changes everywhere in all songs of the note. For a chorus that is
different, duplicate the section and use both. Before you delete a section, Bard says which songs it is taken out of.

**Perform**, in the list or in the song, opens it in [Perform](#perform).

**Insert into the note** writes the whole song as a chart, with the title of the song at the top and the name of each section over its bars. It works as for a single
section. If a section comes more than once, choose how to write it the next times: **Only the name**, which is shorter and faster, or
**In full**. The time signature is only written where it changes. A long song needs several pages, and Bard asks before it adds
them.

**Export** saves the song as a file in the `EXPORT` folder of the Supernote, from where you can send it to your computer or a cloud
drive. If a file with the same name is there, Bard asks whether to replace it or keep both.

* **PDF**, to print or share: the title, key, capo, time signature and tempo at the top, and the chords over the lyrics on A4 pages.
* **ChordPro** (`.cho`), for song book apps such as OnSong, SongbookPro and ChordPro. Sections called Verse, Chorus or Bridge are
  marked as such, so that the apps can show them in their own way.
* **Text** (`.txt`), with the chords over the lyrics, to paste into an email or a message.

A bar does not say over which word a chord is, so Bard spreads the chords over the words of a bar as they are over its beats. It
starts a new line after four bars, or earlier if the line gets long. Sections without lyrics are written as bars, such as `| G | % | C D |`,
where `%` means that the chord before goes on. With a capo, the chords in the file are the shapes to play, as in most song books, and
the file says which key sounds. Diagrams and strums are not exported.

Songs are saved right away, and are lost if you rename or move the note.

### Perform

**Perform** shows a song as a lead sheet to play from: the title, key, capo, tempo and time signature, the diagrams of its chords,
and each section with the chords over the lyrics. Repeated sections are shown in full. With several songs in the note, choose one
first, or tap **Perform** next to it in Songs. Make songs in [Songs](#songs), and set the tempo and time signature in
[Song settings](#song-settings).

The controls stay at the top while the song moves under them. The tempo and time signature are next to **Start**.

* **Start** starts the scrolling and the metronome together, and **Stop** stops both. While the song plays, only **Stop**, the beat
  and the diagrams stay above the sheet, so that you see more of it.
* **Speed** is how fast the sheet moves on by itself, a line or two at a time. **1** keeps pace with the tempo, **½** and **¾** are
  slower, **1¼** and **1½** faster. With **Off**, you move the sheet with your finger. You can do that while it scrolls, too: it goes
  on from where you left it. A black bar in the margin marks the line you are playing. Scrolling needs the tempo.
* The metronome clicks at the tempo of the song and in the time signature of the section you are playing. The tempo counts the lower
  note of the time signature, so 6/8 clicks six eighth notes in a bar, with beat 1 stronger and beat 4 a little stronger.
  * **Sound** clicks through Bluetooth headphones or a speaker. The Supernote has no speaker of its own, so connect one first.
  * **Beat** shows the beat in black boxes while it runs. Above 170 BPM, the screen may not keep up with the sound.
  * With both turned off, **Start** only scrolls.
* **Diagrams** are **At top**, where they stay while the sheet moves (swipe them sideways if there are more than fit), **Under chords**,
  where each chord name in the sheet has its diagram under it, or **Off**. They are at the top if the song has chords.
  **Under chords** shows the shape chosen in each bar, and spreads the lyrics out to make room.

Each song remembers its speed and where its diagrams are. **Sound** and **Beat** are the same for all notes.
Nothing starts by itself when you open a song. While the sheet scrolls or the metronome runs, Bard asks the Supernote to keep the
screen on. Everything stops when you leave Perform or close Bard.

### Undo

**Undo does not remove the diagrams, charts or new names.** They stay selected where possible, so that you can delete them
right away. Otherwise, lasso them or use the eraser.

## Install

1. Download `Bard.snplg` from the
   [releases page](https://github.com/harleypellowe/supernote-bard/releases).
2. Copy it to the `MyStyle` folder on your Supernote.
3. On the Supernote, open **Settings > Apps > Plugins > Add Plugin** and choose it.

To update, install the new version over the old one.

## Support

Please report bugs, and ask for features or give feedback, as an
[issue on GitHub](https://github.com/harleypellowe/supernote-bard/issues). The **?** in the top right corner of
Bard shows the link as a QR code to scan with your phone. Issues are public, so leave out anything private from your notes.

## Privacy

Bard has no internet permission. It passes the selected writing, and that on the open page when you open Sections without a selection, to the handwriting recognition of
the Supernote, and looks up rhymes and other words in dictionaries inside the plugin. It needs permission to read files for your selection and to find the sections of a song on the open page, and to write files for the
diagrams, charts and words, for replacing names and words, and for saving exported songs in the `EXPORT` folder.

The title, the instrument, the tuning, the capo, the key, tempo and time signature you choose, your default shapes, the lyrics and chords you type, your sections with their lyrics, your songs, and the scroll speed and diagrams of each song in Perform stay in Bard's own folder on the Supernote, together with the folder and name of the
note they belong to. The chords that you corrected, with what the recognition read, and whether the metronome clicks and shows the beat, are kept there
too, for all notes.

This data stays when a note is deleted, renamed or moved. To delete it, tap the **i** in the top right corner of Bard.
Under **Saved data**, you can delete it for the open note, for notes that are not there any more, or all of it. This deletes only
what Bard saved. Your notes and your handwriting stay as they are.

## Security

Notes for reviewers, and for anyone who wants to know what Bard does with their Supernote.

* **No network.** Bard does not ask for `INTERNET` and has no network code. The rhyming dictionary and the thesaurus are inside
  the plugin. The **?** screen shows a link and a QR code to scan with a phone, and Bard does not open it.
* **Two permissions, asked for when needed.** `FILE:READ` is for reading the lassoed writing, the open page and the path of the
  open note. `FILE:WRITE` is for writing into the open note and for saving exported songs in `EXPORT`. Bard does not ask for
  `FILE:DELETE`.
* **Only the open note.** Bard never lists or opens other notes or folders. It reads only the selection, the open page, and pages
  it has just added for a chart.
* **Changes to notes start with the user.** Bard writes into a note only when the user taps a button for it, writes only into
  free space, and leaves the new strokes selected. Chords and words are shown before they are written. To replace handwritten chord names or words, it writes and checks the new strokes first, then
  deletes only the strokes whose points match the old ones exactly. Supernote's undo does not work for this (see [Undo](#undo)).
* **Native code writes only exported files.** The SDK cannot write files, so a small Kotlin module
  ([`BardFilesPackage.kt`](android/app/src/main/java/com/bard/BardFilesPackage.kt)) writes them. Only **Export** uses it.
  Bard asks for `FILE:WRITE` first, and the module refuses any path outside `/sdcard/EXPORT`. It replaces a file with the same name
  only after the user taps **Replace it**.
* **Native code plays the metronome.** A second Kotlin module
  ([`BardSoundPackage.kt`](android/app/src/main/java/com/bard/BardSoundPackage.kt)) makes the clicks itself and plays them as
  media through Android's audio output, which on a Supernote is Bluetooth. It plays only after the user taps **Start** in
  Perform, and stops when they tap **Stop**, leave Perform or close Bard. While the sheet scrolls or the metronome runs,
  it sets `FLAG_KEEP_SCREEN_ON` on Bard's own window, and clears it again. It needs no permission, records nothing and reads no
  files.
* **Saved data is kept as empty folders, which is why there are many.** As the SDK cannot write text files, each setting or saved
  item is an empty folder whose name holds the text, URL-encoded, in Bard's own folder from `getPluginDirPath()`. Long items take
  several folders. Data for a note is under `notes/` followed by the note's path, and data for all notes under `shared/`. Nothing
  is kept anywhere else, apart from `template.png` in the same folder, a picture of a custom page template that Bard makes when it
  adds pages for a chart.
* **Deleting is limited to Bard's own data.** Bard deletes saved data only from **Saved data** behind the **i**, after the user
  confirms, and only `notes/`, `shared/` and `template.png`, never the rest of its folder or anything outside it.
* **No other libraries.** The plugin uses only React, React Native and `sn-plugin-lib`. There is no analytics, telemetry or
  advertising.
* **Open source.** The code is in this repository under the MIT license, and `npm run build:plugin` builds the plugin from it.

## Development

```bash
npm install
npm test
npm run typecheck
npm run build:plugin   # creates build/outputs/Bard.snplg
```

`src/rhymeData.ts` is made by `scripts/rhyme-data.js` from the
[CMU Pronouncing Dictionary](https://github.com/cmusphinx/cmudict) and [SCOWL](https://wordlist.aspell.net/).
The script says which files to download. `src/thesaurusData.ts` is made by `scripts/thesaurus-data.js` from
[WordNet 3.0](https://wordnet.princeton.edu/). The pictures on the tiles are made by `scripts/tiles.py`.

This is an independent project, not made or endorsed by Supernote. MIT license. The packages inside the
plugin keep their own licenses, which are in `THIRD_PARTY_LICENSES.txt` on the releases page. The licenses of
the rhyming dictionary and the thesaurus are also in `src/notices.ts`, and in Bard behind the **i** in the top right corner.
