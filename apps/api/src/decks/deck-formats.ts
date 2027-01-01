export const DECK_FORMATS = [
  "COMMANDER",
  "STANDARD",
  "PIONEER",
  "MODERN",
  "LEGACY",
  "VINTAGE",
  "PAUPER",
  "BRAWL",
  "OATHBREAKER",
  "HISTORIC",
  "EXPLORER",
  "TIMELESS",
  "CUSTOM"
] as const;

export type DeckFormat = (typeof DECK_FORMATS)[number];
