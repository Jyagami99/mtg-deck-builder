import {
  BadGatewayException,
  ConflictException,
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

  const configMock = { get: jest.fn() };
  const prismaMock = {
    card: { upsert: jest.fn(), findUnique: jest.fn() },
    cardPrinting: { upsert: jest.fn() }
  };
  const queueMock = { add: jest.fn(), getJob: jest.fn() };
  const redisMock = {
    eval: jest.fn().mockResolvedValue(0),
    quit: jest.fn().mockResolvedValue("OK")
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
    queueMock.add.mockResolvedValue({});
    redisMock.eval.mockResolvedValue(0);
    service = new ScryfallService(
      configMock as unknown as ConfigService,
      prismaMock as unknown as PrismaService,
      queueMock as never,
      redisMock as never
    );
    fetchSpy = jest.spyOn(global, "fetch");
  });

  afterEach(() => fetchSpy.mockRestore());

  it("persists the canonical card and primary printing, then enqueues sync", async () => {
    const savedCard = { id: "card-db-id", name: "Sol Ring" };
    const savedPrinting = { id: "printing-db-id", cardId: savedCard.id };
    fetchSpy.mockResolvedValueOnce(mockResponse(200, card));
    prismaMock.card.upsert.mockResolvedValue(savedCard);
    prismaMock.cardPrinting.upsert.mockResolvedValue(savedPrinting);

    await expect(service.importCardByName("  Sol Ring  ")).resolves.toEqual({
      card: savedCard,
      printing: savedPrinting
    });

    expect(fetchSpy).toHaveBeenCalledTimes(1);
    expect(prismaMock.cardPrinting.upsert).toHaveBeenCalledTimes(1);
    expect(queueMock.add).toHaveBeenCalledWith(
      "sync-printings",
      { cardId: savedCard.id, oracleId: card.oracle_id },
      { jobId: "scryfall-printings-oracle-uuid" }
    );
  });

  describe("retryPrintingsSync", () => {
    const cardId = "card-db-id";
    const jobId = "scryfall-printings-oracle-uuid";

    beforeEach(() => {
      prismaMock.card.findUnique.mockResolvedValue({ oracleId: "oracle-uuid" });
    });

    it("retries the retained failed job without creating a new job", async () => {
      const job = {
        getState: jest.fn().mockResolvedValue("failed"),
        log: jest.fn().mockResolvedValue(1),
        retry: jest.fn().mockResolvedValue(undefined)
      };
      queueMock.getJob.mockResolvedValue(job);

      await expect(
        service.retryPrintingsSync(cardId, "user-db-id")
      ).resolves.toEqual({
        jobId,
        status: "retry_requested"
      });

      expect(prismaMock.card.findUnique).toHaveBeenCalledWith({
        where: { id: cardId },
        select: { oracleId: true }
      });
      expect(queueMock.getJob).toHaveBeenCalledWith(jobId);
      expect(job.log).toHaveBeenCalledWith(
        "Manual retry requested by authenticated user user-db-id."
      );
      expect(job.retry).toHaveBeenCalledWith("failed", {
        resetAttemptsMade: true
      });
      expect(queueMock.add).not.toHaveBeenCalled();
    });

    it("throws when the card does not exist", async () => {
      prismaMock.card.findUnique.mockResolvedValue(null);

      await expect(
        service.retryPrintingsSync(cardId, "user-db-id")
      ).rejects.toThrow(NotFoundException);
      expect(queueMock.getJob).not.toHaveBeenCalled();
    });

    it("throws when no retained job exists", async () => {
      queueMock.getJob.mockResolvedValue(undefined);

      await expect(
        service.retryPrintingsSync(cardId, "user-db-id")
      ).rejects.toThrow(NotFoundException);
    });

    it("rejects retry when the job is not failed", async () => {
      const job = {
        getState: jest.fn().mockResolvedValue("active"),
        log: jest.fn().mockResolvedValue(1),
        retry: jest.fn()
      };
      queueMock.getJob.mockResolvedValue(job);

      await expect(
        service.retryPrintingsSync(cardId, "user-db-id")
      ).rejects.toThrow(ConflictException);
      expect(job.retry).not.toHaveBeenCalled();
    });

    it("returns a conflict if another request changes the job state during retry", async () => {
      const job = {
        getState: jest.fn()
          .mockResolvedValueOnce("failed")
          .mockResolvedValueOnce("waiting"),
        log: jest.fn().mockResolvedValue(1),
        retry: jest.fn().mockRejectedValue(new Error("job is not failed"))
      };
      queueMock.getJob.mockResolvedValue(job);

      await expect(
        service.retryPrintingsSync(cardId, "user-db-id")
      ).rejects.toThrow(ConflictException);
    });

    it("propagates retry errors while the job remains failed", async () => {
      const retryError = new Error("Redis unavailable");
      const job = {
        getState: jest.fn().mockResolvedValue("failed"),
        log: jest.fn().mockResolvedValue(1),
        retry: jest.fn().mockRejectedValue(retryError)
      };
      queueMock.getJob.mockResolvedValue(job);

      await expect(service.retryPrintingsSync(cardId, "user-db-id")).rejects.toBe(retryError);
    });
  });

  it("fetches every printing page and upserts all unique printings", async () => {
    const secondPrinting = {
      ...card,
      id: "second-printing-uuid",
      set: "mrd",
      collector_number: "232"
    };
    fetchSpy
      .mockResolvedValueOnce(
        mockResponse(200, {
          data: [card, secondPrinting],
          has_more: true,
          next_page: "https://api.scryfall.com/cards/search?page=2"
        })
      )
      .mockResolvedValueOnce(
        mockResponse(200, { data: [card], has_more: false })
      );
    prismaMock.cardPrinting.upsert.mockResolvedValue({ id: "printing-db-id" });

    await service.syncPrintings("card-db-id", "oracle-uuid");

    expect(fetchSpy).toHaveBeenCalledTimes(2);
    expect(prismaMock.cardPrinting.upsert).toHaveBeenCalledTimes(3);
    expect(fetchSpy).toHaveBeenLastCalledWith(
      "https://api.scryfall.com/cards/search?page=2",
      expect.objectContaining({ headers: expect.any(Object) })
    );
  });

  it("rejects an untrusted Scryfall next page URL", async () => {
    fetchSpy.mockResolvedValueOnce(
      mockResponse(200, {
        data: [card],
        has_more: true,
        next_page: "https://example.com/steal"
      })
    );

    await expect(
      service.syncPrintings("card-db-id", "oracle-uuid")
    ).rejects.toThrow(BadGatewayException);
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
});
