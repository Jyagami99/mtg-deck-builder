import {
  BadRequestException,
  Injectable,
  NotFoundException
} from "@nestjs/common";
import { Prisma } from "@prisma/client";
import { AddCollectionItemDto } from "./dto/add-collection-item.dto";
import { ListCollectionQueryDto } from "./dto/list-collection-query.dto";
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

  async findAll(userId: string, query: ListCollectionQueryDto) {
    const page = query.page ?? 1;
    const limit = query.limit ?? 20;
    const search = query.search?.trim();

    const where: Prisma.CollectionItemWhereInput = {
      userId,
      ...(query.condition && { condition: query.condition }),
      ...(query.finish && { finish: query.finish }),
      ...(search && {
        printing: {
          card: {
            name: { contains: search, mode: "insensitive" }
          }
        }
      })
    };

    const [items, total] = await this.prisma.$transaction([
      this.prisma.collectionItem.findMany({
        where,
        orderBy: [{ updatedAt: "desc" }],
        skip: (page - 1) * limit,
        take: limit,
        include: collectionInclude
      }),
      this.prisma.collectionItem.count({ where })
    ]);

    return {
      data: items,
      pagination: {
        page,
        limit,
        total,
        totalPages: Math.ceil(total / limit)
      }
    };
  }

  async getStats(userId: string) {
    const [summary, conditionGroups, finishGroups] = await this.prisma.$transaction([
      this.prisma.collectionItem.aggregate({
        where: { userId },
        _sum: { quantity: true },
        _count: { id: true }
      }),
      this.prisma.collectionItem.groupBy({
        by: ["condition"],
        where: { userId },
        orderBy: { condition: "asc" },
        _sum: { quantity: true }
      }),
      this.prisma.collectionItem.groupBy({
        by: ["finish"],
        where: { userId },
        orderBy: { finish: "asc" },
        _sum: { quantity: true }
      })
    ]);

    return {
      totalCards: summary._sum.quantity ?? 0,
      uniqueItems: summary._count.id,
      byCondition: conditionGroups.map(group => ({
        condition: group.condition,
        quantity: group._sum?.quantity ?? 0
      })),
      byFinish: finishGroups.map(group => ({
        finish: group.finish,
        quantity: group._sum?.quantity ?? 0
      }))
    };
  }

  async add(userId: string, dto: AddCollectionItemDto) {
    const printing = await this.prisma.cardPrinting.findUnique({
      where: { id: dto.printingId },
      select: { id: true }
    });

    if (!printing) {
      throw new NotFoundException("Card printing was not found.");
    }

    return this.prisma.collectionItem.upsert({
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
