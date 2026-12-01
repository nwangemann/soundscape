import { useState, type Dispatch } from 'react';
import type { Analysis } from '@/core/analysis.ts';
import { suggestKey } from '@/core/correction.ts';
import { keyLabel } from '@/core/explain.ts';
import type { CorrectionAction } from './corrections.ts';
import { KeyEditor } from './KeyEditor.tsx';
import { formatDuration, formatTempo, keySuggestionText, summarizeKeys } from './summary.ts';

interface ResultsHeaderProps {
  /** The analysed file's name. */
  readonly fileName: string;
  /** The analysis as the listener corrected it. */
  readonly analysis: Analysis;
  /** Time the analysis took, in seconds. */
  readonly seconds: number;
  /** Records a key correction in the same undoable list as the chord corrections. */
  readonly onCorrect: Dispatch<CorrectionAction>;
}

/**
 * The top of the results: the file, its main key (with a note when it changes key, shaded by
 * confidence with a warning when it is uncertain), its tempo and how long the analysis took. A
 * status region, so screen readers announce it when it appears. Under it, "Change key" opens a
 * key editor, and a line offers a key when the listener's chord corrections fit another one better.
 */
export function ResultsHeader({ fileName, analysis, seconds, onCorrect }: ResultsHeaderProps) {
  const key = summarizeKeys(analysis.keys);
  const [editing, setEditing] = useState(false);
  const keys = analysis.keys ?? [];
  const suggestion = suggestKey(analysis);
  const current = suggestion && keys[suggestion.index];
  return (
    <>
      <section className="results-header" role="status" aria-label="Analysis results">
        <h2>{fileName}</h2>
        <dl>
          <div>
            <dt>Key</dt>
            <dd
              className="results-key"
              data-confidence={key.confidence}
              data-source={key.userSet ? 'user' : undefined}
            >
              <span className="results-key-name">{key.name}</span>
              {key.userSet && <span className="results-note"> set by you</span>}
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
      {keys.length > 0 && (
        <div className="key-actions">
          {suggestion && current && (
            <p className="key-suggestion">
              {keySuggestionText(
                keyLabel(suggestion.tonic, suggestion.mode),
                keyLabel(current.tonic, current.mode),
              )}{' '}
              <button
                type="button"
                onClick={() =>
                  onCorrect({
                    kind: 'setKey',
                    index: suggestion.index,
                    key: { tonic: suggestion.tonic, mode: suggestion.mode },
                  })
                }
              >
                Use {keyLabel(suggestion.tonic, suggestion.mode)}
              </button>
            </p>
          )}
          <button
            type="button"
            className="key-change"
            aria-expanded={editing}
            onClick={() => setEditing((open) => !open)}
          >
            Change key
          </button>
          {editing && (
            <KeyEditor
              // Start the fields again whenever the keys change from outside (undo, a suggestion).
              key={keys.map((k) => `${k.tonic}:${k.mode}`).join(' ')}
              keys={keys}
              onApply={(changes) => {
                for (const { index, key: choice } of changes)
                  onCorrect({ kind: 'setKey', index, key: choice });
                setEditing(false);
              }}
              onReset={() => {
                keys.forEach((k, index) => {
                  if (k.userSet) onCorrect({ kind: 'resetKey', index });
                });
              }}
              onClose={() => setEditing(false)}
            />
          )}
        </div>
      )}
    </>
  );
}
