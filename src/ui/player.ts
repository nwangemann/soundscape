/**
 * The player's state as one small store. The `<audio>` element stays the
 * player and the clock; this store follows it and is what the timeline and the practice bar read,
 * through `useSyncExternalStore`. Pure TypeScript apart from the element it is attached to, so it
 * is unit-tested against a fake element.
 *
 * With a loop set, playback wraps from the loop's end to its start by a media seek (ADR 0025: a seam of
 * tens of milliseconds, accepted). A seek by the listener to outside the loop clears it.
 */
import { keepsLoop, wrap, type Loop } from './loop.ts';

export interface PlayerSnapshot {
  /** Seconds into the recording. */
  readonly time: number;
  /** Seconds, once the element knows it. */
  readonly duration: number | undefined;
  readonly playing: boolean;
  /** Playback rate, 1 at normal speed. */
  readonly rate: number;
  readonly loop: Loop | undefined;
}

/** The few parts of an `HTMLMediaElement` the store uses. */
export interface PlayerElement extends EventTarget {
  currentTime: number;
  readonly duration: number;
  readonly paused: boolean;
  readonly seeking: boolean;
  playbackRate: number;
  preservesPitch: boolean;
  play(): Promise<void>;
  pause(): void;
}

export interface Player {
  /** Follow `element`; returns a function that stops following it (a React 19 ref cleanup). */
  attach(element: PlayerElement): () => void;
  subscribe(listener: () => void): () => void;
  getSnapshot(): PlayerSnapshot;
  /** Media time now, read from the element (the snapshot's time is a frame old while playing). */
  now(): number;
  seek(seconds: number): void;
  /** Play when paused, pause when playing. */
  toggle(): void;
  /** Play at `rate` (1 is normal speed) at the recording's own pitch. */
  setRate(rate: number): void;
  /** Repeat `loop` (seeking to its start when the playhead is outside it), or stop looping. */
  setLoop(loop: Loop | undefined): void;
}

export interface PlayerOptions {
  readonly requestAnimationFrame?: (callback: () => void) => number;
  readonly cancelAnimationFrame?: (handle: number) => void;
}

const EVENTS = [
  'loadedmetadata',
  'durationchange',
  'timeupdate',
  'seeking',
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

  /** Move the playhead without judging whether the listener left the loop. */
  function moveTo(seconds: number) {
    if (element) element.currentTime = seconds;
    update({ time: seconds });
  }

  /** Read the clock, wrapping to the loop's start once playback reaches its end. */
  function followTime(target: PlayerElement) {
    // Mid-seek the clock reads the target already; the seek's own events decide about the loop.
    const to = target.seeking ? undefined : wrap(target.currentTime, snapshot.loop);
    if (to === undefined) update({ time: target.currentTime });
    else moveTo(to);
  }

  // timeupdate fires only a few times a second; follow the audio clock every frame while playing.
  // timeupdate still wraps the loop in a hidden tab, where frames stop.
  function startTicking() {
    if (frame !== undefined) return;
    const tick = () => {
      if (element) followTime(element);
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
        followTime(target);
        return;
      case 'seeking':
      case 'seeked':
        // A seek from the native controls to outside the loop ends it (ours stay inside).
        if (snapshot.loop && !keepsLoop(target.currentTime, snapshot.loop)) {
          update({ loop: undefined });
        }
        update({ time: target.currentTime });
        return;
      case 'play':
        update({ playing: true });
        startTicking();
        return;
      case 'ended':
        // A loop that runs to the end of the recording can reach it before a frame wraps it.
        if (snapshot.loop) {
          moveTo(snapshot.loop.start);
          target.play().catch(() => undefined);
          return;
        }
        update({ playing: false, time: target.currentTime });
        stopTicking();
        return;
      case 'pause':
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
    now: () => element?.currentTime ?? snapshot.time,
    seek(seconds) {
      if (snapshot.loop && !keepsLoop(seconds, snapshot.loop)) update({ loop: undefined });
      moveTo(seconds);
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
      if (!element) {
        update({ rate });
        return;
      }
      // Set before the rate: the browser keeps the pitch only when told to (D4).
      element.preservesPitch = true;
      element.playbackRate = rate;
    },
    setLoop(loop) {
      update({ loop });
      if (loop && (!keepsLoop(snapshot.time, loop) || wrap(snapshot.time, loop) !== undefined)) {
        moveTo(loop.start);
      }
    },
  };
}

/** The speed slider's range, in percent of normal speed. */
export const SPEED_MIN = 50;
export const SPEED_MAX = 100;
export const SPEED_STEP = 5;

/** A rate as a whole percentage: 0.75 → 75. */
export const speedPercent = (rate: number) => Math.round(rate * 100);

/**
 * Where the speed slider sits for a rate. A rate set outside its range (the browser's own speed
 * menu offers 2×) pins it to the nearer end; the clock still shows the real value.
 */
export const sliderSpeed = (rate: number) =>
  Math.min(SPEED_MAX, Math.max(SPEED_MIN, speedPercent(rate)));

/** Controls that use Space themselves; Space on the timeline toggles play everywhere else. */
const OWNS_SPACE = new Set(['BUTTON', 'INPUT', 'SELECT', 'TEXTAREA', 'AUDIO', 'VIDEO']);

/** Whether Space pressed with focus on an element of this tag should toggle play. */
export const spaceTogglesPlay = (tagName: string) => !OWNS_SPACE.has(tagName.toUpperCase());
