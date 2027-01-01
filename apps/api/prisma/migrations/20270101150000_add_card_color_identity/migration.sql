ALTER TABLE "cards"
ADD COLUMN "color_identity" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
ADD COLUMN "color_identity_known" BOOLEAN NOT NULL DEFAULT false;
