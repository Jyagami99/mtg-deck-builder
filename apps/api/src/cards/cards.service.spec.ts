import { NotFoundException } from "@nestjs/common";
import { PrismaService } from "../prisma/prisma.service";
import { ListCardsQueryDto } from "./dto/list-cards-query.dto";
import { CardsService } from "./cards.service";

describe("CardsService", () => {
  const cardId = "card-1";
  const prismaMock = {
    $transaction: jest.fn(),
    card: {
      findMany: jest.fn(),
      count: jest.fn(),
      findUnique: jest.fn()
    }
  };

  let service: CardsService;

  beforeEach(() => {
    jest.resetAllMocks();
    prismaMock.$transaction.mockImplementation((operations: unknown[]) =>
      Promise.all(operations)
    );
    service = new CardsService(prismaMock as unknown as PrismaService);
  });

  describe("findAll", () => {
    it("searches by name or type line and applies pagination", async () => {
      const cards = [{ id: cardId, name: "Sol Ring" }];
      prismaMock.card.findMany.mockResolvedValue(cards);
      prismaMock.card.count.mockResolvedValue(5);

      await expect(
        service.findAll({
          search: "  sol ring ",
          page: 2,
          limit: 2
        } as ListCardsQueryDto)
      ).resolves.toEqual({
        data: cards,
        pagination: { page: 2, limit: 2, total: 5, totalPages: 3 }
      });

      expect(prismaMock.card.findMany).toHaveBeenCalledWith({
        where: {
          OR: [
            { name: { contains: "sol ring", mode: "insensitive" } },
            { typeLine: { contains: "sol ring", mode: "insensitive" } }
          ]
        },
        orderBy: { name: "asc" },
        skip: 2,
        take: 2,
        include: {
          printings: { orderBy: { releasedAt: "desc" }, take: 1 }
        }
      });
      expect(prismaMock.card.count).toHaveBeenCalledWith({
        where: expect.objectContaining({ OR: expect.any(Array) })
      });
    });

    it("uses default pagination and no filter for blank search", async () => {
      prismaMock.card.findMany.mockResolvedValue([]);
      prismaMock.card.count.mockResolvedValue(0);

      await expect(
        service.findAll({ search: "  " } as ListCardsQueryDto)
      ).resolves.toEqual({
        data: [],
        pagination: { page: 1, limit: 20, total: 0, totalPages: 0 }
      });

      expect(prismaMock.card.findMany).toHaveBeenCalledWith(
        expect.objectContaining({ where: {}, skip: 0, take: 20 })
      );
    });
  });

  describe("findOne", () => {
    it("returns the card with all printings", async () => {
      const card = { id: cardId, printings: [{ id: "printing-1" }] };
      prismaMock.card.findUnique.mockResolvedValue(card);

      await expect(service.findOne(cardId)).resolves.toEqual(card);
      expect(prismaMock.card.findUnique).toHaveBeenCalledWith({
        where: { id: cardId },
        include: { printings: { orderBy: { releasedAt: "desc" } } }
      });
    });

    it("throws when the card does not exist", async () => {
      prismaMock.card.findUnique.mockResolvedValue(null);

      await expect(service.findOne(cardId)).rejects.toBeInstanceOf(
        NotFoundException
      );
    });
  });
});
