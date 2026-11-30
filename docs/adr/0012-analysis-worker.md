# 12. Analysis in a Web Worker with plain messages

- Status: accepted
- Date: 2026-11-30

## Context

A 4-minute song takes 1.6–1.8 s to analyse in Node. Run on the main thread, that would freeze the page, so the analysis needs a Web Worker. The plan named Comlink for the worker interface. The interface also has to report progress, and it has to get decoded audio into the worker. `decodeAudioData` needs an audio context, and workers have none.

## Decision

- The main thread decodes the file with `OfflineAudioContext.decodeAudioData`, at the file's own sample rate. It copies each channel out of the `AudioBuffer` and transfers the copies to the worker, so the audio is not copied a second time.
- The worker mixes the channels to mono (`mixToMono` in `src/core/mono.ts`), runs `analyze()` and posts the result. One worker is created per file and closed when its analysis ends.
- `analyze()` takes an optional `onProgress` callback, called after each of its six stages. The worker forwards each call as a message.
- The protocol is three typed messages (`progress`, `result`, `error`) in `src/worker/protocol.ts`. It does not use Comlink.
- The worker is created with `new Worker(new URL('./analysis.worker.ts', import.meta.url), { type: 'module' })`, the form Vite 8 recommends. Vite bundles it as its own chunk.

## Consequences

- No new dependency. With one request type, Comlink would save little code. Its callbacks from the worker would need `Comlink.proxy`, which adds a second message channel.
- Progress moves in six equal steps, not in proportion to time. The chromagram and onset stages take most of the time.
- The user interface could stay responsive while a file is analysed. The e2e test checks that a worker runs and returns the right key and tempo for a synthetic clip. It does not measure responsiveness.
- Decoding still runs on the main thread. Browsers decode in the background, but a long file can still delay the page briefly.
