/**
 * Practice audio: a click track and a chord backing played with the recording (ADR 0025).
 *
 * The `<audio>` element stays the player and the clock. The first time the click or the chords
 * are switched on (inside that click, so the browser lets the context start), the element is
 * routed through Web Audio: element → song gain → master → destination, with the click's and the
 * chords' gains into the same master, so everything leaves through one output with one latency.
 * Until then playback is untouched.
 *
 * A lookahead scheduler runs every 25 ms while playing, driven by an AudioWorklet so a hidden page
 * keeps time (`ticker.ts`, ADR 0030): it reads both clocks, maps what is due in the next 200 ms of
 * context time (1.5 s while the page is hidden) from media time to context time, and starts one short
 * oscillator per beat for the click and one voice per note for the chords (each note's length
 * divided by the rate, so it lasts as long as its stretch of the song at any speed). A seek, a
 * loop wrap (a seek too), a pause, a rate change, a new loop, new beats or corrected chords cancel
 * what is pending and re-sync. A beat or strike up to 30 ms behind the playhead at a re-sync still
 * sounds at once, so the first beat of a loop is not dropped.
 */
import type { ChordEstimate } from '@/core/analysis.ts';
import { chordStrikes } from '@/core/midi.ts';
import type { Player } from '../player.ts';
import {
  clicksDue,
  contextTime,
  lookahead,
  mediaTime,
  mixGains,
  notesDue,
  stretchLag,
  type ClockSync,
  type ScheduledNote,
} from './schedule.ts';
import { createTicker, type Ticker } from './ticker.ts';
import { playNote } from './voice.ts';

/**
 * Seconds added to everything scheduled; calibrated by measurement (ADR 0025). At normal speed the
 * click landed within 2 ms of the song, so no offset is needed; slower speeds take off `stretchLag`.
 */
export const CLICK_OFFSET_SECONDS = 0;
/** Scheduler period, in seconds of context time; the lookahead is in `schedule.ts`. */
const TICK_SECONDS = 0.025;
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
/** Where the Song ↔ Chords balance starts, 0–100: both at full gain. */
export const DEFAULT_BALANCE = 50;

export interface PracticeAudioSnapshot {
  readonly click: boolean;
  /** 0–1. */
  readonly clickVolume: number;
  readonly chords: boolean;
  /** Song ↔ Chords, 0–100. */
  readonly balance: number;
}

/** What the practice audio plays along to. */
export interface PracticeMusic {
  readonly beats: readonly number[];
  readonly downbeats?: readonly number[] | undefined;
  /** The chords as corrected. */
  readonly chords: readonly ChordEstimate[];
}

export interface PracticeAudio {
  /** Follow `element`; returns a function that stops following it. */
  attach(element: HTMLMediaElement): () => void;
  subscribe(listener: () => void): () => void;
  getSnapshot(): PracticeAudioSnapshot;
  /** Switch the click on or off. Call it from the listener's click: it may start audio. */
  setClick(on: boolean): void;
  setClickVolume(volume: number): void;
  /** Switch the chord backing on or off. Call it from the listener's click: it may start audio. */
  setChords(on: boolean): void;
  setBalance(balance: number): void;
  /** The beats to click on (accented on the downbeats) and the chords to play. */
  setMusic(music: PracticeMusic): void;
  /** Close the audio context. */
  dispose(): void;
}

interface Graph {
  readonly context: AudioContext;
  readonly master: GainNode;
  readonly clickGain: GainNode;
  readonly chordGain: GainNode;
  readonly ticker: Ticker;
  songGain?: GainNode;
}

// Not 'play': the clock only moves from 'playing', and syncing on both would play twice.
const MEDIA_EVENTS = ['seeking', 'seeked', 'playing', 'pause', 'ratechange'] as const;

