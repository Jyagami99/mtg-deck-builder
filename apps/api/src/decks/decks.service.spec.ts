import {
  BadRequestException,
  ConflictException,
  NotFoundException
} from "@nestjs/common";
import { DeckCardBoard } from "@prisma/client";
import { PrismaService } from "../prisma/prisma.service";
import { AddDeckCardDto } from "./dto/add-deck-card.dto";
import { CreateDeckDto } from "./dto/create-deck.dto";
import { UpdateDeckCardDto } from "./dto/update-deck-card.dto";
import { UpdateDeckDto } from "./dto/update-deck.dto";
import { DecksService } from "./decks.service";

describe("DecksService", () => {
  const userId = "user-1";
  const deckId = "deck-1";
  const cardId = "card-1";
  const printingId = "printing-1";
  const deckCardId = "deck-card-1";

  const prismaMock = {
    deck: {
      findMany: jest.fn(),
      create: jest.fn(),
      findFirst: jest.fn(),
      updateMany: jest.fn(),
      deleteMany: jest.fn()
    },
    card: {
      findUnique: jest.fn()
    },
    cardPrinting: {
      findFirst: jest.fn()
    },
    deckCard: {
      upsert: jest.fn(),
      findFirst: jest.fn(),
      update: jest.fn(),
      deleteMany: jest.fn()
    }
  };

  let service: DecksService;

  beforeEach(() => {
    jest.resetAllMocks();
    service = new DecksService(prismaMock as unknown as PrismaService);
  });

  describe("findAll", () => {
    it("lists only decks owned by the user", async () => {
      prismaMock.deck.findMany.mockResolvedValue([]);

      await expect(service.findAll(userId)).resolves.toEqual([]);

      expect(prismaMock.deck.findMany).toHaveBeenCalledWith({
        where: { userId },
        orderBy: { updatedAt: "desc" },
        include: { _count: { select: { cards: true } } }
      });
    });
  });

  describe("create", () => {
    it("trims text fields and normalizes the format", async () => {
      const dto = {
        name: "  My Commander  ",
        description: "  Test deck  ",
        format: "commander"
      } as CreateDeckDto;
      prismaMock.deck.create.mockResolvedValue({ id: deckId });

      await service.create(userId, dto);

      expect(prismaMock.deck.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: {
            userId,
            name: "My Commander",
            description: "Test deck",
            format: "COMMANDER"
          }
        })
      );
    });
  });

  describe("findOne", () => {
    it("throws when the deck does not belong to the user or does not exist", async () => {
      prismaMock.deck.findFirst.mockResolvedValue(null);

      await expect(service.findOne(userId, deckId)).rejects.toBeInstanceOf(
        NotFoundException
      );
      expect(prismaMock.deck.findFirst).toHaveBeenCalledWith(
        expect.objectContaining({ where: { id: deckId, userId } })
      );
    });
  });

  describe("update", () => {
    it("rejects an empty update", async () => {
      await expect(
        service.update(userId, deckId, {} as UpdateDeckDto)
      ).rejects.toBeInstanceOf(BadRequestException);
      expect(prismaMock.deck.updateMany).not.toHaveBeenCalled();
    });

    it("returns not found when the user does not own the deck", async () => {
      prismaMock.deck.updateMany.mockResolvedValue({ count: 0 });

      await expect(
        service.update(userId, deckId, { name: "Updated" } as UpdateDeckDto)
      ).rejects.toBeInstanceOf(NotFoundException);
    });
  });

  describe("remove", () => {
    it("deletes only a deck owned by the user", async () => {
      prismaMock.deck.deleteMany.mockResolvedValue({ count: 1 });

      await expect(service.remove(userId, deckId)).resolves.toEqual({
        deleted: true
      });
      expect(prismaMock.deck.deleteMany).toHaveBeenCalledWith({
        where: { id: deckId, userId }
      });
    });

    it("returns not found for a deck owned by another user", async () => {
      prismaMock.deck.deleteMany.mockResolvedValue({ count: 0 });

      await expect(service.remove(userId, deckId)).rejects.toBeInstanceOf(
        NotFoundException
      );
    });
  });

  describe("addCard", () => {
    const dto = {
      cardId,
      printingId,
      quantity: 1,
      board: DeckCardBoard.MAINBOARD
    } as AddDeckCardDto;

    it("increments an existing card in the same board", async () => {
      prismaMock.deck.findFirst.mockResolvedValue({ id: deckId });
      prismaMock.card.findUnique.mockResolvedValue({ id: cardId });
      prismaMock.cardPrinting.findFirst.mockResolvedValue({ id: printingId });
      prismaMock.deckCard.upsert.mockResolvedValue({ id: deckCardId, quantity: 2 });

      await expect(service.addCard(userId, deckId, dto)).resolves.toEqual({
        id: deckCardId,
        quantity: 2
      });

      expect(prismaMock.deckCard.upsert).toHaveBeenCalledWith(
        expect.objectContaining({
          where: {
            deckId_cardId_board: {
              deckId,
              cardId,
              board: DeckCardBoard.MAINBOARD
            }
          },
          update: {
            quantity: { increment: 1 },
            printingId
          }
        })
      );
    });

    it("does not add a card when the deck is not owned by the user", async () => {
      prismaMock.deck.findFirst.mockResolvedValue(null);

      await expect(service.addCard(userId, deckId, dto)).rejects.toBeInstanceOf(
        NotFoundException
      );
      expect(prismaMock.card.findUnique).not.toHaveBeenCalled();
      expect(prismaMock.deckCard.upsert).not.toHaveBeenCalled();
    });

    it("rejects a printing that belongs to another card", async () => {
      prismaMock.deck.findFirst.mockResolvedValue({ id: deckId });
      prismaMock.card.findUnique.mockResolvedValue({ id: cardId });
      prismaMock.cardPrinting.findFirst.mockResolvedValue(null);

      await expect(service.addCard(userId, deckId, dto)).rejects.toBeInstanceOf(
        BadRequestException
      );
      expect(prismaMock.deckCard.upsert).not.toHaveBeenCalled();
    });
  });

  describe("updateCard", () => {
    it("rejects an empty update", async () => {
      await expect(
        service.updateCard(userId, deckId, deckCardId, {} as UpdateDeckCardDto)
      ).rejects.toBeInstanceOf(BadRequestException);
    });

    it("rejects moving a card into a board where it already exists", async () => {
      prismaMock.deck.findFirst.mockResolvedValue({ id: deckId });
      prismaMock.deckCard.findFirst
        .mockResolvedValueOnce({
          id: deckCardId,
          cardId,
          board: DeckCardBoard.COMMANDER
        })
        .mockResolvedValueOnce({ id: "existing-deck-card" });

      await expect(
        service.updateCard(userId, deckId, deckCardId, {
          board: DeckCardBoard.MAINBOARD
        } as UpdateDeckCardDto)
      ).rejects.toBeInstanceOf(ConflictException);

      expect(prismaMock.deckCard.update).not.toHaveBeenCalled();
    });

    it("allows clearing the selected printing", async () => {
      const updatedDeckCard = {
        id: deckCardId,
        cardId,
        printingId: null,
        quantity: 1,
        board: DeckCardBoard.MAINBOARD
      };
      prismaMock.deck.findFirst.mockResolvedValue({ id: deckId });
      prismaMock.deckCard.findFirst
        .mockResolvedValueOnce({
          id: deckCardId,
          cardId,
          board: DeckCardBoard.MAINBOARD
        })
        .mockResolvedValueOnce(updatedDeckCard);
      prismaMock.deckCard.update.mockResolvedValue(updatedDeckCard);

      await expect(
        service.updateCard(userId, deckId, deckCardId, {
          printingId: null
        } as UpdateDeckCardDto)
      ).resolves.toEqual(updatedDeckCard);

      expect(prismaMock.deckCard.update).toHaveBeenCalledWith({
        where: { id: deckCardId },
        data: { printingId: null }
      });
    });

    it("rejects a printing that belongs to another card", async () => {
      prismaMock.deck.findFirst.mockResolvedValue({ id: deckId });
      prismaMock.deckCard.findFirst.mockResolvedValueOnce({
        id: deckCardId,
        cardId,
        board: DeckCardBoard.MAINBOARD
      });
      prismaMock.cardPrinting.findFirst.mockResolvedValue(null);

      await expect(
        service.updateCard(userId, deckId, deckCardId, {
          printingId: "other-printing"
        } as UpdateDeckCardDto)
      ).rejects.toBeInstanceOf(BadRequestException);

      expect(prismaMock.deckCard.update).not.toHaveBeenCalled();
    });
  });

  describe("getStats", () => {
    it("calculates board totals, color identity, type distribution and mana curve", async () => {
      prismaMock.deck.findFirst.mockResolvedValue({
        id: deckId,
        format: "COMMANDER",
        cards: [
          {
            quantity: 2,
            board: DeckCardBoard.MAINBOARD,
            card: {
              manaCost: "{2}{U}",
              typeLine: "Creature — Wizard",
              colorIdentity: ["U"],
              colorIdentityKnown: true
            }
          },
          {
            quantity: 1,
            board: DeckCardBoard.COMMANDER,
            card: {
              manaCost: "{2}{W}{U}",
              typeLine: "Legendary Creature — Human",
              colorIdentity: ["W", "U"],
              colorIdentityKnown: true
            }
          },
          {
            quantity: 3,
            board: DeckCardBoard.SIDEBOARD,
            card: {
              manaCost: "{R}",
              typeLine: "Instant",
              colorIdentity: ["R"],
              colorIdentityKnown: true
            }
          },
          {
            quantity: 5,
            board: DeckCardBoard.MAINBOARD,
            card: {
              manaCost: null,
              typeLine: "Basic Land — Island",
              colorIdentity: ["U"],
              colorIdentityKnown: true
            }
          }
        ]
      });

      await expect(service.getStats(userId, deckId)).resolves.toEqual({
        deckId,
        format: "COMMANDER",
        totalCards: 11,
        mainDeckCards: 8,
        uniqueCardEntries: 4,
        boardTotals: {
          MAINBOARD: 7,
          SIDEBOARD: 3,
          COMMANDER: 1
        },
        colorIdentity: ["W", "U"],
        colorIdentityComplete: true,
        typeDistribution: [
          { type: "creatures", count: 3 },
          { type: "lands", count: 5 },
          { type: "artifacts", count: 0 },
          { type: "enchantments", count: 0 },
          { type: "instants", count: 0 },
          { type: "sorceries", count: 0 },
          { type: "planeswalkers", count: 0 },
          { type: "battles", count: 0 }
        ],
        manaCurve: [
          { manaValue: 0, label: "0", count: 0 },
          { manaValue: 1, label: "1", count: 0 },
          { manaValue: 2, label: "2", count: 0 },
          { manaValue: 3, label: "3", count: 2 },
          { manaValue: 4, label: "4", count: 1 },
          { manaValue: 5, label: "5", count: 0 },
          { manaValue: 6, label: "6", count: 0 },
          { manaValue: 7, label: "7+", count: 0 }
        ]
      });
    });

    it("returns not found when the deck is not owned by the user", async () => {
      prismaMock.deck.findFirst.mockResolvedValue(null);

      await expect(service.getStats(userId, deckId)).rejects.toBeInstanceOf(
        NotFoundException
      );
    });
  });

  describe("removeCard", () => {
    it("deletes only the requested card entry in the user's deck", async () => {
      prismaMock.deckCard.deleteMany.mockResolvedValue({ count: 1 });

      await expect(
        service.removeCard(userId, deckId, deckCardId)
      ).resolves.toEqual({ deleted: true });

      expect(prismaMock.deckCard.deleteMany).toHaveBeenCalledWith({
        where: {
          id: deckCardId,
          deckId,
          deck: { userId }
        }
      });
    });

    it("returns not found when the card entry is not accessible to the user", async () => {
      prismaMock.deckCard.deleteMany.mockResolvedValue({ count: 0 });

      await expect(
        service.removeCard(userId, deckId, deckCardId)
      ).rejects.toBeInstanceOf(NotFoundException);
    });
  });
});
