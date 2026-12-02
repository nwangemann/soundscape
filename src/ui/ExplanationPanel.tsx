import { useEffect } from 'react';
import type { Explanation, ExplanationSpan } from '@/core/explain.ts';
import { formatClock } from './timeline.ts';

/** More places than this are summed up as "and N more", so a long loop stays readable. */
const MAX_PLACES = 8;

const KIND_LABELS: Readonly<Record<Explanation['kind'], string>> = {
  key: 'Key',
  modulation: 'Key change',
  mode: 'Mode',
  borrowed: 'Borrowed chord',
  secondary: 'Secondary dominant',
  chromatic: 'Chromatic chord',
  cadence: 'Cadence',
};

/** The element id of an explanation's item, so it can be scrolled into view. */
const explanationElementId = (id: string) => `explanation-${id.replace(/[^\w-]/g, '-')}`;

interface ExplanationPanelProps {
  readonly explanations: readonly Explanation[];
  /** The place last shown, so its explanation and time are marked. */
  readonly shown?: { readonly id: string; readonly span: ExplanationSpan } | undefined;
  readonly onShow: (id: string, span: ExplanationSpan) => void;
}

/**
 * The harmony in plain words, one explanation per finding: the key, borrowed chords, secondary
 * dominants, chromatic chords and cadences. Each title jumps to the first place it applies and
 * highlights the chords there; later places are listed as times. Tentative explanations (an
 * uncertain key or chord) are drawn faded and say so in their text.
 */
export function ExplanationPanel({ explanations, shown, onShow }: ExplanationPanelProps) {
  // Bring the shown explanation into view, for one shown from the timeline (a key band).
  const shownId = shown?.id;
  useEffect(() => {
    if (shownId === undefined) return;
    document.getElementById(explanationElementId(shownId))?.scrollIntoView({ block: 'nearest' });
  }, [shownId]);
  if (explanations.length === 0) return null;
  return (
    <section className="explanations" aria-labelledby="explanations-title">
      <h3 id="explanations-title">What the harmony is doing</h3>
      <ol>
        {explanations.map((explanation) => {
          const [first, ...rest] = explanation.at;
          const active = shown?.id === explanation.id;
          return (
            <li
              key={explanation.id}
              id={explanationElementId(explanation.id)}
              className="explanation"
              data-kind={explanation.kind}
              data-cadence={explanation.cadence}
              data-tentative={explanation.tentative}
            >
              <p className="explanation-kind">
                {KIND_LABELS[explanation.kind]}
                {explanation.tentative && ' · tentative'}
              </p>
              {first ? (
                <button
                  type="button"
                  className="explanation-title"
                  aria-pressed={active && shown?.span.start === first.start}
                  onClick={() => onShow(explanation.id, first)}
                >
                  {explanation.title}
                  <span className="explanation-time"> at {formatClock(first.start)}</span>
                </button>
              ) : (
                <p className="explanation-title">{explanation.title}</p>
              )}
              <p className="explanation-text">{explanation.text}</p>
              {rest.length > 0 && (
                <p className="explanation-places">
                  Also at{' '}
                  {rest.slice(0, MAX_PLACES).map((span) => (
                    <button
                      key={span.start}
                      type="button"
                      data-tentative={span.tentative}
                      aria-pressed={active && shown?.span.start === span.start}
                      aria-label={`${explanation.title} at ${formatClock(span.start)}`}
                      onClick={() => onShow(explanation.id, span)}
                    >
                      {formatClock(span.start)}
                    </button>
                  ))}
                  {rest.length > MAX_PLACES && ` and ${rest.length - MAX_PLACES} more`}
                </p>
              )}
            </li>
          );
        })}
      </ol>
    </section>
  );
}
