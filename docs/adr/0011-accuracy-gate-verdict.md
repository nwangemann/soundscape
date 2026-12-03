# 11. Accuracy gate verdict: go, on solo-guitar evidence

- Status: accepted (provisional until the full-band mixes are scored)
- Date: 2026-11-30

## Context

The project began with an accuracy spike: detection was built and measured before any interface. The spike ends at a go/no-go gate, judged on real recordings. The bars are:

- key ≥ 70% exact and ≥ 85% close (right key, a fifth either way, or the relative key);
- chords ≥ 60% major/minor recall;
- tempo within 4% on steady-beat tracks;
- a 4-minute song analysed in under 20 s on a laptop.

Failing the bars meant pivoting to MIDI/MusicXML input, with audio kept as a beta, or writing the case for a server.

Two real sets exist. GuitarSet's 180 accompaniment takes are solo acoustic guitar with labels from people ([ADR 0007](0007-first-real-recordings-guitarset.md)). Five CC BY 4.0 full-band mixes from the Free Music Archive (FMA) are downloaded, but their key and chord labels still have to be written by ear.

## Decision

Go: build the app on the current audio pipeline. The verdict rests on GuitarSet and is provisional until the FMA mixes are labelled and scored.

| Bar                      | Measured                                                                  | Result                       |
| ------------------------ | ------------------------------------------------------------------------- | ---------------------------- |
| Key exact ≥ 70%          | 77.5% (GuitarSet)                                                         | pass                         |
| Key close ≥ 85%          | 90.3% (GuitarSet)                                                         | pass                         |
| Chords MajMin ≥ 60%      | 72.8% (GuitarSet; jazz 60.3%, funk 55.8%)                                 | pass                         |
| Tempo within 4%, steady  | 79.4% overall; bossa nova 100%, funk and rock 92%; triplet-feel songs 53% | pass on steady duple grooves |
| < 20 s per 4-minute song | 1.6 s (GuitarSet), 1.6–1.8 s on the five FMA mixes                        | pass                         |

Speed was measured in Node on an Apple M1 Pro, so a browser Web Worker has an order of magnitude of headroom. The changes that cleared the bars are recorded in [ADR 0008](0008-chord-aware-key.md) (chord-aware key), [ADR 0009](0009-metrical-tempo-comb.md) (tempo) and [ADR 0010](0010-seventh-chord-templates.md) (seventh chords).

## Consequences

- The first version of the app (upload, results page, playback-synced chord timeline, confidence, click-to-correct) can start.
- When the FMA labels exist, `npm run import:fma && npm run eval -- --set realset/fma` scores them, and this ADR is amended with the numbers. If a full-band mix misses the key or chord bar, the app still ships the audio path, labelled as a beta, and MIDI/MusicXML input moves up as the reliable path. That was the gate's pivot option.
- The weakest areas carry into the app and should show in its confidence display:
  - triplet-feel tempo, read at 1.5 times the beat;
  - jazz and funk chords, at 56–60%;
  - diminished chords, read as dominant sevenths;
  - Roman numerals, at 63%, because key and chord errors compound in them.
- The detector parameters were tuned on the sets they are scored on. The FMA mixes are the first held-out check.
