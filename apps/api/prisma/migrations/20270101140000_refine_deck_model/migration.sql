-- Allow the same card to be represented in different deck boards.
-- Existing rows remain valid; the previous unique index guaranteed no duplicates
-- for a given deck/card pair before this migration.
DROP INDEX "deck_cards_deck_id_card_id_key";

CREATE UNIQUE INDEX "deck_cards_deck_id_card_id_board_key"
ON "deck_cards"("deck_id", "card_id", "board");
