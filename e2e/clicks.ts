/**
 * A page script that records every oscillator start in `window.__starts` as
 * `[when, context.currentTime at the call, frequency, cancelled]`.
 *
 * The practice engine silences a queued sound by disconnecting its envelope (a gain node fed by
 * the oscillator) when it re-syncs to the media clock, then queues it again. A start whose
 * envelope is disconnected before its `when` never sounded: `cancelled` is then 1. Without this,
 * a re-sync (common just after Play when the machine is busy) records one heard click twice.
 *
 * A string, since the e2e specs compile without the DOM library.
 */
export const RECORD_STARTS = `
  window.__starts = [];
  const connect = OscillatorNode.prototype.connect;
  OscillatorNode.prototype.connect = function (node, ...rest) {
    if (node instanceof GainNode) node.__source = this;
    return connect.call(this, node, ...rest);
  };
  const disconnect = GainNode.prototype.disconnect;
  GainNode.prototype.disconnect = function (...args) {
    const record = this.__source && this.__source.__record;
    if (record && this.context.currentTime < record[0]) record[3] = 1;
    return disconnect.apply(this, args);
  };
  const start = OscillatorNode.prototype.start;
  OscillatorNode.prototype.start = function (when = 0) {
    const record = [when, this.context.currentTime, this.frequency.value, 0];
    this.__record = record;
    window.__starts.push(record);
    return start.call(this, when);
  };
`;

export type Start = [when: number, now: number, frequency: number, cancelled: 0 | 1];

/** The click starts that were heard: click frequencies only, cancelled ones left out. */
export function heardClicks(starts: readonly Start[]): Start[] {
  return starts.filter(([, , frequency, cancelled]) => {
    return (frequency === 1000 || frequency === 1500) && cancelled === 0;
  });
}
