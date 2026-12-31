import { Injectable, NotFoundException } from "@nestjs/common";
import { Prisma } from "@prisma/client";
import { PrismaService } from "../prisma/prisma.service";
import { ListCardsQueryDto } from "./dto/list-cards-query.dto";

@Injectable()
export class CardsService {
  constructor(private readonly prisma: PrismaService) {}

  async findAll(query: ListCardsQueryDto) {
    const page = query.page ?? 1;
    const limit = query.limit ?? 20;
    const search = query.search?.trim();

    const where: Prisma.CardWhereInput = search
      ? {
          OR: [
            { name: { contains: search, mode: "insensitive" } },
            { typeLine: { contains: search, mode: "insensitive" } }
          ]
        }
      : {};

    const [items, total] = await this.prisma.$transaction([
      this.prisma.card.findMany({
        where,
        orderBy: { name: "asc" },
        skip: (page - 1) * limit,
        take: limit,
        include: {
          printings: {
            orderBy: { releasedAt: "desc" },
            take: 1
          }
        }
      }),
      this.prisma.card.count({ where })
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

  async findOne(id: string) {
    const card = await this.prisma.card.findUnique({
      where: { id },
      include: {
        printings: {
          orderBy: { releasedAt: "desc" }
        }
      }
    });

    if (!card) {
      throw new NotFoundException(`Card with id "${id}" was not found.`);
    }

    return card;
  }
}
