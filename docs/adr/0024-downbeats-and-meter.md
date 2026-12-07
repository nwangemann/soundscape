# 24. Downbeats and meter

- Status: accepted
- Date: 2026-12-02

## Context

Bar lines are what the next features hang on: loops over whole bars, a chord chart written in bars, section boundaries that fall on bar starts. The analysis had beats and a tempo but no bars. The evaluation scores bars as downbeat F-measure (±70 ms, like beats) and meter accuracy (beats per bar right), the latter only where the detected tempo is within 4%, since at double or three-halves tempo "beats per bar" counts something else. The floor, a bar every fourth beat from the first (`bars44`), scores downbeat F 85.3% and meter 82.4% on the synthetic set (21 pieces, 17 with an audible beat, three in 3/4) and 32.8% and 100% on GuitarSet (180 takes, all in 4; 143 at the right tempo).

## Decision

`findDownbeats` in `src/core/downbeat.ts` places bars on the detected beats from harmony alone: bars start where the chroma changes and where chords start.

1. Under 8 beats: no bars.
2. Each beat's chroma is the mean chroma from it to the next beat (the last one runs one median beat period), scaled to unit length.
3. `change[i]` = 1 − cosine between the summed chroma of the two beats before beat i and of beat i and the one after (fewer at the edges, 0 on the first beat; silence on either side counts as no change).
4. `start[i]` = 1 when a chord other than "no chord" starts on beat i.
5. The evidence per beat is the z-score of `change` plus the z-score of `start` (a constant series contributes 0).
6. For meter 3 and 4 and each phase p, the score is the mean evidence on beats `i % m === p` minus the mean on the rest, times √(nIn·nOut / (nIn + nOut)), so a long piece weighs more than a short one.
7. The meter is 4 unless the best phase of 3 beats the best phase of 4 by more than `meterBias` (4). The downbeats are the best phase's beats.
8. The confidence is the best phase's lead over the runner-up phase of the same meter, divided by its score, clamped to 0–1 (0 when the best score is not positive).

`analyzeChroma` calls it right after `trackChords` and reports `downbeats`, `beatsPerBar` and `barConfidence`; it adds no progress stage (it takes milliseconds). Chord corrections keep the bars: `reharmonize` passes them through unchanged.

Score files carry their own bars. MusicXML: each measure start is a downbeat (except an opening pickup measure shorter than its time signature), and `beatsPerBar` is the most common count of beats per measure. MIDI: beats follow each time-signature event (`beatQuarters`, shared with MusicXML in `notes.ts`, so 6/8 counts two dotted beats), and bars start at each signature and every bar length after it; a file without a time signature keeps quarter-note beats and gets bars from `findDownbeats` like audio. `analyzeScore` reports a file's bars with confidence 1. The test set's MIDI writer now writes the piece's time signature, and `@tonejs/midi` reads it back correctly, so the `midi` analyzer tests the reading path.

### Evidence that was compared

A scratch experiment on detected beats scored each kind of evidence alone and together (meter from 3 or 4 without bias, except the last row):

| Evidence                                  | Synthetic F / meter | GuitarSet F / meter |
| ----------------------------------------- | ------------------- | ------------------- |
| Floor: every 4th beat from the first      | 94.8% / 93.3%       | 32.8% / 100%        |
| Chroma change                             | 99.6% / 100%        | 46.7% / 87.2%       |
| Chord starts                              | 92.9% / 100%        | 47.2% / 84.4%       |
| Change + chord starts                     | 99.6% / 100%        | 47.7% / 85.0%       |
| Change + chord starts, 3 must beat 4 by 3 | 99.6% / 100%        | 48.7% / 97.2%       |
| Onset strength                            | 15.2% / 93.3%       | 9.1% / 80.0%        |
| Low-band energy rise                      | 92.9% / 100%        | 13.0% / 75.6%       |

(The synthetic column predates the two 3/4 pieces added with the measure.) Onset strength picks beat 4 on the synthetic drum pieces, where the fill before the bar is loudest, and on solo guitar accents fall anywhere in the bar. A rise in bass energy is right on the synthetic set, whose bass enters on chord changes, and wrong on GuitarSet, where the bass string moves inside the bar.

### Rejected

- **Onset and bass terms**, as above: they cost more than they bring.
- **A learned downbeat model** (madmom's RNN, Böck et al.; Durand's networks): madmom's models are under a non-commercial licence, which this project does not take, and a model of our own would need training data with bar labels in volume and add megabytes to a page that so far downloads only the melody model.
- **Other meters** (2, 6, 5, 7): 2/4 reads as 4, 6/8 as 3 (or as 2 dotted beats, then 4). A wrong bar of 2 or 6 is no more useful than a right bar of 4, and each extra meter adds a way to be wrong; the listener can set the meter (planned).

### Tuning

Only `meterBias` was tuned, over 1–4 in a scratch script, keeping the largest value at which all three 3/4 synthetic pieces read 3. All four did (and up to 6; the A minor waltz reads 4 from 8), so the bias is 4. On GuitarSet, all in 4, meter accuracy is 97.9% at 1, 99.3% at 2 and 100% at 3 and 4; downbeat F moves between 48.0% and 48.7%. `changeSpan` stays at 2 beats.

## Results

`npm run eval` with the final code, beside the `bars44` floor:

