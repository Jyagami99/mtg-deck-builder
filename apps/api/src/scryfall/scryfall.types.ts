export interface ScryfallCard {
  id: string;
  oracle_id?: string;
  name: string;
  mana_cost?: string;
  cmc?: number;
  color_identity?: string[];
  type_line: string;
  oracle_text?: string;
  set: string;
  collector_number: string;
  lang: string;
  released_at?: string;
  image_uris?: Record<string, string>;
}

export interface ScryfallSearchResponse {
  data: ScryfallCard[];
  has_more: boolean;
  next_page?: string;
  total_cards?: number;
}

export interface ScryfallError {
  object?: string;
  code?: string;
  details?: string;
  status?: number;
}
