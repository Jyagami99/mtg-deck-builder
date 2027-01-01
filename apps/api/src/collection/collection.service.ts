import {
  BadRequestException,
  Injectable,
  NotFoundException
} from "@nestjs/common";
import { AddCollectionItemDto } from "./dto/add-collection-item.dto";
import { UpdateCollectionItemDto } from "./dto/update-collection-item.dto";
import { PrismaService } from "../prisma/prisma.service";

const collectionInclude = {
  printing: {
    include: {
      card: true
    }
  }
} as const;

@Injectable()
export class CollectionService {
  constructor(private readonly prisma: PrismaService) {}

  async findAll(userId: string) {
    const items = await this.prisma.collectionItem.findMany({
      where: { userId },
      orderBy: [{ updatedAt: "desc" }],
      include: collectionInclude
    });

    return { data: items };
  }

  async add(userId: string, dto: AddCollectionItemDto) {
    const printing = await this.prisma.cardPrinting.findUnique({
      where: { id: dto.printingId },
      select: { id: true }
    });

    if (!printing) {
      throw new NotFoundException("Card printing was not found.");
    }

    const item = await this.prisma.collectionItem.upsert({
      where: {
        userId_printingId_condition_finish: {
          userId,
          printingId: dto.printingId,
          condition: dto.condition,
          finish: dto.finish
        }
      },
      create: {
        userId,
        printingId: dto.printingId,
        quantity: dto.quantity,
        condition: dto.condition,
        finish: dto.finish
      },
      update: {
        quantity: { increment: dto.quantity }
      },
      include: collectionInclude
    });

    return item;
  }

  async update(userId: string, itemId: string, dto: UpdateCollectionItemDto) {
    if (
      dto.quantity === undefined &&
      dto.condition === undefined &&
      dto.finish === undefined
    ) {
      throw new BadRequestException("At least one field must be provided.");
    }

    const result = await this.prisma.collectionItem.updateMany({
      where: { id: itemId, userId },
      data: {
        ...(dto.quantity !== undefined && { quantity: dto.quantity }),
        ...(dto.condition !== undefined && { condition: dto.condition }),
        ...(dto.finish !== undefined && { finish: dto.finish })
      }
    });

    if (result.count === 0) {
      throw new NotFoundException("Collection item was not found.");
    }

    return this.prisma.collectionItem.findFirst({
      where: { id: itemId, userId },
      include: collectionInclude
    });
  }

  async remove(userId: string, itemId: string) {
    const result = await this.prisma.collectionItem.deleteMany({
      where: { id: itemId, userId }
    });

    if (result.count === 0) {
      throw new NotFoundException("Collection item was not found.");
    }

    return { deleted: true };
  }
}
