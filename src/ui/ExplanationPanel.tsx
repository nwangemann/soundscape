import { useEffect, useRef, useState } from 'react';
import { cardFor, exampleChords, type ExamplePart, type TeachingCard } from '@/core/cards.ts';
import type { Explanation, ExplanationSpan } from '@/core/explain.ts';
import { tonalityOf } from '@/core/harmony.ts';
import { chordName, usesFlats } from '@/core/spelling.ts';
import type { Player } from './player.ts';
import { playExample } from './practice/example.ts';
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
  /** The song's player: "Hear it" pauses it, "Hear it in the song" plays it. Never subscribed to. */
  readonly player: Player;
}

/** The chords of one part of a card's example, named in that part's key. */
function partChords(part: ExamplePart) {
  return exampleChords({ key: part.key, numerals: part.numerals, caption: '' }).map(
    ({ numeral, key, chord }) => ({
      numeral,
      name: chordName(chord, usesFlats({ tonic: key.tonic, tonality: tonalityOf(key.mode) })),
    }),
  );
}

interface CardProps {
  readonly card: TeachingCard;
  readonly playing: boolean;
  readonly onHear: () => void;
  /** Absent when the explanation has no place in the song. */
  readonly onHearInSong: (() => void) | undefined;
}

/** "Why this works": a teaching card behind an explanation, with its example to read and hear. */
function CardDisclosure({ card, playing, onHear, onHearInSong }: CardProps) {
  const parts = [card.example, ...(card.example.after ? [card.example.after] : [])];
  return (
    <details className="card" data-card={card.id}>
      <summary>Why this works</summary>
      <h4>{card.title}</h4>
      {card.paragraphs.map((paragraph) => (
        <p key={paragraph}>{paragraph}</p>
      ))}
      <div className="card-example" aria-label="Example">
        {parts.map((part) => (
          <div key={part.key + part.numerals} className="card-part">
            <p className="card-key">In {part.key}</p>
            <ol>
              {partChords(part).map(({ numeral, name }, index) => (
                <li key={`${index}-${numeral}`}>
                  <span className="card-chord">{name}</span>
                  <span className="card-numeral">{numeral}</span>
                </li>
              ))}
            </ol>
          </div>
        ))}
        <p className="card-caption">{card.example.caption}</p>
      </div>
      <p className="card-actions">
        <button type="button" aria-pressed={playing} onClick={onHear}>
          Hear it
        </button>
        {onHearInSong && (
          <button type="button" onClick={onHearInSong}>
            Hear it in the song
          </button>
        )}
      </p>
    </details>
  );
}

/**
 * The harmony in plain words, one explanation per finding: the key, borrowed chords, secondary
 * dominants, chromatic chords and cadences. Each title jumps to the first place it applies and
 * highlights the chords there; later places are listed as times. Tentative explanations (an
 * uncertain key or chord) are drawn faded and say so in their text. An explanation with a teaching
 * card has a "Why this works" disclosure: the card, its example to read and to hear on its own,
 * and the place in the song to hear it there.
 */
export function ExplanationPanel({ explanations, shown, onShow, player }: ExplanationPanelProps) {
  // One example plays at a time: the id of its explanation, and how to stop it.
  const [hearing, setHearing] = useState<string>();
  const stopExample = useRef<() => void>(undefined);
  useEffect(() => () => stopExample.current?.(), []);

  function stopHearing() {
    stopExample.current?.();
    stopExample.current = undefined;
    setHearing(undefined);
  }

  function hear(id: string, card: TeachingCard) {
    const again = hearing === id;
    stopHearing();
    if (again) return;
    if (player.getSnapshot().playing) player.toggle();
    stopExample.current = playExample(exampleChords(card.example), () => {
      stopExample.current = undefined;
      setHearing(undefined);
    });
    setHearing(id);
  }

  function hearInSong(id: string, span: ExplanationSpan) {
    stopHearing();
    onShow(id, span);
    if (!player.getSnapshot().playing) player.toggle();
  }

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
          const card = cardFor(explanation);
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
              {card && (
                <CardDisclosure
                  card={card}
                  playing={hearing === explanation.id}
                  onHear={() => hear(explanation.id, card)}
                  onHearInSong={first && (() => hearInSong(explanation.id, first))}
                />
              )}
            </li>
          );
        })}
      </ol>
    </section>
  );
}
