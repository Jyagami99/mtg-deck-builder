-- CreateEnum
CREATE TYPE "deck_card_board" AS ENUM ('MAINBOARD', 'SIDEBOARD', 'COMMANDER');

-- AlterTable
ALTER TABLE "users" ADD COLUMN "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP;

-- AlterTable
ALTER TABLE "cards" ADD COLUMN "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP;

-- AlterTable
ALTER TABLE "card_printings" ADD COLUMN "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP;

-- CreateTable
CREATE TABLE "decks" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "name" VARCHAR(100) NOT NULL,
    "description" VARCHAR(1000),
    "format" VARCHAR(32) NOT NULL DEFAULT 'COMMANDER',
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "decks_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "deck_cards" (
    "id" UUID NOT NULL,
    "deck_id" UUID NOT NULL,
    "card_id" UUID NOT NULL,
    "printing_id" UUID,
    "quantity" INTEGER NOT NULL DEFAULT 1,
    "board" "deck_card_board" NOT NULL DEFAULT 'MAINBOARD',
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "deck_cards_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "decks_user_id_idx" ON "decks"("user_id");
CREATE INDEX "decks_user_id_updated_at_idx" ON "decks"("user_id", "updated_at");
CREATE UNIQUE INDEX "deck_cards_deck_id_card_id_key" ON "deck_cards"("deck_id", "card_id");
CREATE INDEX "deck_cards_deck_id_idx" ON "deck_cards"("deck_id");
CREATE INDEX "deck_cards_card_id_idx" ON "deck_cards"("card_id");
CREATE INDEX "deck_cards_printing_id_idx" ON "deck_cards"("printing_id");

-- AddForeignKey
ALTER TABLE "decks" ADD CONSTRAINT "decks_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "deck_cards" ADD CONSTRAINT "deck_cards_deck_id_fkey" FOREIGN KEY ("deck_id") REFERENCES "decks"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "deck_cards" ADD CONSTRAINT "deck_cards_card_id_fkey" FOREIGN KEY ("card_id") REFERENCES "cards"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "deck_cards" ADD CONSTRAINT "deck_cards_printing_id_fkey" FOREIGN KEY ("printing_id") REFERENCES "card_printings"("id") ON DELETE SET NULL ON UPDATE CASCADE;
