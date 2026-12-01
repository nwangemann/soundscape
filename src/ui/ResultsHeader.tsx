import type { Analysis } from '@/core/analysis.ts';
import { formatDuration, formatTempo, summarizeKeys } from './summary.ts';

interface ResultsHeaderProps {
  /** The analysed file's name. */
  readonly fileName: string;
  readonly analysis: Analysis;
  /** Time the analysis took, in seconds. */
  readonly seconds: number;
}

/**
 * The top of the results: the file, its main key (with a note when it changes key, shaded by
 * confidence with a warning when it is uncertain), its tempo and how long the analysis took. A status region, so screen readers announce it when it appears.
 */
export function ResultsHeader({ fileName, analysis, seconds }: ResultsHeaderProps) {
  const key = summarizeKeys(analysis.keys);
  return (
    <section className="results-header" role="status" aria-label="Analysis results">
      <h2>{fileName}</h2>
      <dl>
        <div>
          <dt>Key</dt>
          <dd className="results-key" data-confidence={key.confidence}>
            <span className="results-key-name">{key.name}</span>
            {key.note && <span className="results-note"> {key.note}</span>}
            {key.hint && <span className="results-note results-hint"> {key.hint}</span>}
          </dd>
        </div>
        <div>
          <dt>Tempo</dt>
          <dd>{formatTempo(analysis.tempo)}</dd>
        </div>
        <div>
          <dt>Analysis time</dt>
          <dd>{formatDuration(seconds)}</dd>
        </div>
      </dl>
    </section>
  );
}
