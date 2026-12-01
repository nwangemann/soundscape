import { describe, expect, it } from 'vitest';
import { sampleUrl } from './sample.ts';

describe('sampleUrl', () => {
  it('joins the base and the sample path once', () => {
    expect(sampleUrl('/')).toBe('/samples/guitarset-rock-bb.flac');
    expect(sampleUrl('/app/')).toBe('/app/samples/guitarset-rock-bb.flac');
    expect(sampleUrl('/app')).toBe('/app/samples/guitarset-rock-bb.flac');
  });
});
