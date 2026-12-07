import { describe, expect, it } from 'vitest';
import {
  createPlayer,
  sliderSpeed,
  spaceTogglesPlay,
  speedPercent,
  type PlayerElement,
} from './player.ts';

/** An `EventTarget` with the media fields the store uses; it fires events as a browser would. */
class FakeElement extends EventTarget implements PlayerElement {
  currentTime = 0;
  duration = Number.NaN;
  paused = true;
  seeking = false;
  playbackRate = 1;
  preservesPitch = false;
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

  it('reads media time now from the element, between frames', () => {
    const player = createPlayer(fakeFrames());
    expect(player.now()).toBe(0);
    const element = new FakeElement();
    player.attach(element);
    element.currentTime = 7.25;
    expect(player.now()).toBe(7.25);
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

  it('keeps the pitch, setting it before the rate', () => {
    const { player, element } = setup();
    const order: string[] = [];
    // Record each write, in order, on the element itself (its class fields would shadow a subclass).
    for (const key of ['playbackRate', 'preservesPitch'] as const) {
      let value = element[key];
      Object.defineProperty(element, key, {
        get: () => value,
        set: (next) => {
          order.push(key);
          value = next;
        },
      });
    }
    player.setRate(0.5);
    expect(element.preservesPitch).toBe(true);
    expect(element.playbackRate).toBe(0.5);
    expect(order).toEqual(['preservesPitch', 'playbackRate']);
  });

  it('follows a rate set by the native controls', () => {
    const { player, element } = setup();
    element.playbackRate = 2;
    element.fire('ratechange');
    expect(player.getSnapshot().rate).toBe(2);
  });

  it('stores the rate before an element is attached', () => {
    const player = createPlayer();
    player.setRate(0.6);
    expect(player.getSnapshot().rate).toBe(0.6);
  });

  it('stores a loop', () => {
    const { player } = setup();
    player.setLoop({ start: 2, end: 4, label: 'A' });
    expect(player.getSnapshot().loop).toEqual({ start: 2, end: 4, label: 'A' });
    player.setLoop(undefined);
    expect(player.getSnapshot().loop).toBeUndefined();
  });

  describe('loop', () => {
    const loop = { start: 2, end: 4, label: 'A' };

    function playing() {
      const s = setup();
      s.element.currentTime = 2.5;
      s.player.setLoop(loop);
      s.player.toggle();
      return s;
    }

    it('seeks to the start of a loop set while the playhead is outside it', () => {
      const { player, element } = setup();
      element.currentTime = 7;
      element.fire('timeupdate');
      player.setLoop(loop);
      expect(element.currentTime).toBe(2);
      expect(player.getSnapshot().time).toBe(2);
    });

    it('leaves the playhead alone when it is inside the loop', () => {
      const { player, element } = setup();
      element.currentTime = 3;
      element.fire('timeupdate');
      player.setLoop(loop);
      expect(element.currentTime).toBe(3);
    });

    it('wraps to the start on the frame that reaches the end', () => {
      const { player, element, frames } = playing();
      element.currentTime = 3.9;
      frames.run();
      expect(element.currentTime).toBe(3.9);
      element.currentTime = 3.995;
      frames.run();
      expect(element.currentTime).toBe(2);
      expect(player.getSnapshot()).toMatchObject({ time: 2, loop });
    });

    it('wraps on timeupdate too, as frames stop in a hidden tab', () => {
      const { element } = playing();
      element.currentTime = 4.2;
      element.fire('timeupdate');
      expect(element.currentTime).toBe(2);
    });

    it('does not wrap while a seek is under way', () => {
      const { element, frames } = playing();
      element.seeking = true;
      element.currentTime = 9;
      frames.run();
      expect(element.currentTime).toBe(9);
    });

    it('plays the loop again when the recording ends inside it', () => {
      const { player, element } = playing();
      element.currentTime = 4;
      element.paused = true;
      element.fire('ended');
      expect(element.currentTime).toBe(2);
      expect(element.paused).toBe(false);
      expect(player.getSnapshot().playing).toBe(true);
    });

    it('is kept by a seek inside it and cleared by one outside', () => {
      const { player } = playing();
      player.seek(3);
      expect(player.getSnapshot().loop).toEqual(loop);
      player.seek(8);
      expect(player.getSnapshot()).toMatchObject({ time: 8, loop: undefined });
    });

    it('is cleared by a seek outside it from the native controls', () => {
      const { player, element } = playing();
      element.seeking = true;
      element.currentTime = 0.5;
      element.fire('seeking');
      expect(player.getSnapshot()).toMatchObject({ time: 0.5, loop: undefined });
    });

    it('stops looping when cleared', () => {
      const { player, element } = playing();
      player.setLoop(undefined);
      element.currentTime = 4.5;
      element.fire('timeupdate');
      expect(element.currentTime).toBe(4.5);
    });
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

describe('speed', () => {
  it('writes a rate as a whole percentage', () => {
    expect(speedPercent(0.75)).toBe(75);
    expect(speedPercent(0.55)).toBe(55);
    expect(speedPercent(1)).toBe(100);
  });

  it('pins the slider inside 50–100', () => {
    expect(sliderSpeed(0.75)).toBe(75);
    expect(sliderSpeed(2)).toBe(100);
    expect(sliderSpeed(0.25)).toBe(50);
  });
});
