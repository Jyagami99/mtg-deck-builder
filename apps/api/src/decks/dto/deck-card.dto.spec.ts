import { plainToInstance } from "class-transformer";
import { validate } from "class-validator";
import { DeckCardBoard } from "@prisma/client";
import { AddDeckCardDto } from "./add-deck-card.dto";
import { UpdateDeckCardDto } from "./update-deck-card.dto";

describe("Deck card DTO validation", () => {
  it("accepts a valid add-card payload", async () => {
    const dto = plainToInstance(AddDeckCardDto, {
      cardId: "ba57a0ea-7932-4222-bd7e-faafd86178ad",
      quantity: 2,
      board: DeckCardBoard.MAINBOARD
    });

    await expect(validate(dto)).resolves.toHaveLength(0);
  });

  it.each([0, -1, 1.5])("rejects invalid quantity %s", async quantity => {
    const dto = plainToInstance(AddDeckCardDto, {
      cardId: "ba57a0ea-7932-4222-bd7e-faafd86178ad",
      quantity,
      board: DeckCardBoard.MAINBOARD
    });

    const errors = await validate(dto);
    expect(errors.some(error => error.property === "quantity")).toBe(true);
  });

  it("rejects an unsupported board", async () => {
    const dto = plainToInstance(AddDeckCardDto, {
      cardId: "ba57a0ea-7932-4222-bd7e-faafd86178ad",
      board: "EXILE"
    });

    const errors = await validate(dto);
    expect(errors.some(error => error.property === "board")).toBe(true);
  });

  it("rejects an invalid card UUID", async () => {
    const dto = plainToInstance(AddDeckCardDto, {
      cardId: "not-a-uuid"
    });

    const errors = await validate(dto);
    expect(errors.some(error => error.property === "cardId")).toBe(true);
  });

  it("accepts null to clear a printing", async () => {
    const dto = plainToInstance(UpdateDeckCardDto, {
      printingId: null
    });

    await expect(validate(dto)).resolves.toHaveLength(0);
  });

  it("rejects an invalid non-null printing UUID", async () => {
    const dto = plainToInstance(UpdateDeckCardDto, {
      printingId: "not-a-uuid"
    });

    const errors = await validate(dto);
    expect(errors.some(error => error.property === "printingId")).toBe(true);
  });
});
