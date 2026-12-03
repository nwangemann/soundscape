/**
 * Practice audio: a click track played with the recording (Phase 3 decisions D4 and D5, ADR 0025).
 *
 * The `<audio>` element stays the player and the clock. The first time the click is switched on
 * (inside that click, so the browser lets the context start), the element is routed through Web
 * Audio: element → song gain → master → destination, with the click's own gain into the same
 * master, so song and click leave through one output with one latency. Until then playback is
 * untouched.
 *
 * A lookahead scheduler runs every 25 ms while playing: it reads both clocks, maps the beats due in
 * the next 200 ms of context time from media time to context time, and starts one short oscillator
 * per beat. A seek, a loop wrap (a seek too), a pause, a rate change or new beats cancel what is
 * pending and re-sync. A beat up to 30 ms behind the playhead at a re-sync still sounds at once, so
 * the first beat of a loop is not dropped.
 */
import type { Player } from '../player.ts';
import { clicksDue, contextTime, mediaTime, stretchLag, type ClockSync } from './schedule.ts';

/**
 * Seconds added to every scheduled click; calibrated by measurement (ADR 0025). At normal speed
 * the click landed within 2 ms of the song, so no offset is needed; slower speeds take off `stretchLag`.
 */
export const CLICK_OFFSET_SECONDS = 0;
/** Scheduler period and lookahead, in seconds of context time (D5). */
const TICK_SECONDS = 0.025;
const LOOKAHEAD_SECONDS = 0.2;
/** How far behind the playhead a beat may be at a re-sync and still sound. */
const CATCH_UP_SECONDS = 0.03;
/** A clock disagreement past this is a jump the events missed: re-sync. */
const RESYNC_SECONDS = 0.05;
/** Share of the clocks' disagreement corrected per tick, smoothing out reading noise. */
const SLEW = 0.1;
/** Click sound: length of the decay and its two pitches. */
const CLICK_SECONDS = 0.03;
const CLICK_HZ = 1000;
const ACCENT_HZ = 1500;
const CLICK_PEAK = 0.5;
/** Where the click volume starts, 0–1. */
export const DEFAULT_CLICK_VOLUME = 0.8;

export interface PracticeAudioSnapshot {
  readonly click: boolean;
  /** 0–1. */
  readonly clickVolume: number;
}

export interface PracticeAudio {
  /** Follow `element`; returns a function that stops following it. */
  attach(element: HTMLMediaElement): () => void;
  subscribe(listener: () => void): () => void;
  getSnapshot(): PracticeAudioSnapshot;
  /** Switch the click on or off. Call it from the listener's click: it may start audio. */
  setClick(on: boolean): void;
  setClickVolume(volume: number): void;
  /** The beats to click on (seconds), accented on the downbeats. */
  setBeats(beats: readonly number[], downbeats: readonly number[] | undefined): void;
  /** Close the audio context. */
  dispose(): void;
}

interface Graph {
  readonly context: AudioContext;
  readonly clickGain: GainNode;
}

// Not 'play': the clock only moves from 'playing', and syncing on both would click twice.
const MEDIA_EVENTS = ['seeking', 'seeked', 'playing', 'pause', 'ratechange'] as const;

