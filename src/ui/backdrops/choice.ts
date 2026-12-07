/**
 * The page backgrounds the listener cycles through with one button, in order. Waveform is the
 * default: a listener who never touches the button sees what the app always showed.
 */
export const BACKDROPS = [
  { id: 'waveform', label: 'Waveform' },
  { id: 'dots', label: 'Dots' },
  { id: 'spotlight', label: 'Spotlight' },
  { id: 'ring', label: 'Ring' },
  { id: 'ripple', label: 'Ripple' },
  { id: 'off', label: 'Off' },
] as const;

export type BackdropId = (typeof BACKDROPS)[number]['id'];

export const DEFAULT_BACKDROP: BackdropId = 'waveform';

/** The `localStorage` key the choice is kept under, on this device only. */
export const BACKDROP_STORAGE_KEY = 'soundscape.backdrop';

/** The background after `id` in the cycle, wrapping from the last to the first. */
export function nextBackdrop(id: BackdropId): BackdropId {
  const at = BACKDROPS.findIndex((b) => b.id === id);
  return BACKDROPS[(at + 1) % BACKDROPS.length]!.id;
}

/** The button's label for a background. */
export function backdropLabel(id: BackdropId): string {
  return BACKDROPS.find((b) => b.id === id)?.label ?? id;
}

/** A stored value as a background; anything unknown or missing reads as the default. */
export function parseStored(value: string | null | undefined): BackdropId {
  return BACKDROPS.find((b) => b.id === value)?.id ?? DEFAULT_BACKDROP;
}

/** The kept choice; storage that throws (private browsing, blocked) reads as the default. */
export function loadBackdrop(storage: Pick<Storage, 'getItem'> | undefined): BackdropId {
  try {
    return parseStored(storage?.getItem(BACKDROP_STORAGE_KEY));
  } catch {
    return DEFAULT_BACKDROP;
  }
}

/** Keep the choice; storage that throws is ignored, and the choice lasts for this visit only. */
export function saveBackdrop(storage: Pick<Storage, 'setItem'> | undefined, id: BackdropId) {
  try {
    storage?.setItem(BACKDROP_STORAGE_KEY, id);
  } catch {
    // Nothing to do: the page still shows the choice.
  }
}
