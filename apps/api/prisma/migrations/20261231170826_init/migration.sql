-- CreateTable
CREATE TABLE "cards" (
    "id" UUID NOT NULL,
    "oracle_id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "mana_cost" TEXT,
    "type_line" TEXT NOT NULL,
    "oracle_text" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "cards_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "card_printings" (
    "id" UUID NOT NULL,
    "scryfall_id" UUID NOT NULL,
    "card_id" UUID NOT NULL,
    "set_code" VARCHAR(16) NOT NULL,
    "collector_number" VARCHAR(32) NOT NULL,
    "language" VARCHAR(8) NOT NULL DEFAULT 'en',
    "image_uris" JSONB,
    "released_at" DATE,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "card_printings_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "cards_oracle_id_key" ON "cards"("oracle_id");

-- CreateIndex
CREATE UNIQUE INDEX "card_printings_scryfall_id_key" ON "card_printings"("scryfall_id");

-- CreateIndex
CREATE INDEX "card_printings_card_id_idx" ON "card_printings"("card_id");

-- CreateIndex
CREATE UNIQUE INDEX "card_printings_set_code_collector_number_language_key" ON "card_printings"("set_code", "collector_number", "language");

-- AddForeignKey
ALTER TABLE "card_printings" ADD CONSTRAINT "card_printings_card_id_fkey" FOREIGN KEY ("card_id") REFERENCES "cards"("id") ON DELETE CASCADE ON UPDATE CASCADE;
