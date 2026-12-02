# 6. Roman numerals and cadences: rules on top of the detected key and chords

- Status: accepted; cadence rules amended by [ADR 0019](0019-phrase-aware-cadences.md)
- Date: 2026-11-29

## Context

Roman numerals, borrowed chords, secondary dominants and cadences are what set this app apart from chord-label tools. They depend on the key and chord detectors, which report only major and minor. The output has to be something the explanations (milestone 1) can build on, and it has to be measurable.

## Decision

- Name each chord in the detected key that holds its midpoint, by rule rather than a model. There is nothing to learn here once the key and chord are known.
- Read numerals relative to the major or minor key, the pop and jazz convention: in G mixolydian, read as G major, F is "bVII", not the modal "VII". Minor counts degrees in natural minor and also treats the major V as diatonic. Chromatic roots are spelled as flats in major (bIII, bVI, bVII, with #IV for the tritone) and as sharps in minor (#III, #VI, with bII). Accidentals are ASCII, so `parseRoman` reads every numeral back to its chord.
- Give each chord a function. **Diatonic**: in the key. **Secondary**: a major chord outside the key whose next chord is a diatonic chord a fifth below, other than the tonic, named "V/x". **Borrowed**: diatonic in the parallel key. **Chromatic**: anything else. The next chord is what tells V/vi from a chromatic III, because the triad-only detector cannot hear a seventh.
- Find cadences in pairs of consecutive chords in the same key with no silence between them. **Authentic**: V–I. **Plagal**: IV–I or iv–I. **Deceptive**: V–vi in major, V–VI in minor. Half cadences need phrase boundaries, so they wait for section detection.
- Score numerals as the share of time with the same numeral as the true chords named by the same rules in the true keys. This measures how far key and chord errors carry through. A unit test checks that those rules reproduce every numeral written in the test set's major and minor pieces, sevenths aside. Cadences are matched by type within ±0.25 s and pooled over the set.

## Consequences

On the synthetic set: numerals 91.7% (constant baseline 21.9%), cadence F-measure 97.5% over 80 cadences. Nearly all the numeral error is the key: the secondary-dominant piece reads in G instead of C, so every numeral is a fifth off and it scores 0%; the modulations score about 93% because the key changes a few seconds late. With the right key, numerals follow the chords almost exactly. Speed is unchanged.

The rules make the numerals only as good as the key. A chord-aware key estimate, using the cadences to confirm the tonic, is the obvious next step if real recordings show the same fifth errors. Pop loops report every V–vi as a deceptive cadence and dorian i–IV vamps as plagal. The pattern is right, but a listener may not hear it as a phrase ending; phrase position (downbeats, sections) would sort this out. Inversions are not detected, so numerals carry no figures (V6, I64).
