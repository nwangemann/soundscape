# Third-party notices

npm dependencies and their licences are listed in [docs/dependencies.md](docs/dependencies.md). The app bundles two third-party assets and adapts CSS techniques from one site.

## Sample recording

- **File:** `public/samples/guitarset-rock-bb.flac` (served as `samples/guitarset-rock-bb.flac`), played and analysed when someone presses "Try a sample".
- **What:** take `01_Rock3-117-Bb_comp` from GuitarSet, solo acoustic guitar comping a rock progression in Bb major at 117 BPM, 33 s, from the dataset's mono microphone recording.
- **Changes:** converted from 16-bit 44.1 kHz WAV to FLAC (lossless) with `afconvert`; the audio is otherwise unchanged.
- **Credit:** Q. Xi, R. Bittner, J. Pauwels, X. Ye, J. P. Bello, "GuitarSet: A Dataset for Guitar Transcription", ISMIR 2018. Zenodo record [10.5281/zenodo.3371780](https://doi.org/10.5281/zenodo.3371780).
- **Licence:** [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). The app shows this credit and licence beside the button.

## Basic Pitch model

- **Files:** `public/models/basic-pitch/model.json` and `public/models/basic-pitch/group1-shard1of1.bin` (served as `models/basic-pitch/…`), loaded by the melody worker from the app's own origin.
- **What:** the trained Basic Pitch note-transcription model (16,782 parameters) in TensorFlow.js graph-model format, as shipped in the npm package `@spotify/basic-pitch` 1.0.1.
- **Changes:** none; copied unchanged from `node_modules/@spotify/basic-pitch/model/`.
- **Credit:** Copyright 2022 Spotify AB. R. M. Bittner, J. J. Bosch, D. Rubinstein, G. Meseguer-Brocal, S. Ewert, "A Lightweight Instrument-Agnostic Model for Polyphonic Note Transcription and Multipitch Estimation", ICASSP 2022.
- **Licence:** [Apache License 2.0](https://www.apache.org/licenses/LICENSE-2.0). The package ships no NOTICE file.

## Background techniques from CodeFronts

- **Files:** the `.backdrop-dots`, `.backdrop-spot`, `.backdrop-ring`, `.backdrop-water` and `.segmented` rules in `src/index.css`, drawn by `src/ui/backdrops/DotGrid.tsx`, `Spotlight.tsx`, `Ring.tsx` and `Ripple.tsx`, and by `src/ui/SegmentedControl.tsx`.
- **What:** the technique and key values of the [Animated Dot Grid Pattern](https://codefronts.com/motion/css-background-animations/animated-dot-grid-pattern/) demo: three tiled `radial-gradient` dot layers at 26 px and larger tiles drifting by one tile per 26 s loop, a brighter copy masked by a 115° stripe sweeping over 9 s, and a radial edge fade. The technique of the [Cursor Spotlight Follow Effect](https://codefronts.com/motion/css-background-animations/cursor-spotlight-follow-effect/) demo: the pointer writes two `@property`-registered percentages that CSS eases, a beam and a masked reveal layer share that position, and an idle orbit runs until the pointer moves. The geometry of the [Ring Layout with Rotate and TranslateZ](https://codefronts.com/design-styles/css-3d/midnight-coverflow/) demo: eight panels each placed by `rotateY(i × 45°)` then `translateZ(r)`, with the no-overlap radius `w × 1.2071`, and only the parent ring animated. The technique of the [Interactive Water Ripple Background](https://codefronts.com/motion/css-background-animations/interactive-or-click-to-expand-ripple-static-effects/) demo: each press spawns one self-removing element whose border and two pseudo-elements are three rings with staggered delays, growing while their border thins, and drags spawn more, spaced by distance. The technique of the [CSS Segmented Control with Motion-Path Comet Thumb](https://codefronts.com/components/css-button-groups/css-segmented-control-with-motion-path-comet-thumb-offset-path-arc-travel/) demo: radio inputs with a thumb and a blurred tail that share one arched `offset-path`, the tail's transition 0.3 s longer than the thumb's (0.5 s and 0.8 s on one curve).
- **Changes:** written fresh for this app: its colours, no density or motion options on the dots, a palette glow in place of the dot demo's, the spotlight's photograph replaced by a brighter grid over a colour wash and the ring's album art by gradient cards (the app makes no requests to other hosts), the ring's cards smaller and spaced on a wider circle without the demo's header, player bar or theme toggle, the water's photograph and SVG turbulence filter replaced by gradients and drifting ring layers, ripples kept off under reduced motion, and no motion under reduced motion. The segmented control takes any number of options: its arc and each option's stop are computed from the count and segment width (the demo hard-codes four stops at equal percentages, chosen with `:has()`), and under reduced motion its thumb takes a straight line quickly.
- **Credit:** CodeFronts, codefronts.com.
- **Licence:** MIT, as stated on the demo page.
