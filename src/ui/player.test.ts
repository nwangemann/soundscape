import { describe, expect, it } from 'vitest';
import { createPlayer, spaceTogglesPlay, type PlayerElement } from './player.ts';

/** An `EventTarget` with the media fields the store uses; it fires events as a browser would. */
class FakeElement extends EventTarget implements PlayerElement {
  currentTime = 0;
  duration = Number.NaN;
  paused = true;
  playbackRate = 1;
  refusePlay = false;
  async play() {
    if (this.refusePlay) throw new Error('NotAllowedError');
    this.paused = false;
    this.fire('play');
  }
  pause() {
    this.paused = true;
    this.fire('pause');
  }
  fire(type: string) {
    this.dispatchEvent(new Event(type));
  }
}

/** Animation frames that run only when the test says so. */
function fakeFrames() {
  const pending = new Map<number, () => void>();
  let next = 1;
  return {
    pending,
    requestAnimationFrame: (callback: () => void) => {
      pending.set(next, callback);
      return next++;
    },
    cancelAnimationFrame: (handle: number) => {
      pending.delete(handle);
    },
    run() {
      const callbacks = [...pending.values()];
      pending.clear();
      for (const callback of callbacks) callback();
    },
  };
}

function setup() {
  const frames = fakeFrames();
  const player = createPlayer(frames);
  const element = new FakeElement();
  let notified = 0;
  player.subscribe(() => notified++);
  const detach = player.attach(element);
  return { frames, player, element, detach, notifications: () => notified };
}

describe('createPlayer', () => {
  it('starts paused at zero with no duration', () => {
    expect(createPlayer().getSnapshot()).toEqual({
      time: 0,
      duration: undefined,
      playing: false,
      rate: 1,
      loop: undefined,
    });
  });

  it('reads the element when attached', () => {
    const player = createPlayer(fakeFrames());
    const element = new FakeElement();
    element.currentTime = 3;
    element.duration = 30;
    element.playbackRate = 0.5;
    player.attach(element);
    expect(player.getSnapshot()).toMatchObject({ time: 3, duration: 30, rate: 0.5 });
  });

  it('follows the duration once metadata loads', () => {
    const { player, element } = setup();
    element.duration = 33;
    element.fire('loadedmetadata');
    expect(player.getSnapshot().duration).toBe(33);
    element.duration = Number.POSITIVE_INFINITY;
    element.fire('durationchange');
    expect(player.getSnapshot().duration).toBeUndefined();
  });

  it('follows timeupdate and seeked', () => {
    const { player, element } = setup();
    element.currentTime = 4;
    element.fire('timeupdate');
    expect(player.getSnapshot().time).toBe(4);
    element.currentTime = 9;
    element.fire('seeked');
    expect(player.getSnapshot().time).toBe(9);
  });

  it('ticks every frame while playing and stops on pause', async () => {
    const { player, element, frames } = setup();
    player.toggle();
    await Promise.resolve();
    expect(player.getSnapshot().playing).toBe(true);
    element.currentTime = 1.25;
    frames.run();
    expect(player.getSnapshot().time).toBe(1.25);
    element.currentTime = 1.5;
    frames.run();
    expect(player.getSnapshot().time).toBe(1.5);
    player.toggle();
    expect(player.getSnapshot().playing).toBe(false);
    expect(frames.pending.size).toBe(0);
  });

  it('stops ticking when the recording ends', () => {
    const { player, element, frames } = setup();
    element.paused = false;
    element.fire('play');
    expect(frames.pending.size).toBe(1);
    element.paused = true;
    element.currentTime = 33;
    element.fire('ended');
    expect(player.getSnapshot()).toMatchObject({ playing: false, time: 33 });
    expect(frames.pending.size).toBe(0);
  });

  it('keeps one frame loop however often play fires', () => {
    const { element, frames } = setup();
    element.fire('play');
    element.fire('play');
    expect(frames.pending.size).toBe(1);
  });

  it('stays paused when the browser refuses to play', async () => {
    const { player, element } = setup();
    element.refusePlay = true;
    player.toggle();
    await Promise.resolve();
    expect(player.getSnapshot().playing).toBe(false);
  });

  it('seeks the element and moves the clock at once', () => {
    const { player, element } = setup();
    player.seek(12);
    expect(element.currentTime).toBe(12);
    expect(player.getSnapshot().time).toBe(12);
  });

  it('sets the rate on the element and follows ratechange', () => {
    const { player, element } = setup();
    player.setRate(0.75);
    expect(element.playbackRate).toBe(0.75);
    element.fire('ratechange');
    expect(player.getSnapshot().rate).toBe(0.75);
  });

  it('stores a loop', () => {
    const { player } = setup();
    player.setLoop({ start: 2, end: 4, label: 'A' });
    expect(player.getSnapshot().loop).toEqual({ start: 2, end: 4, label: 'A' });
    player.setLoop(undefined);
    expect(player.getSnapshot().loop).toBeUndefined();
  });

  it('replaces the snapshot only when a value changes', () => {
    const { player, element, notifications } = setup();
    const before = player.getSnapshot();
    const count = notifications();
    element.fire('timeupdate');
    element.fire('ratechange');
    expect(player.getSnapshot()).toBe(before);
    expect(notifications()).toBe(count);
    element.currentTime = 1;
    element.fire('timeupdate');
    expect(player.getSnapshot()).not.toBe(before);
    expect(notifications()).toBe(count + 1);
  });

  it('stops following the element when detached', () => {
    const { player, element, frames, detach } = setup();
    element.fire('play');
    detach();
    expect(frames.pending.size).toBe(0);
    element.currentTime = 5;
    element.fire('timeupdate');
    expect(player.getSnapshot().time).toBe(0);
    player.seek(7);
    expect(element.currentTime).toBe(5);
  });

  it('lets a listener unsubscribe', () => {
    const player = createPlayer(fakeFrames());
    let calls = 0;
    const unsubscribe = player.subscribe(() => calls++);
    player.seek(1);
    unsubscribe();
    player.seek(2);
    expect(calls).toBe(1);
  });
});

describe('spaceTogglesPlay', () => {
  it('leaves Space to buttons, form fields and the native player', () => {
    for (const tag of ['BUTTON', 'input', 'SELECT', 'TEXTAREA', 'AUDIO']) {
      expect(spaceTogglesPlay(tag)).toBe(false);
    }
    expect(spaceTogglesPlay('SECTION')).toBe(true);
    expect(spaceTogglesPlay('DIV')).toBe(true);
  });
});
