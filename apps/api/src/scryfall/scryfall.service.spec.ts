import {
  BadGatewayException,
  NotFoundException,
  ServiceUnavailableException
} from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { PrismaService } from "../prisma/prisma.service";
import { ScryfallCard } from "./scryfall.types";
import { ScryfallService } from "./scryfall.service";

describe("ScryfallService", () => {
  const card = {
    id: "printing-uuid",
    oracle_id: "oracle-uuid",
    name: "Sol Ring",
    mana_cost: "{1}",
    cmc: 1,
    color_identity: ["U"],
    type_line: "Artifact",
    oracle_text: "{T}: Add {C}{C}.",
    set: "cmm",
    collector_number: "396",
    lang: "en",
    released_at: "2023-08-04",
    image_uris: { normal: "https://example.com/sol-ring.jpg" }
  } satisfies ScryfallCard;

  const configMock = {
    get: jest.fn()
  };
  const prismaMock = {
    card: { upsert: jest.fn() },
    cardPrinting: { upsert: jest.fn() }
  };

  let service: ScryfallService;
  let fetchSpy: jest.SpyInstance;

  const mockResponse = (status: number, payload: unknown) =>
    ({
      ok: status >= 200 && status < 300,
      status,
      json: jest.fn().mockResolvedValue(payload)
    }) as unknown as Response;

  beforeEach(() => {
    jest.resetAllMocks();
    configMock.get.mockReturnValue("TestAgent/1.0");
    service = new ScryfallService(
      configMock as unknown as ConfigService,
      prismaMock as unknown as PrismaService
    );
    fetchSpy = jest.spyOn(global, "fetch");
  });

  afterEach(() => {
    fetchSpy.mockRestore();
  });

  it("fetches a named card and upserts its oracle card and printing", async () => {
    const savedCard = { id: "card-db-id", name: "Sol Ring" };
    const savedPrinting = { id: "printing-db-id", cardId: savedCard.id };
    fetchSpy.mockResolvedValue(mockResponse(200, card));
    prismaMock.card.upsert.mockResolvedValue(savedCard);
    prismaMock.cardPrinting.upsert.mockResolvedValue(savedPrinting);

    await expect(service.importCardByName("  Sol Ring  ")).resolves.toEqual({
      card: savedCard,
      printing: savedPrinting
    });

    expect(fetchSpy).toHaveBeenCalledWith(
      expect.objectContaining({
        href: "https://api.scryfall.com/cards/named?exact=Sol+Ring"
      }),
      expect.objectContaining({
        headers: {
          "User-Agent": "TestAgent/1.0",
          Accept: "application/json"
        },
        signal: expect.any(AbortSignal)
      })
    );
    expect(prismaMock.card.upsert).toHaveBeenCalledWith({
      where: { oracleId: card.oracle_id },
      create: {
        oracleId: card.oracle_id,
        name: card.name,
        manaCost: card.mana_cost,
        manaValue: card.cmc,
        colorIdentity: card.color_identity,
        colorIdentityKnown: true,
        typeLine: card.type_line,
        oracleText: card.oracle_text
      },
      update: {
        name: card.name,
        manaCost: card.mana_cost,
        manaValue: card.cmc,
        colorIdentity: card.color_identity,
        colorIdentityKnown: true,
        typeLine: card.type_line,
        oracleText: card.oracle_text
      }
    });
    expect(prismaMock.cardPrinting.upsert).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { scryfallId: card.id },
        create: expect.objectContaining({
          cardId: savedCard.id,
          setCode: card.set,
          collectorNumber: card.collector_number,
          language: card.lang,
          releasedAt: new Date(card.released_at)
        }),
        update: expect.objectContaining({ cardId: savedCard.id })
      })
    );
  });

  it("maps Scryfall 404 to NotFoundException", async () => {
    fetchSpy.mockResolvedValue(
      mockResponse(404, { details: "Card not found." })
    );

    await expect(service.importCardByName("Unknown Card")).rejects.toThrow(
      NotFoundException
    );
    expect(prismaMock.card.upsert).not.toHaveBeenCalled();
  });

  it("maps Scryfall 429 to ServiceUnavailableException", async () => {
    fetchSpy.mockResolvedValue(mockResponse(429, { details: "Slow down." }));

    await expect(service.importCardByName("Sol Ring")).rejects.toThrow(
      ServiceUnavailableException
    );
  });

  it("maps other Scryfall HTTP errors to BadGatewayException", async () => {
    fetchSpy.mockResolvedValue(
      mockResponse(500, { details: "Internal error." })
    );

    await expect(service.importCardByName("Sol Ring")).rejects.toThrow(
      BadGatewayException
    );
  });

  it("maps network failures to ServiceUnavailableException", async () => {
    fetchSpy.mockRejectedValue(new Error("network down"));

    await expect(service.importCardByName("Sol Ring")).rejects.toThrow(
      ServiceUnavailableException
    );
  });

  it("rejects successful responses missing required card fields", async () => {
    fetchSpy.mockResolvedValue(
      mockResponse(200, { ...card, oracle_id: undefined })
    );

    await expect(service.importCardByName("Sol Ring")).rejects.toThrow(
      BadGatewayException
    );
    expect(prismaMock.card.upsert).not.toHaveBeenCalled();
  });

  it("stores nullable optional card fields as null", async () => {
    const cardWithoutOptionals = {
      ...card,
      mana_cost: undefined,
      oracle_text: undefined,
      released_at: undefined,
      image_uris: undefined
    };
    fetchSpy.mockResolvedValue(mockResponse(200, cardWithoutOptionals));
    prismaMock.card.upsert.mockResolvedValue({ id: "card-db-id" });
    prismaMock.cardPrinting.upsert.mockResolvedValue({ id: "printing-db-id" });

    await service.importCardByName("Sol Ring");

    expect(prismaMock.card.upsert).toHaveBeenCalledWith(
      expect.objectContaining({
        create: expect.objectContaining({ manaCost: null, oracleText: null })
      })
    );
    expect(prismaMock.cardPrinting.upsert).toHaveBeenCalledWith(
      expect.objectContaining({
        create: expect.objectContaining({ releasedAt: null })
      })
    );
  });
});
