/**
 * Mix channels to mono by averaging them sample by sample, so a sound panned hard to one side
 * keeps half its level and a sound in the centre keeps its full level. One channel is returned
 * unchanged.
 */
export function mixToMono(channels: readonly Float32Array[]): Float32Array {
  const [first, ...rest] = channels;
  if (first === undefined) throw new Error('mixToMono needs at least one channel');
  if (rest.length === 0) return first;
  for (const channel of rest)
    if (channel.length !== first.length)
      throw new Error(`Channel lengths differ: ${first.length} and ${channel.length}`);
  const mono = Float32Array.from(first);
  for (const channel of rest) for (let i = 0; i < mono.length; i++) mono[i]! += channel[i]!;
  const scale = 1 / channels.length;
  for (let i = 0; i < mono.length; i++) mono[i]! *= scale;
  return mono;
}
