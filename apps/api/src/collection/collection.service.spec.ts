import {
  BadRequestException,
  NotFoundException
} from "@nestjs/common";
import { CardCondition, CardFinish } from "@prisma/client";
import { PrismaService } from "../prisma/prisma.service";
import { AddCollectionItemDto } from "./dto/add-collection-item.dto";
import { ListCollectionQueryDto } from "./dto/list-collection-query.dto";
import { UpdateCollectionItemDto } from "./dto/update-collection-item.dto";
import { CollectionService } from "./collection.service";

describe("CollectionService", () => {
  const userId = "user-1";
  const itemId = "item-1";
  const printingId = "printing-1";

  const prismaMock = {
    $transaction: jest.fn(),
    collectionItem: {
      findMany: jest.fn(),
      count: jest.fn(),
      aggregate: jest.fn(),
      groupBy: jest.fn(),
      upsert: jest.fn(),
      updateMany: jest.fn(),
      findFirst: jest.fn(),
      deleteMany: jest.fn()
    },
    cardPrinting: {
      findUnique: jest.fn()
    }
  };

  let service: CollectionService;

  beforeEach(() => {
    jest.resetAllMocks();
    prismaMock.$transaction.mockImplementation((operations: unknown[]) =>
      Promise.all(operations)
    );
    service = new CollectionService(prismaMock as unknown as PrismaService);
  });

  describe("findAll", () => {
    it("applies ownership, search, filters and pagination", async () => {
      const items = [{ id: itemId }];
      prismaMock.collectionItem.findMany.mockResolvedValue(items);
      prismaMock.collectionItem.count.mockResolvedValue(7);

      const result = await service.findAll(userId, {
        search: "  sol ring  ",
        condition: CardCondition.NEAR_MINT,
        finish: CardFinish.FOIL,
        page: 2,
        limit: 3
      } as ListCollectionQueryDto);

      expect(result).toEqual({
        data: items,
        pagination: { page: 2, limit: 3, total: 7, totalPages: 3 }
      });
      expect(prismaMock.collectionItem.findMany).toHaveBeenCalledWith({
        where: {
          userId,
          condition: CardCondition.NEAR_MINT,
          finish: CardFinish.FOIL,
          printing: {
            card: { name: { contains: "sol ring", mode: "insensitive" } }
          }
        },
        orderBy: [{ updatedAt: "desc" }],
        skip: 3,
        take: 3,
        include: { printing: { include: { card: true } } }
      });
      expect(prismaMock.collectionItem.count).toHaveBeenCalledWith({
        where: expect.objectContaining({ userId })
      });
    });

    it("uses default pagination and ignores a blank search", async () => {
      prismaMock.collectionItem.findMany.mockResolvedValue([]);
      prismaMock.collectionItem.count.mockResolvedValue(0);

      await expect(
        service.findAll(userId, { search: "   " } as ListCollectionQueryDto)
      ).resolves.toEqual({
        data: [],
        pagination: { page: 1, limit: 20, total: 0, totalPages: 0 }
      });

      expect(prismaMock.collectionItem.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { userId },
          skip: 0,
          take: 20
        })
      );
    });
  });

  describe("getStats", () => {
    it("aggregates totals and groups quantities by condition and finish", async () => {
      prismaMock.collectionItem.aggregate.mockResolvedValue({
        _sum: { quantity: 8 },
        _count: { id: 3 }
      });
      prismaMock.collectionItem.groupBy
        .mockResolvedValueOnce([
          { condition: CardCondition.NEAR_MINT, _sum: { quantity: 5 } },
          { condition: CardCondition.DAMAGED, _sum: { quantity: 3 } }
        ])
        .mockResolvedValueOnce([
          { finish: CardFinish.NON_FOIL, _sum: { quantity: 6 } },
          { finish: CardFinish.FOIL, _sum: { quantity: 2 } }
        ]);

      await expect(service.getStats(userId)).resolves.toEqual({
        totalCards: 8,
        uniqueItems: 3,
        byCondition: [
          { condition: CardCondition.NEAR_MINT, quantity: 5 },
          { condition: CardCondition.DAMAGED, quantity: 3 }
        ],
        byFinish: [
          { finish: CardFinish.NON_FOIL, quantity: 6 },
          { finish: CardFinish.FOIL, quantity: 2 }
        ]
      });

      expect(prismaMock.collectionItem.aggregate).toHaveBeenCalledWith({
        where: { userId },
        _sum: { quantity: true },
        _count: { id: true }
      });
      expect(prismaMock.collectionItem.groupBy).toHaveBeenNthCalledWith(
        1,
        expect.objectContaining({ by: ["condition"], where: { userId } })
      );
      expect(prismaMock.collectionItem.groupBy).toHaveBeenNthCalledWith(
        2,
        expect.objectContaining({ by: ["finish"], where: { userId } })
      );
    });

    it("returns zero totals for an empty collection", async () => {
      prismaMock.collectionItem.aggregate.mockResolvedValue({
        _sum: { quantity: null },
        _count: { id: 0 }
      });
      prismaMock.collectionItem.groupBy
        .mockResolvedValueOnce([])
        .mockResolvedValueOnce([]);

      await expect(service.getStats(userId)).resolves.toEqual({
        totalCards: 0,
        uniqueItems: 0,
        byCondition: [],
        byFinish: []
      });
    });
  });

  describe("add", () => {
    const dto = {
      printingId,
      quantity: 2,
      condition: CardCondition.NEAR_MINT,
      finish: CardFinish.NON_FOIL
    } as AddCollectionItemDto;

    it("increments the matching collection entry through upsert", async () => {
      prismaMock.cardPrinting.findUnique.mockResolvedValue({ id: printingId });
      prismaMock.collectionItem.upsert.mockResolvedValue({
        id: itemId,
        quantity: 4
      });

      await expect(service.add(userId, dto)).resolves.toEqual({
        id: itemId,
        quantity: 4
      });

      expect(prismaMock.collectionItem.upsert).toHaveBeenCalledWith({
        where: {
          userId_printingId_condition_finish: {
            userId,
            printingId,
            condition: CardCondition.NEAR_MINT,
            finish: CardFinish.NON_FOIL
          }
        },
        create: {
          userId,
          printingId,
          quantity: 2,
          condition: CardCondition.NEAR_MINT,
          finish: CardFinish.NON_FOIL
        },
        update: { quantity: { increment: 2 } },
        include: { printing: { include: { card: true } } }
      });
    });

    it("returns not found when the printing does not exist", async () => {
      prismaMock.cardPrinting.findUnique.mockResolvedValue(null);

      await expect(service.add(userId, dto)).rejects.toBeInstanceOf(
        NotFoundException
      );
      expect(prismaMock.collectionItem.upsert).not.toHaveBeenCalled();
    });
  });

  describe("update", () => {
    it("rejects an empty update", async () => {
      await expect(
        service.update(userId, itemId, {} as UpdateCollectionItemDto)
      ).rejects.toBeInstanceOf(BadRequestException);
      expect(prismaMock.collectionItem.updateMany).not.toHaveBeenCalled();
    });

    it("updates only an item owned by the user and returns it with its printing", async () => {
      const updated = { id: itemId, quantity: 3 };
      prismaMock.collectionItem.updateMany.mockResolvedValue({ count: 1 });
      prismaMock.collectionItem.findFirst.mockResolvedValue(updated);

      await expect(
        service.update(userId, itemId, {
          quantity: 3,
          finish: CardFinish.FOIL
        } as UpdateCollectionItemDto)
      ).resolves.toEqual(updated);

      expect(prismaMock.collectionItem.updateMany).toHaveBeenCalledWith({
        where: { id: itemId, userId },
        data: { quantity: 3, finish: CardFinish.FOIL }
      });
      expect(prismaMock.collectionItem.findFirst).toHaveBeenCalledWith({
        where: { id: itemId, userId },
        include: { printing: { include: { card: true } } }
      });
    });

    it("returns not found when the item is not owned by the user", async () => {
      prismaMock.collectionItem.updateMany.mockResolvedValue({ count: 0 });

      await expect(
        service.update(userId, itemId, {
          quantity: 2
        } as UpdateCollectionItemDto)
      ).rejects.toBeInstanceOf(NotFoundException);
      expect(prismaMock.collectionItem.findFirst).not.toHaveBeenCalled();
    });
  });

  describe("remove", () => {
    it("deletes only an item owned by the user", async () => {
      prismaMock.collectionItem.deleteMany.mockResolvedValue({ count: 1 });

      await expect(service.remove(userId, itemId)).resolves.toEqual({
        deleted: true
      });
      expect(prismaMock.collectionItem.deleteMany).toHaveBeenCalledWith({
        where: { id: itemId, userId }
      });
    });

    it("returns not found when the item does not belong to the user", async () => {
      prismaMock.collectionItem.deleteMany.mockResolvedValue({ count: 0 });

      await expect(service.remove(userId, itemId)).rejects.toBeInstanceOf(
        NotFoundException
      );
    });
  });
});
