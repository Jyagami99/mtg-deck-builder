import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException
} from "@nestjs/common";
import { Prisma } from "@prisma/client";
import { PrismaService } from "../prisma/prisma.service";
import { AddDeckCardDto } from "./dto/add-deck-card.dto";
import { CreateDeckDto } from "./dto/create-deck.dto";
import { UpdateDeckCardDto } from "./dto/update-deck-card.dto";
import { UpdateDeckDto } from "./dto/update-deck.dto";

const deckInclude = {
  cards: {
    orderBy: [{ board: "asc" as const }, { card: { name: "asc" as const } }],
    include: {
      card: true,
      printing: true
    }
  },
  _count: {
    select: { cards: true }
  }
} satisfies Prisma.DeckInclude;

@Injectable()
export class DecksService {
  constructor(private readonly prisma: PrismaService) {}

  async findAll(userId: string) {
    return this.prisma.deck.findMany({
      where: { userId },
      orderBy: { updatedAt: "desc" },
      include: {
        _count: { select: { cards: true } }
      }
    });
  }

  async create(userId: string, dto: CreateDeckDto) {
    return this.prisma.deck.create({
      data: {
        userId,
        name: dto.name.trim(),
        description: dto.description?.trim(),
        format: dto.format.trim().toUpperCase()
      },
      include: deckInclude
    });
  }

  async findOne(userId: string, deckId: string) {
    const deck = await this.prisma.deck.findFirst({
      where: { id: deckId, userId },
      include: deckInclude
    });

    if (!deck) {
      throw new NotFoundException("Deck was not found.");
    }

    return deck;
  }

  async update(userId: string, deckId: string, dto: UpdateDeckDto) {
    if (
      dto.name === undefined &&
      dto.description === undefined &&
      dto.format === undefined
    ) {
      throw new BadRequestException("At least one field must be provided.");
    }

    const result = await this.prisma.deck.updateMany({
      where: { id: deckId, userId },
      data: {
        ...(dto.name !== undefined && { name: dto.name.trim() }),
        ...(dto.description !== undefined && {
          description: dto.description.trim()
        }),
        ...(dto.format !== undefined && {
          format: dto.format.trim().toUpperCase()
        })
      }
    });

    if (result.count === 0) {
      throw new NotFoundException("Deck was not found.");
    }

    return this.findOne(userId, deckId);
  }

  async remove(userId: string, deckId: string) {
    const result = await this.prisma.deck.deleteMany({
      where: { id: deckId, userId }
    });

    if (result.count === 0) {
      throw new NotFoundException("Deck was not found.");
    }

    return { deleted: true };
  }

  async addCard(userId: string, deckId: string, dto: AddDeckCardDto) {
    await this.ensureDeckExists(userId, deckId);

    const card = await this.prisma.card.findUnique({
      where: { id: dto.cardId },
      select: { id: true }
    });

    if (!card) {
      throw new NotFoundException("Card was not found.");
    }

    if (dto.printingId) {
      const printing = await this.prisma.cardPrinting.findFirst({
        where: { id: dto.printingId, cardId: dto.cardId },
        select: { id: true }
      });

      if (!printing) {
        throw new BadRequestException(
          "The selected printing does not belong to the specified card."
        );
      }
    }

    return this.prisma.deckCard.upsert({
      where: {
        deckId_cardId_board: {
          deckId,
          cardId: dto.cardId,
          board: dto.board
        }
      },
      create: {
        deckId,
        cardId: dto.cardId,
        printingId: dto.printingId,
        quantity: dto.quantity,
        board: dto.board
      },
      update: {
        quantity: { increment: dto.quantity },
        ...(dto.printingId && { printingId: dto.printingId })
      },
      include: {
        card: true,
        printing: true
      }
    });
  }

  async updateCard(
    userId: string,
    deckId: string,
    deckCardId: string,
    dto: UpdateDeckCardDto
  ) {
    if (
      dto.quantity === undefined &&
      dto.board === undefined &&
      dto.printingId === undefined
    ) {
      throw new BadRequestException("At least one field must be provided.");
    }

    await this.ensureDeckExists(userId, deckId);

    const deckCard = await this.prisma.deckCard.findFirst({
      where: { id: deckCardId, deckId, deck: { userId } },
      select: { id: true, cardId: true, board: true }
    });

    if (!deckCard) {
      throw new NotFoundException("Deck card was not found.");
    }

    if (dto.printingId) {
      const printing = await this.prisma.cardPrinting.findFirst({
        where: { id: dto.printingId, cardId: deckCard.cardId },
        select: { id: true }
      });

      if (!printing) {
        throw new BadRequestException(
          "The selected printing does not belong to the deck card."
        );
      }
    }

    if (dto.board !== undefined && dto.board !== deckCard.board) {
      const existingInTargetBoard = await this.prisma.deckCard.findFirst({
        where: {
          deckId,
          cardId: deckCard.cardId,
          board: dto.board,
          id: { not: deckCardId }
        },
        select: { id: true }
      });

      if (existingInTargetBoard) {
        throw new ConflictException(
          "This card already exists in the target board. Update its quantity there instead."
        );
      }
    }

    await this.prisma.deckCard.update({
      where: { id: deckCardId },
      data: {
        ...(dto.quantity !== undefined && { quantity: dto.quantity }),
        ...(dto.board !== undefined && { board: dto.board }),
        ...(dto.printingId !== undefined && { printingId: dto.printingId })
      }
    });

    return this.prisma.deckCard.findFirst({
      where: { id: deckCardId, deckId, deck: { userId } },
      include: { card: true, printing: true }
    });
  }

  async removeCard(userId: string, deckId: string, deckCardId: string) {
    const result = await this.prisma.deckCard.deleteMany({
      where: {
        id: deckCardId,
        deckId,
        deck: { userId }
      }
    });

    if (result.count === 0) {
      throw new NotFoundException("Deck card was not found.");
    }

    return { deleted: true };
  }

  private async ensureDeckExists(userId: string, deckId: string) {
    const deck = await this.prisma.deck.findFirst({
      where: { id: deckId, userId },
      select: { id: true }
    });

    if (!deck) {
      throw new NotFoundException("Deck was not found.");
    }
  }
}