export function createPracticeAudio(player: Player): PracticeAudio {
  const listeners = new Set<() => void>();
  let snapshot: PracticeAudioSnapshot = {
    click: false,
    clickVolume: DEFAULT_CLICK_VOLUME,
    chords: false,
    balance: DEFAULT_BALANCE,
  };
  let element: HTMLMediaElement | undefined;
  let graph: Graph | undefined;
  /** The element routed into the graph; an element can be routed only once. */
  let routed: HTMLMediaElement | undefined;
  let beats: readonly number[] = [];
  let downbeats: readonly number[] | undefined;
  let notes: readonly ScheduledNote[] = [];
  let sync: ClockSync | undefined;
  /** Media time up to which everything is scheduled. */
  let scheduledTo = 0;
  /** The envelopes of sounds not yet ended; disconnecting one silences its sound. */
  let pending: GainNode[] = [];
  let loop = player.getSnapshot().loop;

  function update(next: Partial<PracticeAudioSnapshot>) {
    snapshot = { ...snapshot, ...next };
    for (const listener of listeners) listener();
  }

  function applyGains() {
    if (!graph) return;
    const mix = mixGains(snapshot.balance, snapshot.chords);
    graph.clickGain.gain.value = snapshot.clickVolume;
    graph.chordGain.gain.value = mix.chords;
    if (graph.songGain) graph.songGain.gain.value = mix.song;
  }

  function build(): Graph {
    const context = new AudioContext();
    const master = context.createGain();
    master.connect(context.destination);
    const clickGain = context.createGain();
    clickGain.connect(master);
    const chordGain = context.createGain();
    chordGain.connect(master);
    const ticker = createTicker(context, TICK_SECONDS, tick);
    const built: Graph = { context, master, clickGain, chordGain, ticker };
    graph = built;
    route(built);
    applyGains();
    return built;
  }

  /** Send the element through the graph (once per element: Web Audio allows no more). */
  function route(target: Graph) {
    if (!element || routed === element) return;
    const songGain = target.context.createGain();
    target.context.createMediaElementSource(element).connect(songGain).connect(target.master);
    target.songGain = songGain;
    routed = element;
  }

  /** Silence what is scheduled and forget the clock reading. */
  function resync() {
    for (const envelope of pending) envelope.disconnect();
    pending = [];
    sync = undefined;
  }

  /** Keep `envelope` until its sound ends, so a re-sync can silence it. */
  function track(source: OscillatorNode, envelope: GainNode) {
    pending.push(envelope);
    source.addEventListener(
      'ended',
      () => {
        envelope.disconnect();
        pending = pending.filter((p) => p !== envelope);
      },
      { once: true },
    );
  }

  function click(target: Graph, when: number, accent: boolean) {
    const { context } = target;
    const oscillator = context.createOscillator();
    oscillator.frequency.value = accent ? ACCENT_HZ : CLICK_HZ;
    const envelope = context.createGain();
    envelope.gain.setValueAtTime(CLICK_PEAK, when);
    envelope.gain.exponentialRampToValueAtTime(0.001, when + CLICK_SECONDS);
    oscillator.connect(envelope).connect(target.clickGain);
    track(oscillator, envelope);
    oscillator.start(when);
    oscillator.stop(when + CLICK_SECONDS);
  }

  function tick() {
    if (!graph || !element || !(snapshot.click || snapshot.chords)) return;
    if (element.paused || element.seeking || element.readyState < 3) return;
    const now = graph.context.currentTime;
    const media = element.currentTime;
    const rate = element.playbackRate;
    let reading = sync;
    if (reading && rate === reading.rate) {
      const error = media - mediaTime(reading, now);
      if (Math.abs(error) > RESYNC_SECONDS) resync();
      else sync = { ...reading, media: reading.media + error * SLEW };
    } else if (reading) {
      resync();
    }
    if (!sync) {
      sync = { media, context: now, rate };
      scheduledTo = media - CATCH_UP_SECONDS;
    }
    reading = sync;
    const horizon = mediaTime(reading, now + lookahead(document.hidden));
    if (horizon <= scheduledTo) return;
    const lag = CLICK_OFFSET_SECONDS - stretchLag(rate);
    const at = (time: number) => Math.max(now, contextTime(reading, time) + lag);
    const window = { loop, from: scheduledTo, to: horizon };
    if (snapshot.click) {
      for (const due of clicksDue({ ...window, beats, downbeats })) {
        click(graph, at(due.time), due.accent);
      }
    }
    if (snapshot.chords) {
      for (const note of notesDue({ ...window, notes })) {
        const voice = playNote(
          graph.context,
          graph.chordGain,
          note,
          at(note.start),
          (note.end - note.start) / rate,
        );
        track(voice.oscillator, voice.envelope);
      }
    }
    scheduledTo = horizon;
  }

  function startTimer() {
    graph?.ticker.start();
  }

  function stopTimer() {
    graph?.ticker.stop();
  }

  /** Start or stop the scheduler after the click or the chords were switched. */
  function switched() {
    resync();
    applyGains();
    if (!snapshot.click && !snapshot.chords) {
      stopTimer();
      return;
    }
    const target = graph ?? build();
    // Inside the listener's click, so the browser lets the context start.
    target.context.resume().catch(() => undefined);
    startTimer();
    tick();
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
      switched();
    },
    setClickVolume(volume) {
      update({ clickVolume: volume });
      applyGains();
    },
    setChords(on) {
      if (on === snapshot.chords) return;
      update({ chords: on });
      switched();
    },
    setBalance(balance) {
      update({ balance });
      applyGains();
    },
    setMusic(music) {
      beats = music.beats;
      downbeats = music.downbeats;
      notes = chordStrikes(music.chords, music.beats);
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
