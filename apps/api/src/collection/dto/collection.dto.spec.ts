import { plainToInstance } from "class-transformer";
import { validate } from "class-validator";
import { CardCondition, CardFinish } from "@prisma/client";
import { AddCollectionItemDto } from "./add-collection-item.dto";
import { UpdateCollectionItemDto } from "./update-collection-item.dto";
import { ListCollectionQueryDto } from "./list-collection-query.dto";

describe("Collection DTO validation", () => {
  const printingId = "ba57a0ea-7932-4222-bd7e-faafd86178ad";

  it("accepts a valid add-item payload and applies defaults", async () => {
    const dto = plainToInstance(AddCollectionItemDto, { printingId });

    await expect(validate(dto)).resolves.toHaveLength(0);
    expect(dto.quantity).toBe(1);
    expect(dto.condition).toBe(CardCondition.NEAR_MINT);
    expect(dto.finish).toBe(CardFinish.NON_FOIL);
  });

  it.each([0, -1, 1.5])("rejects invalid add quantity %s", async quantity => {
    const dto = plainToInstance(AddCollectionItemDto, {
      printingId,
      quantity
    });

    const errors = await validate(dto);
    expect(errors.some(error => error.property === "quantity")).toBe(true);
  });

  it("rejects an invalid printing UUID", async () => {
    const dto = plainToInstance(AddCollectionItemDto, {
      printingId: "invalid"
    });

    const errors = await validate(dto);
    expect(errors.some(error => error.property === "printingId")).toBe(true);
  });

  it("rejects unsupported condition and finish values", async () => {
    const dto = plainToInstance(AddCollectionItemDto, {
      printingId,
      condition: "MINT",
      finish: "GLOSSY"
    });

    const errors = await validate(dto);
    expect(errors.some(error => error.property === "condition")).toBe(true);
    expect(errors.some(error => error.property === "finish")).toBe(true);
  });

  it("accepts valid update fields", async () => {
    const dto = plainToInstance(UpdateCollectionItemDto, {
      quantity: "4",
      condition: CardCondition.LIGHTLY_PLAYED,
      finish: CardFinish.ETCHED
    });

    await expect(validate(dto)).resolves.toHaveLength(0);
    expect(dto.quantity).toBe(4);
  });

  it("rejects an empty update at the service layer, not DTO validation", async () => {
    const dto = plainToInstance(UpdateCollectionItemDto, {});
    await expect(validate(dto)).resolves.toHaveLength(0);
  });

  it("accepts valid list filters and transforms pagination values", async () => {
    const dto = plainToInstance(ListCollectionQueryDto, {
      search: "Sol Ring",
      condition: CardCondition.NEAR_MINT,
      finish: CardFinish.FOIL,
      page: "2",
      limit: "50"
    });

    await expect(validate(dto)).resolves.toHaveLength(0);
    expect(dto.page).toBe(2);
    expect(dto.limit).toBe(50);
  });

  it.each(["0", "-1", "1.5"])("rejects invalid page %s", async page => {
    const dto = plainToInstance(ListCollectionQueryDto, { page });
    const errors = await validate(dto);
    expect(errors.some(error => error.property === "page")).toBe(true);
  });

  it.each(["0", "101", "1.5"])("rejects invalid limit %s", async limit => {
    const dto = plainToInstance(ListCollectionQueryDto, { limit });
    const errors = await validate(dto);
    expect(errors.some(error => error.property === "limit")).toBe(true);
  });

  it("rejects search strings longer than 100 characters", async () => {
    const dto = plainToInstance(ListCollectionQueryDto, {
      search: "x".repeat(101)
    });

    const errors = await validate(dto);
    expect(errors.some(error => error.property === "search")).toBe(true);
  });
});
