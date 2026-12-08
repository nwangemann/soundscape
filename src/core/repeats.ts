// Play order of a written score: repeat barlines, first and second endings, D.C., D.S., Fine
// and Coda turned into the list of written measures as a musician plays them. Pure, so the
// MusicXML reader can lay the music out in that order (ADR 0032).

/** The repeat and jump marks of one written measure. */
export interface MeasureMarks {
  /** A forward repeat barline at the start of the measure (`|:`). */
  readonly forward?: boolean;
  /**
   * A backward repeat barline at the end of the measure (`:|`): how many times the section is
   * played in all (MusicXML `times`, 2 when absent).
   */
  readonly backward?: number;
  /** The backward repeat is taken again after a D.C. or D.S. (MusicXML `after-jump="yes"`). */
  readonly afterJump?: boolean;
  /** The passes this measure is played on, when it sits under a first, second… ending. */
  readonly ending?: readonly number[];
  /** A segno at the start of the measure, by name (older files write "yes"). */
  readonly segno?: string;
  /** A coda sign at the start of the measure: where "To Coda" jumps, by name. */
  readonly coda?: string;
  /** D.C. at the end of the measure: back to the start. */
  readonly dacapo?: boolean;
  /** D.S. at the end of the measure: back to the segno of this name. */
  readonly dalsegno?: string;
  /** "To Coda" at the end of the measure, acted on only after a D.C. or D.S. */
  readonly tocoda?: string;
  /** Fine at the end of the measure: the music stops here after a D.C. or D.S. */
  readonly fine?: boolean;
}

/** Longest play order relative to the written measures, against files that loop. */
const MAX_PLAYS_PER_MEASURE = 20;
const MAX_PLAYED_MEASURES = 10_000;

/**
 * Ending numbers from a MusicXML `<ending number>`: a comma list ("1, 2") or a range ("1-3");
 * anything else that isn't a positive whole number is dropped.
 */
export function endingNumbers(text: string): number[] {
  const numbers = new Set<number>();
  for (const piece of text.split(',')) {
    const range = /^\s*(\d+)\s*-\s*(\d+)\s*$/.exec(piece);
    if (range) {
      const from = Number(range[1]);
      const to = Math.min(Number(range[2]), from + 100);
      for (let n = from; n <= to; n++) if (n > 0) numbers.add(n);
      continue;
    }
    const n = Number(piece.trim());
    if (piece.trim() !== '' && Number.isInteger(n) && n > 0) numbers.add(n);
  }
  return [...numbers].toSorted((a, b) => a - b);
}

/** The measure holding the named sign, or the only one holding such a sign when none matches. */
function findSign(
  marks: readonly (MeasureMarks | undefined)[],
  sign: 'segno' | 'coda',
  name: string,
): number | undefined {
  const holders = marks.flatMap((m, i) => (m?.[sign] === undefined ? [] : [i]));
  return (
    holders.find((i) => marks[i]?.[sign] === name) ??
    (holders.length === 1 ? holders[0] : undefined)
  );
}

/** For each measure under an ending, the highest ending number in its run of ending measures. */
function lastEndings(marks: readonly (MeasureMarks | undefined)[], count: number): number[] {
  const last: number[] = [];
  for (let i = 0; i < count;) {
    if (!marks[i]?.ending) {
      i++;
      continue;
    }
    let end = i;
    let highest = 0;
    while (end < count && marks[end]?.ending) {
      highest = Math.max(highest, ...(marks[end]?.ending ?? []));
      end++;
    }
    for (let j = i; j < end; j++) last[j] = highest;
    i = end;
  }
  return last;
}

/**
 * The written measures (0-based) in the order they are played. Conventions:
 * - A backward repeat with no forward one goes back to the start, or to just after the last
 *   finished repeat or ending.
 * - Under an ending, a measure is played only on the passes it lists.
 * - D.C. and D.S. are each taken once. After one, repeats are not taken again unless marked
 *   `afterJump`, the last ending of each set is played, and "To Coda" and Fine take effect.
 * - A D.S. or "To Coda" with no sign to go to is ignored; the music runs on.
 * - The order stops at 20 times the written measures or 10,000 measures, whichever is fewer.
 */
export function playOrder(
  marks: readonly (MeasureMarks | undefined)[],
  measureCount: number,
): number[] {
  const cap = Math.min(MAX_PLAYS_PER_MEASURE * measureCount, MAX_PLAYED_MEASURES);
  const last = lastEndings(marks, measureCount);
  // The backward repeat that closes each measure's section, if any: it says whether the section's
  // endings follow the passes again after a jump.
  const closing: (number | undefined)[] = [];
  for (let j = measureCount - 1; j >= 0; j--) {
    closing[j] =
      marks[j]?.backward !== undefined ? j : marks[j + 1]?.forward ? undefined : closing[j + 1];
  }
  const order: number[] = [];
  /** Times each backward repeat has sent the music back. */
  const repeated = new Map<number, number>();
  /** Measures whose D.C., D.S. or To Coda has been taken. */
  const taken = new Set<number>();
  let jumped = false;
  let sectionStart = 0;
  let pass = 1;
  let repeating = false;
  let i = 0;

  const jumpTo = (target: number) => {
    jumped = true;
    repeated.clear();
    sectionStart = target;
    pass = 1;
    i = target;
  };

  while (i < measureCount && order.length < cap) {
    const m = marks[i];
    if (m?.forward && !repeating) {
      sectionStart = i;
      pass = 1;
    }
    repeating = false;
    if (m?.ending) {
      const close = closing[i];
      const live = !jumped || (close !== undefined && marks[close]?.afterJump === true);
      const playedPass = live ? pass : (last[i] ?? pass);
      if (!m.ending.includes(playedPass)) {
        i++;
        continue;
      }
    }
    order.push(i);

    if (jumped && m?.fine) break;

    if (jumped && m?.tocoda !== undefined && !taken.has(i)) {
      const coda = findSign(marks, 'coda', m.tocoda);
      if (coda !== undefined) {
        taken.add(i);
        i = coda;
        continue;
      }
    }

    if (m?.backward !== undefined && (!jumped || m.afterJump === true)) {
      const times = repeated.get(i) ?? 0;
      if (times < m.backward - 1) {
        repeated.set(i, times + 1);
        pass++;
        repeating = true;
        i = sectionStart;
        continue;
      }
    }

    if (m?.dacapo && !taken.has(i)) {
      taken.add(i);
      jumpTo(0);
      continue;
    }
    if (m?.dalsegno !== undefined && !taken.has(i)) {
      const segno = findSign(marks, 'segno', m.dalsegno);
      if (segno !== undefined) {
        taken.add(i);
        jumpTo(segno);
        continue;
      }
    }

    // A finished repeat or the end of a set of endings starts the next section.
    if (m?.backward !== undefined || (m?.ending && !marks[i + 1]?.ending)) {
      sectionStart = i + 1;
      pass = 1;
    }
    i++;
  }
  return order;
}
