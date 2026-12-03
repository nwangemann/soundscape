/**
 * The player's state as one small store (Phase 3 decision D6). The `<audio>` element stays the
 * player and the clock; this store follows it and is what the timeline and the practice bar read,
 * through `useSyncExternalStore`. Pure TypeScript apart from the element it is attached to, so it
 * is unit-tested against a fake element.
 */

/** A stretch of the recording to repeat. Only stored for now; looping itself comes later. */
export interface PlayerLoop {
  readonly start: number;
  readonly end: number;
  readonly label?: string | undefined;
}

export interface PlayerSnapshot {
  /** Seconds into the recording. */
  readonly time: number;
  /** Seconds, once the element knows it. */
  readonly duration: number | undefined;
  readonly playing: boolean;
  /** Playback rate, 1 at normal speed. */
  readonly rate: number;
  readonly loop: PlayerLoop | undefined;
}

/** The few parts of an `HTMLMediaElement` the store uses. */
export interface PlayerElement extends EventTarget {
  currentTime: number;
  readonly duration: number;
  readonly paused: boolean;
  playbackRate: number;
  play(): Promise<void>;
  pause(): void;
}

export interface Player {
  /** Follow `element`; returns a function that stops following it (a React 19 ref cleanup). */
  attach(element: PlayerElement): () => void;
  subscribe(listener: () => void): () => void;
  getSnapshot(): PlayerSnapshot;
  seek(seconds: number): void;
  /** Play when paused, pause when playing. */
  toggle(): void;
  setRate(rate: number): void;
  setLoop(loop: PlayerLoop | undefined): void;
}

export interface PlayerOptions {
  readonly requestAnimationFrame?: (callback: () => void) => number;
  readonly cancelAnimationFrame?: (handle: number) => void;
}

const EVENTS = [
  'loadedmetadata',
  'durationchange',
  'timeupdate',
  'seeked',
  'play',
  'pause',
  'ended',
  'ratechange',
] as const;

const finite = (value: number) => (Number.isFinite(value) ? value : undefined);

const INITIAL: PlayerSnapshot = {
  time: 0,
  duration: undefined,
  playing: false,
  rate: 1,
  loop: undefined,
};

export function createPlayer(options: PlayerOptions = {}): Player {
  const requestFrame =
    options.requestAnimationFrame ?? ((callback) => globalThis.requestAnimationFrame(callback));
  const cancelFrame =
    options.cancelAnimationFrame ?? ((handle) => globalThis.cancelAnimationFrame(handle));
  const listeners = new Set<() => void>();
  let snapshot = INITIAL;
  let element: PlayerElement | undefined;
  let frame: number | undefined;

  /** Replace the snapshot only when a value changes, so readers re-render only then. */
  function update(next: Partial<PlayerSnapshot>) {
    const changed = (Object.keys(next) as (keyof PlayerSnapshot)[]).some(
      (key) => next[key] !== snapshot[key],
    );
    if (!changed) return;
    snapshot = { ...snapshot, ...next };
    for (const listener of listeners) listener();
  }

  // timeupdate fires only a few times a second; follow the audio clock every frame while playing.
  function startTicking() {
    if (frame !== undefined) return;
    const tick = () => {
      if (element) update({ time: element.currentTime });
      frame = requestFrame(tick);
    };
    frame = requestFrame(tick);
  }

  function stopTicking() {
    if (frame === undefined) return;
    cancelFrame(frame);
    frame = undefined;
  }

  function follow(target: PlayerElement, type: (typeof EVENTS)[number]) {
    switch (type) {
      case 'loadedmetadata':
      case 'durationchange':
        update({ duration: finite(target.duration) });
        return;
      case 'timeupdate':
      case 'seeked':
        update({ time: target.currentTime });
        return;
      case 'play':
        update({ playing: true });
        startTicking();
        return;
      case 'pause':
      case 'ended':
        update({ playing: false, time: target.currentTime });
        stopTicking();
        return;
      case 'ratechange':
        update({ rate: target.playbackRate });
        return;
    }
  }

  return {
    attach(target) {
      element = target;
      const handlers = EVENTS.map((type) => {
        const handler = () => follow(target, type);
        target.addEventListener(type, handler);
        return [type, handler] as const;
      });
      update({
        time: target.currentTime,
        duration: finite(target.duration),
        playing: !target.paused,
        rate: target.playbackRate,
      });
      if (!target.paused) startTicking();
      return () => {
        for (const [type, handler] of handlers) target.removeEventListener(type, handler);
        stopTicking();
        if (element === target) element = undefined;
      };
    },
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    getSnapshot: () => snapshot,
    seek(seconds) {
      if (element) element.currentTime = seconds;
      update({ time: seconds });
    },
    toggle() {
      if (!element) return;
      if (element.paused) {
        // A refused play (no user gesture, no audio yet) leaves the player paused; nothing to do.
        element.play().catch(() => undefined);
      } else {
        element.pause();
      }
    },
    setRate(rate) {
      if (element) element.playbackRate = rate;
      else update({ rate });
    },
    setLoop(loop) {
      update({ loop });
    },
  };
}

/** Controls that use Space themselves; Space on the timeline toggles play everywhere else. */
const OWNS_SPACE = new Set(['BUTTON', 'INPUT', 'SELECT', 'TEXTAREA', 'AUDIO', 'VIDEO']);

/** Whether Space pressed with focus on an element of this tag should toggle play. */
export const spaceTogglesPlay = (tagName: string) => !OWNS_SPACE.has(tagName.toUpperCase());
