// The sample recording bundled with the app, so someone without a file to hand can see an
// analysis. It is served from the app's own origin (`public/samples/`); nothing is fetched from
// anywhere else. Credited in THIRD_PARTY_NOTICES.md and docs/data-sources.md.

export interface Sample {
  /** Path under the app's base URL. */
  readonly path: string;
  /** Name the analysis shows for the file. */
  readonly fileName: string;
  readonly type: string;
  /** What it is, in a few words. */
  readonly title: string;
  /** Attribution the licence asks for, shown beside the button. */
  readonly credit: string;
  readonly licence: string;
  readonly licenceUrl: string;
  readonly sourceUrl: string;
}

export const SAMPLE: Sample = {
  path: 'samples/guitarset-rock-bb.flac',
  fileName: 'GuitarSet rock comping in Bb (sample).flac',
  type: 'audio/flac',
  title: 'rock rhythm guitar in Bb, 33 s',
  credit: 'GuitarSet, Xi et al. (2018), take 01_Rock3-117-Bb_comp',
  licence: 'CC BY 4.0',
  licenceUrl: 'https://creativecommons.org/licenses/by/4.0/',
  sourceUrl: 'https://doi.org/10.5281/zenodo.3371780',
};

/** The sample's URL under `base` (Vite's `import.meta.env.BASE_URL`, which ends in a slash). */
export function sampleUrl(base: string, sample: Sample = SAMPLE): string {
  return `${base.endsWith('/') ? base : `${base}/`}${sample.path}`;
}
