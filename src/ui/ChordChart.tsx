import type { Analysis } from '@/core/analysis.ts';
import { cadenceTag, chordChart, isRepeat, type ChartCell } from './chart.ts';
import { formatTempo, summarizeKeys } from './summary.ts';

interface ChordChartProps {
  readonly fileName: string;
  /** The analysis as the listener corrected it. */
  readonly analysis: Analysis;
}

/**
 * The printable chord chart: the file, key and tempo, then one row per section with each chord's
 * name, numeral, beats and cadence; with bars, four bars to a line with "%" for a held bar. Hidden on screen; the print stylesheet shows it alone, so
 * "Print chord chart" (or the browser's Save as PDF) gives a one-page lead sheet of the harmony.
 */
export function ChordChart({ fileName, analysis }: ChordChartProps) {
  const rows = chordChart(analysis);
  const key = summarizeKeys(analysis.keys);
  const unsure = rows.some((row) => row.cells.some((c) => c.unsure));
  const corrected = rows.some((row) => row.cells.some((c) => c.userSet));
  return (
    <section className="chord-chart" aria-label="Chord chart">
      <header>
        <h2>{fileName}</h2>
        <p>
          {key.name}
          {key.note && ` (${key.note})`} · {formatTempo(analysis.tempo)}
        </p>
      </header>
      {rows.map((row, r) => (
        <div className="chart-row" key={r}>
          {row.label && <h3>{row.label}</h3>}
          {row.bars ? (
            <ol className="chart-bars">
              {row.bars.map((bar) => (
                <li key={bar.number} className="chart-bar" data-bar={bar.number}>
                  {bar.cells.map((cell, c) =>
                    isRepeat(cell) ? (
                      <span key={c} className="chart-repeat" title="Same chord as the bar before">
                        %
                      </span>
                    ) : (
                      <ChartChord key={cell.start} cell={cell} beats={false} />
                    ),
                  )}
                </li>
              ))}
            </ol>
          ) : (
            <ol>
              {row.cells.map((cell) => (
                <li
                  key={cell.start}
                  data-unsure={cell.unsure || undefined}
                  data-source={cell.userSet ? 'user' : undefined}
                >
                  <ChartChord cell={cell} beats />
                </li>
              ))}
            </ol>
          )}
        </div>
      ))}
      <p className="chart-legend">
        {rows.some((row) => row.bars?.some((bar) => bar.cells.some(isRepeat))) &&
          '% same chord as the bar before. '}
        {unsure && '? uncertain chord. '}
        {corrected && '* set by you. '}
        Chords detected by soundscape on this device; check them by ear.
      </p>
    </section>
  );
}

/** A chord's name with its marks, numeral, optional beat count and cadence. */
function ChartChord({ cell, beats }: { readonly cell: ChartCell; readonly beats: boolean }) {
  return (
    <span className="chart-cell" data-unsure={cell.unsure || undefined}>
      <span className="chart-chord">
        {cell.name}
        {cell.unsure && '?'}
        {cell.userSet && '*'}
      </span>
      {cell.numeral && <span className="chart-numeral">{cell.numeral}</span>}
      {beats && cell.beats !== undefined && (
        <span className="chart-beats">
          {cell.beats} {cell.beats === 1 ? 'beat' : 'beats'}
        </span>
      )}
      {cell.cadence && <span className="chart-cadence">{cadenceTag(cell.cadence)}</span>}
    </span>
  );
}
