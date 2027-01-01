import { plainToInstance } from "class-transformer";
import { validate } from "class-validator";
import { ListCardsQueryDto } from "./list-cards-query.dto";
import { ImportCardDto } from "../../scryfall/dto/import-card.dto";

describe("Cards and Scryfall DTO validation", () => {
  it("accepts valid import names", async () => {
    const dto = plainToInstance(ImportCardDto, { name: "Sol Ring" });
    await expect(validate(dto)).resolves.toHaveLength(0);
  });

  it.each(["", "   "])("rejects empty import name %j", async name => {
    const dto = plainToInstance(ImportCardDto, { name });
    const errors = await validate(dto);
    expect(errors.some(error => error.property === "name")).toBe(true);
  });

  it("rejects import names longer than 100 characters", async () => {
    const dto = plainToInstance(ImportCardDto, { name: "x".repeat(101) });
    const errors = await validate(dto);
    expect(errors.some(error => error.property === "name")).toBe(true);
  });

  it("accepts valid search and transforms pagination", async () => {
    const dto = plainToInstance(ListCardsQueryDto, {
      search: "Artifact",
      page: "2",
      limit: "50"
    });

    await expect(validate(dto)).resolves.toHaveLength(0);
    expect(dto.page).toBe(2);
    expect(dto.limit).toBe(50);
  });

  it.each(["0", "-1", "1.5"])("rejects invalid page %s", async page => {
    const dto = plainToInstance(ListCardsQueryDto, { page });
    const errors = await validate(dto);
    expect(errors.some(error => error.property === "page")).toBe(true);
  });

  it.each(["0", "101", "1.5"])("rejects invalid limit %s", async limit => {
    const dto = plainToInstance(ListCardsQueryDto, { limit });
    const errors = await validate(dto);
    expect(errors.some(error => error.property === "limit")).toBe(true);
  });

  it("rejects search strings longer than 100 characters", async () => {
    const dto = plainToInstance(ListCardsQueryDto, {
      search: "x".repeat(101)
    });
    const errors = await validate(dto);
    expect(errors.some(error => error.property === "search")).toBe(true);
  });
});