export function createPracticeAudio(player: Player): PracticeAudio {
  const listeners = new Set<() => void>();
  let snapshot: PracticeAudioSnapshot = { click: false, clickVolume: DEFAULT_CLICK_VOLUME };
  let element: HTMLMediaElement | undefined;
  let graph: Graph | undefined;
  /** The element routed into the graph; an element can be routed only once. */
  let routed: HTMLMediaElement | undefined;
  let beats: readonly number[] = [];
  let downbeats: readonly number[] | undefined;
  let sync: ClockSync | undefined;
  /** Media time up to which clicks are scheduled. */
  let scheduledTo = 0;
  /** The envelopes of clicks not yet ended; disconnecting one silences its click. */
  let pending: GainNode[] = [];
  let timer: ReturnType<typeof setInterval> | undefined;
  let loop = player.getSnapshot().loop;

  function update(next: Partial<PracticeAudioSnapshot>) {
    snapshot = { ...snapshot, ...next };
    for (const listener of listeners) listener();
  }

  function build(): Graph {
    const context = new AudioContext();
    const master = context.createGain();
    master.connect(context.destination);
    const clickGain = context.createGain();
    clickGain.gain.value = snapshot.clickVolume;
    clickGain.connect(master);
    graph = { context, clickGain };
    route(graph, master);
    return graph;
  }

  /** Send the element through the graph (once per element: Web Audio allows no more). */
  function route(target: Graph, master: AudioNode) {
    if (!element || routed === element) return;
    const songGain = target.context.createGain();
    target.context.createMediaElementSource(element).connect(songGain).connect(master);
    routed = element;
  }

  /** Silence what is scheduled and forget the clock reading. */
  function resync() {
    for (const envelope of pending) envelope.disconnect();
    pending = [];
    sync = undefined;
  }

  function click(target: Graph, when: number, accent: boolean) {
    const { context } = target;
    const oscillator = context.createOscillator();
    oscillator.frequency.value = accent ? ACCENT_HZ : CLICK_HZ;
    const envelope = context.createGain();
    envelope.gain.setValueAtTime(CLICK_PEAK, when);
    envelope.gain.exponentialRampToValueAtTime(0.001, when + CLICK_SECONDS);
    oscillator.connect(envelope).connect(target.clickGain);
    oscillator.addEventListener(
      'ended',
      () => {
        envelope.disconnect();
        pending = pending.filter((p) => p !== envelope);
      },
      { once: true },
    );
    oscillator.start(when);
    oscillator.stop(when + CLICK_SECONDS);
    pending.push(envelope);
  }

  function tick() {
    if (!graph || !element || !snapshot.click) return;
    if (element.paused || element.seeking || element.readyState < 3) return;
    const now = graph.context.currentTime;
    const media = element.currentTime;
    const rate = element.playbackRate;
    if (sync && rate === sync.rate) {
      const error = media - mediaTime(sync, now);
      if (Math.abs(error) > RESYNC_SECONDS) resync();
      else sync = { ...sync, media: sync.media + error * SLEW };
    } else if (sync) {
      resync();
    }
    if (!sync) {
      sync = { media, context: now, rate };
      scheduledTo = media - CATCH_UP_SECONDS;
    }
    const horizon = mediaTime(sync, now + LOOKAHEAD_SECONDS);
    if (horizon <= scheduledTo) return;
    for (const due of clicksDue({ beats, downbeats, loop, from: scheduledTo, to: horizon })) {
      const when = contextTime(sync, due.time) + CLICK_OFFSET_SECONDS - stretchLag(sync.rate);
      click(graph, Math.max(now, when), due.accent);
    }
    scheduledTo = horizon;
  }

  function startTimer() {
    if (timer === undefined) timer = setInterval(tick, TICK_SECONDS * 1000);
  }

  function stopTimer() {
    if (timer !== undefined) clearInterval(timer);
    timer = undefined;
  }

  function onMediaEvent() {
    resync();
    tick();
  }

  // A new loop may end before what is already scheduled.
  function followLoop() {
    const next = player.getSnapshot().loop;
    if (next === loop) return;
    loop = next;
    resync();
  }

  return {
    attach(target) {
      element = target;
      for (const type of MEDIA_EVENTS) target.addEventListener(type, onMediaEvent);
      loop = player.getSnapshot().loop;
      const unsubscribe = player.subscribe(followLoop);
      return () => {
        unsubscribe();
        for (const type of MEDIA_EVENTS) target.removeEventListener(type, onMediaEvent);
        if (element === target) element = undefined;
        resync();
      };
    },
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    getSnapshot: () => snapshot,
    setClick(on) {
      if (on === snapshot.click) return;
      update({ click: on });
      resync();
      if (!on) {
        stopTimer();
        return;
      }
      const target = graph ?? build();
      // Inside the listener's click, so the browser lets the context start.
      target.context.resume().catch(() => undefined);
      startTimer();
      tick();
    },
    setClickVolume(volume) {
      update({ clickVolume: volume });
      if (graph) graph.clickGain.gain.value = volume;
    },
    setBeats(nextBeats, nextDownbeats) {
      beats = nextBeats;
      downbeats = nextDownbeats;
      resync();
    },
    dispose() {
      stopTimer();
      resync();
      graph?.context.close().catch(() => undefined);
      graph = undefined;
    },
  };
}