| Set and path        | Downbeat F | Meter      | Floor F / meter |
| ------------------- | ---------- | ---------- | --------------- |
| Synthetic, audio    | 93.8%      | 100% (17)  | 85.3% / 82.4%   |
| Synthetic, MIDI     | 97.3%      | 100% (17)  |                 |
| Synthetic, MusicXML | 100%       | 100% (17)  |                 |
| GuitarSet, audio    | 48.4%      | 100% (143) | 32.8% / 100%    |

On the synthetic audio, 16 of the 17 pieces with an audible beat score 99.6% on average; the A minor waltz scores 0 because its beats lock half a beat late (beat F 0% at the right tempo), so no bar phase can be right, though its meter reads 3. The MIDI path's 97.3% follows its beat F (99.3%): the file's tempo map puts beats a few milliseconds off the rendered audio. No other score moved on any set or path: key, chords, numerals, cadences, sections, tempo and beats are identical to the run before. A 4-minute song takes 1.66 s on GuitarSet, as before.

### Beat tracking sets the ceiling on GuitarSet

On GuitarSet, beat F is 62.5%: unaccompanied guitar, and many takes read at three-halves or double tempo. A bar placed on the wrong beats cannot be right, so with detected beats the best any bar phase can score (taking the best phase of 3 or 4 for each take) is 55.1%. On the 76 takes whose beat F is over 90%, that ceiling is 95.5%, the floor 63.6% and `findDownbeats` 88.1%. Of those 76, 6 get the wrong phase (downbeat F under 50%); 2 of the 6 (33%) have a confidence under 0.25, as do 5 of the 70 that are right. Better bars on recordings therefore wait on better beats, which this phase leaves alone; bar corrections (below) let the listener set the meter, the bar start and halve or double the beat.

## Known limits

- **Harmony that moves every half bar** leaves beats 1 and 3 tied: the meter stays 4, but the phase is a coin toss and the confidence low (under 0.25 in the unit test).
- **A pickup longer than a bar**, or one whose chord carries on into the first bar, can shift the phase.
- **Changing meters** get one `beatsPerBar` and one phase for the whole piece (from audio; score files keep each bar).
- **Phase follows the beats**: a beat tracker locked off the beat (the A minor waltz) or at the wrong tempo puts every bar line off, whatever the harmony says.

## Using the bars: sections

Section boundaries now move to the nearest downbeat when it is at most half a median bar away (`snapToDownbeats` in `sections.ts`, called in `analyzeChroma` before the phrase ends are read for cadences). A section left empty by the move is dropped, and the sections either side of it merge when they share a label; a section followed by its own repeat stays two sections. The rule set beforehand was to keep the snap only if boundary F at ±0.5 s rose on the synthetic set and cadence F fell by no more than 0.5 points on either set.

|                             | Before | After |
| --------------------------- | ------ | ----- |
| Synthetic boundary F ±0.5 s | 41.3%  | 52.4% |
| Synthetic boundary F ±3 s   | 95.2%  | 95.2% |
| Synthetic pairwise label F  | 91.8%  | 92.9% |
| Synthetic cadence F         | 67.2%  | 67.2% |
| GuitarSet cadence F         | 46.1%  | 45.8% |

It passes, so it stays: boundaries that were a beat or two late now land on the bar. A first version merged every pair of same-label neighbours, which joined a section to its own repeat and scored 60.0% at ±0.5 s only by removing boundaries; it was corrected before release. Nothing else in either evaluation moved. Without bars (no tempo), sections are as before.

## Corrections

Since detection will often place the bars wrongly on recordings (above), the listener can fix them, in the same undoable list as chord and key corrections:

- **Beats per bar** (2, 3, 4 or 6) from a small editor opened by the meter in the header ("4 beats per bar"). The first bar keeps its start; downbeats are every so many beats from it.
- **A bar starts here** in the chord editor: the beat nearest the chord's start becomes a downbeat, and bars run both ways from it at the current meter.
- **Half-time** and **Double-time** in the meter editor, for a tracker that locked onto double or half the felt pulse: half keeps every other beat, on the phase that holds the first downbeat; double adds a beat midway between each pair. The tempo is measured again from the new beats (falling back to the old tempo halved or doubled when fewer than four are left), beats per bar is kept, and the downbeats are rebuilt from the first one, so a half-time bar lasts twice as long.

- **Tap** in the meter editor (added later, [ADR 0030](0030-practice-timing.md#tap-tempo)): tapping along with the song lays the beats on a uniform grid at the tapped tempo and phase.

`correctBars`, `rescaleBeats` and `retimeBeats` in `src/core/correction.ts` do the work; bars the listener placed have `barConfidence: 1` and `barsUserSet`, and the header says "bars set by you". "Reset to detected" puts back the detected tempo, beats and bars. When the detected `barConfidence` is under 0.25 and the listener has not set the bars, the header says the bar lines are a guess and how to set them.

Bars are derived only from beats, so every correction keeps downbeats a subset of `beats`. Chords stay as they are: they are placed in time, not on beats. Bar lines on the timeline and the bars in the printed chart follow the corrected bars at once.

**Sections are not moved by corrected bars.** `snapToDownbeats` runs inside the analysis on the raw section boundaries, which are not kept after it; re-snapping already-snapped boundaries to new bars could move a boundary twice, a bar's worth each time. A boundary off by a beat is also far less visible than a wrong bar line, and the section strip has its own labels to go by. If the practice tools (Phase 3) need sections that start on corrected bars, the analysis can keep the raw boundaries then.
