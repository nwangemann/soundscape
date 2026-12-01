# Third-party notices

npm dependencies and their licences are listed in [docs/dependencies.md](docs/dependencies.md). The app bundles one third-party asset.

## Sample recording

- **File:** `public/samples/guitarset-rock-bb.flac` (served as `samples/guitarset-rock-bb.flac`), played and analysed when someone presses "Try a sample".
- **What:** take `01_Rock3-117-Bb_comp` from GuitarSet, solo acoustic guitar comping a rock progression in Bb major at 117 BPM, 33 s, from the dataset's mono microphone recording.
- **Changes:** converted from 16-bit 44.1 kHz WAV to FLAC (lossless) with `afconvert`; the audio is otherwise unchanged.
- **Credit:** Q. Xi, R. Bittner, J. Pauwels, X. Ye, J. P. Bello, "GuitarSet: A Dataset for Guitar Transcription", ISMIR 2018. Zenodo record [10.5281/zenodo.3371780](https://doi.org/10.5281/zenodo.3371780).
- **Licence:** [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). The app shows this credit and licence beside the button.
