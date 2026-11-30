# 7. First real recordings: GuitarSet accompaniment

- Status: accepted
- Date: 2026-11-29

## Context

The go/no-go gate is defined on real recordings. The synthetic set tests whether the detectors work in principle, not whether they survive real playing. Hand-labelling recordings needs a listener, so the first real set should come with labels already made by people.

## Decision

- Use GuitarSet (Xi et al., ISMIR 2018; CC BY 4.0): solo acoustic guitar, recorded with a microphone, with expert-verified annotations. Of its 360 excerpts, the 180 accompaniment ("comp") takes are used: 91 minutes over five styles (bossa nova, funk, jazz, rock, singer-songwriter), each excerpt in one key, in 4/4, at a stated tempo.
- Download the mono microphone audio and the annotations from Zenodo into the git-ignored `realset/guitarset/`. `npm run import:guitarset` converts the JAMS annotations to the same ground truth the synthetic set uses, so `npm run eval -- --set realset/guitarset` scores it unchanged.
- Score chords against the lead sheet the player was given (GuitarSet's "instructed" chords: maj, min, 7, hdim7). The transcribed "performed" chords are mostly suspensions and added notes outside the major/minor vocabulary the gate is defined on.
- Full-band mixes, the other half of the gate's evidence, come from CC BY tracks that a musician labels by hand. That work is still to do.

## Consequences

Results, with the constant baseline in brackets:

| Measure                     | GuitarSet comp | Gate   |
| --------------------------- | -------------- | ------ |
| Key exact                   | 58.2% (13.2%)  | ≥ 70%  |
| Key close (fifth, relative) | 88.1% (16.7%)  | ≥ 85%  |
| Chords MajMin               | 66.0% (7.4%)   | ≥ 60%  |
| Chord root                  | 69.9% (8.4%)   |        |
| Roman numerals              | 45.4% (29.1%)  |        |
| Cadence F                   | 27.9% (0%)     |        |
| Tempo within 4%             | 62.2% (10.0%)  | steady |
| Beat F                      | 55.9%          |        |
| Analysis of a 4-minute song | 1.6 s          | < 20 s |

By style, chords are strong on rock (83.4%) and singer-songwriter (86.4%), and weak on funk (46.1%) and jazz (45.3%), where sevenths, extensions and sparse rhythmic playing blur the triads. The detector passes the chord and speed bars here, and fails exact key and tempo:

- Key errors split across the relative key (13.3% of the time), a fifth above (12.7%), a fifth below (4.0%) and unrelated keys (9.4%). On short excerpts that sit on ii–V or IV–I loops, a key profile summed over everything cannot tell the tonic from its neighbours. Using the detected chords and cadences to pick the tonic is the next thing to try.
- Tempo misses are mostly metrical: 21 excerpts at two-thirds of the tempo, 6 at three halves, 14 at half, 2 at double, and 25 others. The ×2/3 and ×3/2 errors point to swing and triplet feels, which the binary-metre prior does not model.
- Numerals and cadences inherit both errors, so they are well below the synthetic numbers.

This is solo guitar, a cleaner signal than a band mix in some ways and sparser in others. Until the hand-labelled mixes exist, the gate verdict is open: chords look good enough to continue, while key and tempo need work before the gate can pass.
