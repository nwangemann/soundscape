# 18. Section detection

- Status: accepted
- Date: 2026-12-01

## Context

The form (verse, chorus, bridge, an A section coming back) is the next layer of analysis after the chords: the interface will draw it as a strip (P2.4c) and cadences can then be weighed by where a phrase ends. The evaluation already scores sections on three synthetic form pieces (verse–chorus, AABA, intro–verse–chorus–bridge) with boundary F at ±0.5 s and ±3 s and pairwise label F; the oracle scores 100%. GuitarSet has no form annotations, and the FMA labels are not written yet, so these three pieces are the only measure for now.

All three pieces stay in one key and change chord once a bar. A section is a _sequence_ of chords, not a block of one sound, and neighbouring sections share most of their chords.

## Decision

`findSections` in `src/core/sections.ts` works on the same beat-synchronous chroma as chord detection (`segmentBoundaries`, `segmentChroma`), so boundaries fall on beats. It follows Serrà et al.'s structure features (2012), with checkerboard novelty (Foote, 2000) for the boundaries:

1. **Self-similarity** of the beats' unit chroma (cosine), averaged along each diagonal over a run of 8 beats centred on the entry. Two beats are as alike as the two bars around them, so a repeated passage becomes a stripe and a chord that matches by chance fades.
2. **Recurrence**: beats i and j recur when each is among the other's 3% most similar beats (mutual nearest neighbours).
3. **Structure features**: each beat's recurrences as a row over lags −(n−1)…n−1, blurred over 2 beats in time and lag and scaled to unit length. A beat is described by _where its music comes back_, which changes at every section edge, including between a section and its own repeat (the A|A of AABA).
4. **Boundaries**: checkerboard novelty (Gaussian-tapered, 16 beats a side) on the cosine similarity of the structure features. Peaks of at least 0.1 are kept, strongest first, at least 16 beats from each other and from the ends. Each is then moved by up to 2 beats to the strongest chord change nearby (a 2-beat checkerboard on the raw chroma similarity).
5. **Labels**: each section is compared with each earlier one on the recurrence matrix: the share of its beats that recur in the other at the best alignment, sliding the shorter section along the longer and over its ends by half its length, so a repeat still matches when a boundary is a bar out. At 0.45 or more it takes the label of the best match; otherwise a new letter. Labels run "A", "B"… in order of first appearance.

`analyze()` reports the result as `Analysis.sections`, in a new last progress stage ("Finding the sections").

### Parameters and how they were chosen

Parameters were swept on the three form pieces with a scratch script (grids over run 1–24, neighbours 2–20%, blur 0–4, kernel 8–32, threshold 0.02–0.2, minimum length 8–20, refine 0–2, repeat 0.2–0.9). The chosen point sits on a plateau: run 6–8, neighbours 3–4%, blur 2–3, threshold 0.05–0.1 and minimum length 16–20 score within a few points of it. A minimum of 16 beats is four bars of 4/4, the shortest section in the set (the intro of form-03).

| Option       | Value | Meaning                                                    |
| ------------ | ----- | ---------------------------------------------------------- |
| `run`        | 8     | beats averaged along the diagonals                         |
| `neighbours` | 0.03  | share of beats kept as nearest neighbours                  |
| `blur`       | 2     | blur of the structure features, in beats                   |
| `kernel`     | 16    | checkerboard half-width, in beats                          |
| `threshold`  | 0.1   | novelty a boundary needs                                   |
| `minLength`  | 16    | shortest section, in beats                                 |
| `refine`     | 2     | beats a boundary may move to a chord change                |
| `repeat`     | 0.45  | share of recurring beats for two sections to share a label |

### What was tried and dropped

- **Checkerboard novelty on the chroma similarity itself** (the textbook method): boundary F 6% at ±0.5 s and 59% at ±3 s at best. Within a section the chords change every bar, so a section is not a homogeneous block.
- **Adding that content novelty to the structure novelty**, to split a strict ABAB where repetition alone cannot (below): at weight 1 it costs 17 points of boundary F at ±3 s and 12 of pairwise F on the form pieces, and splits held chords inside a section instead.
- **A forward-looking run** (beats i…i+7 instead of centred): boundaries 1–2 beats early.
- **Circular lags**, as in the original paper: a form repeating at exactly half its length (ABAB) gives every beat the same row.
- **Leaving neighbouring beats out of the recurrence search**: no gain.
- **Labels from raw chroma similarity** instead of recurrence: every section in one key looks alike (cosine above 0.7), so form-03 came out all "A".

## Results

Synthetic set, the three form pieces (`npm run eval`):

| Piece                   | Boundary F ±0.5 s | ±3 s  | Pairwise label F |
| ----------------------- | ----------------- | ----- | ---------------- |
| form-01 verse–chorus    | 57.1%             | 85.7% | 93.9%            |
| form-02 AABA            | 66.7%             | 100%  | 100%             |
| form-03 intro to bridge | 0%                | 100%  | 81.6%            |
| Mean                    | 41.3%             | 95.2% | 91.8%            |

Every other score on the synthetic set is unchanged (key exact 99.5%, MajMin 98.3%, numerals 99.1%, cadence F 99.0%, beat F 99.9%). GuitarSet has no form annotations, so sections are not scored there; every other score is unchanged (key exact 77.5%, MajMin 72.8%, numerals 63.2%, cadence F 47.6%, tempo within 4% 79.4%, beat F 62.5%), and a 4-minute song takes 1.66 s instead of 1.6 s. The detector takes about 0.1 s for a 4-minute song at 120 BPM and 0.4 s for 8 minutes; it holds several n×n matrices (and two n×2n for the structure features), about 45 MB for 960 beats.

## Consequences

- Boundaries are within a bar or two of the truth (±3 s F 95%) but rarely on the exact bar (±0.5 s F 41%). In form-03 every boundary is one or two beats late: its sections share their edge chords (the intro ends I–IV and the verse starts I; the verse ends IV and the chorus starts IV), so the music does not say which bar the turn is on. Downbeat tracking would let boundaries snap to bar lines.
- Labels reflect repetition, not names: "A" is whatever comes first. Naming verse and chorus (by repetition count, position or loudness) is left for later.
- **Known limit**: a strict ABAB whose A has no repeat inside it reads as one passage played twice (A A), because repetition cannot tell A from the B that always follows it. A verse that repeats its own progression, as most do, is split correctly (form-01 and the unit tests).
- A section may be split at an inner repeat (form-01's verse comes out as two "A"s of four bars). Pairwise label F does not penalise this; boundary F does.
- Three synthetic pieces are a small and clean basis. The parameters should be checked on real recordings once the FMA mixes are labelled with their form.
