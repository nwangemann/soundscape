import { useState, type Dispatch } from 'react';
import type { Analysis } from '@/core/analysis.ts';
import { isLowConfidence } from '@/core/confidence.ts';
import { suggestKey } from '@/core/correction.ts';
import { keyLabel } from '@/core/explain.ts';
import type { CorrectionAction } from './corrections.ts';
import { KeyEditor } from './KeyEditor.tsx';
import { MeterEditor } from './MeterEditor.tsx';
import {
  BARS_GUESS_NOTE,
  formatDuration,
  formatMeter,
  formatTempo,
  keySuggestionText,
  summarizeKeys,
} from './summary.ts';

interface ResultsHeaderProps {
  /** The analysed file's name. */
  readonly fileName: string;
  /** The analysis as the listener corrected it. */
  readonly analysis: Analysis;
  /** Time the analysis took, in seconds. */
  readonly seconds: number;
  /** Records a key or bar correction in the same undoable list as the chord corrections. */
  readonly onCorrect: Dispatch<CorrectionAction>;
  /** Media time now while the song plays, else undefined: for tap tempo. */
  readonly tapTime: () => number | undefined;
}

/**
 * The top of the results: the file, its main key (with a note when it changes key, shaded by
 * confidence with a warning when it is uncertain), its tempo and meter (with a note when the bars
 * are a guess) and how long the analysis took. A status region, so screen readers announce it
 * when it appears. Under it, "Change key" opens a key editor, the meter opens a meter editor, and
 * a line offers a key when the listener's chord corrections fit another one better.
 */
export function ResultsHeader({
  fileName,
  analysis,
  seconds,
  onCorrect,
  tapTime,
}: ResultsHeaderProps) {
  const key = summarizeKeys(analysis.keys);
  const [editing, setEditing] = useState(false);
  const [editingMeter, setEditingMeter] = useState(false);
  const meter = analysis.beatsPerBar;
  const barsGuessed = isLowConfidence(analysis.barConfidence) && !analysis.barsUserSet;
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
            <dd className="results-tempo">
              {formatTempo(analysis.tempo)}
              {meter !== undefined && (
                <>
                  {' · '}
                  <button
                    type="button"
                    className="results-meter"
                    aria-expanded={editingMeter}
                    onClick={() => setEditingMeter((open) => !open)}
                  >
                    {formatMeter(meter)}
                  </button>
                </>
              )}
              {analysis.barsUserSet && <span className="results-note"> bars set by you</span>}
              {barsGuessed && <span className="results-note"> {BARS_GUESS_NOTE}</span>}
            </dd>
          </div>
          <div>
            <dt>Analysis time</dt>
            <dd>{formatDuration(seconds)}</dd>
          </div>
        </dl>
      </section>
      {(keys.length > 0 || (editingMeter && meter !== undefined)) && (
        <div className="key-actions">
          {editingMeter && meter !== undefined && (
            <MeterEditor
              // Start the field again whenever the meter changes from outside (undo, reset).
              key={meter}
              beatsPerBar={meter}
              userSet={analysis.barsUserSet === true}
              onApply={(beatsPerBar) =>
                onCorrect({
                  kind: 'setBars',
                  beatsPerBar,
                  anchor: analysis.downbeats?.[0] ?? analysis.beats?.[0] ?? 0,
                })
              }
              onRescale={(scale) => onCorrect({ kind: 'rescaleBeats', scale })}
              tapTime={tapTime}
              onTaps={(taps) => onCorrect({ kind: 'retimeBeats', taps })}
              onReset={() => onCorrect({ kind: 'resetBars' })}
              onClose={() => setEditingMeter(false)}
            />
          )}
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
          {keys.length > 0 && (
            <button
              type="button"
              className="key-change"
              aria-expanded={editing}
              onClick={() => setEditing((open) => !open)}
            >
              Change key
            </button>
          )}
          {editing && keys.length > 0 && (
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
