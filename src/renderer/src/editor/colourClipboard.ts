import type { ColourSettings } from '../../../shared/colour';

// Copy colour and Paste colour (stop 3a): the settings copied last, for this window only. Undefined
// until something is copied; a copied clip with no colour settings pastes as "no colour changes".

type Held = ColourSettings | null | undefined;
let held: Held = undefined;
const listeners = new Set<() => void>();

export const colourClipboard = {
  get: (): Held => held,
  set(c: ColourSettings | undefined): void {
    held = c ? structuredClone(c) : null;
    for (const l of listeners) l();
  },
  subscribe(l: () => void): () => void {
    listeners.add(l);
    return () => listeners.delete(l);
  },
};
