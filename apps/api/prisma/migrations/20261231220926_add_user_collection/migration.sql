-- CreateEnum
CREATE TYPE "card_condition" AS ENUM ('NEAR_MINT', 'LIGHTLY_PLAYED', 'MODERATELY_PLAYED', 'HEAVILY_PLAYED', 'DAMAGED');

-- CreateEnum
CREATE TYPE "card_finish" AS ENUM ('NON_FOIL', 'FOIL', 'ETCHED');

-- CreateTable
CREATE TABLE "users" (
    "id" UUID NOT NULL,
    "email" VARCHAR(320) NOT NULL,
    "password_hash" TEXT NOT NULL,
    "display_name" VARCHAR(100) NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "users_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "collection_items" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "printing_id" UUID NOT NULL,
    "quantity" INTEGER NOT NULL DEFAULT 1,
    "condition" "card_condition" NOT NULL DEFAULT 'NEAR_MINT',
    "finish" "card_finish" NOT NULL DEFAULT 'NON_FOIL',
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "collection_items_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "users_email_key" ON "users"("email");

-- CreateIndex
CREATE INDEX "collection_items_user_id_idx" ON "collection_items"("user_id");

-- CreateIndex
CREATE INDEX "collection_items_printing_id_idx" ON "collection_items"("printing_id");

-- CreateIndex
CREATE UNIQUE INDEX "collection_items_user_id_printing_id_condition_finish_key" ON "collection_items"("user_id", "printing_id", "condition", "finish");

-- AddForeignKey
ALTER TABLE "collection_items" ADD CONSTRAINT "collection_items_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "collection_items" ADD CONSTRAINT "collection_items_printing_id_fkey" FOREIGN KEY ("printing_id") REFERENCES "card_printings"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
