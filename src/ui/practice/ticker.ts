/**
 * The practice scheduler's heartbeat (ADR 0030). Browsers slow a hidden page's timers to once a
 * second, and after five minutes to once a minute, so a scheduler on `setInterval` falls behind
 * the song. An AudioWorklet runs on the audio thread, which is not throttled: a tiny processor
 * that makes no sound posts a message every `seconds` of audio time, and each message runs the
 * tick on the main thread. Scheduling stays on the main thread, since it reads the media
 * element's clock.
 *
 * The worklet loads asynchronously; until it is ready, and wherever `audioWorklet` is missing or
 * the module fails to load, `setInterval` drives the tick instead.
 */
import { tickFrames } from './schedule.ts';

/** The processor's registered name. */
export const TICK_PROCESSOR = 'soundscape-tick';

/**
 * The worklet module, loaded from a Blob URL so it needs no separate asset. It counts render
 * quanta and posts once every `frames` frames; its output stays silent.
 */
export const TICK_WORKLET_SOURCE = `
registerProcessor(${JSON.stringify(TICK_PROCESSOR)}, class extends AudioWorkletProcessor {
  constructor(options) {
    super();
    this.frames = options.processorOptions.frames;
    this.count = 0;
  }
  process() {
    this.count += 128;
    if (this.count >= this.frames) {
      this.count -= this.frames;
      this.port.postMessage(0);
    }
    return true;
  }
});
`;

export interface Ticker {
  start(): void;
  stop(): void;
  /** What drives the tick now: the worklet once it has loaded, else the timer. */
  readonly source: 'worklet' | 'timer';
}

export function createTicker(context: AudioContext, seconds: number, onTick: () => void): Ticker {
  let running = false;
  let timer: ReturnType<typeof setInterval> | undefined;
  let node: AudioWorkletNode | undefined;

  function startTimer() {
    if (timer === undefined) timer = setInterval(onTick, seconds * 1000);
  }

  function stopTimer() {
    if (timer !== undefined) clearInterval(timer);
    timer = undefined;
  }

  function startNode(target: AudioWorkletNode) {
    // Connected to the output so the browser keeps processing it; it adds only silence.
    target.connect(context.destination);
  }

  async function load() {
    if (!context.audioWorklet || typeof AudioWorkletNode === 'undefined') return;
    const url = URL.createObjectURL(
      new Blob([TICK_WORKLET_SOURCE], { type: 'application/javascript' }),
    );
    try {
      await context.audioWorklet.addModule(url);
    } finally {
      URL.revokeObjectURL(url);
    }
    const loaded = new AudioWorkletNode(context, TICK_PROCESSOR, {
      numberOfInputs: 0,
      numberOfOutputs: 1,
      processorOptions: { frames: tickFrames(context.sampleRate, seconds) },
    });
    loaded.port.addEventListener('message', () => {
      if (running) onTick();
    });
    loaded.port.start();
    node = loaded;
    if (running) {
      stopTimer();
      startNode(loaded);
    }
  }

  load().catch(() => undefined);

  return {
    start() {
      if (running) return;
      running = true;
      if (node) startNode(node);
      else startTimer();
    },
    stop() {
      running = false;
      stopTimer();
      node?.disconnect();
    },
    get source() {
      return node ? 'worklet' : 'timer';
    },
  };
}
