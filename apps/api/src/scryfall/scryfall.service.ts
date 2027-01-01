import {
  BadGatewayException,
  Injectable,
  Logger,
  NotFoundException,
  ServiceUnavailableException
} from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { Prisma } from "@prisma/client";
import { PrismaService } from "../prisma/prisma.service";
import { ScryfallCard, ScryfallError } from "./scryfall.types";

@Injectable()
export class ScryfallService {
  private readonly logger = new Logger(ScryfallService.name);
  private readonly baseUrl = "https://api.scryfall.com";
  private lastRequestAt = 0;
  private requestQueue: Promise<void> = Promise.resolve();

  constructor(
    private readonly config: ConfigService,
    private readonly prisma: PrismaService
  ) {}

  async importCardByName(name: string) {
    const card = await this.fetchNamedCard(name.trim());
    this.validateCard(card);

    const savedCard = await this.prisma.card.upsert({
      where: { oracleId: card.oracle_id! },
      create: {
        oracleId: card.oracle_id!,
        name: card.name,
        manaCost: card.mana_cost ?? null,
        manaValue: card.cmc ?? null,
        colorIdentity: card.color_identity ?? [],
        colorIdentityKnown: Array.isArray(card.color_identity),
        typeLine: card.type_line,
        oracleText: card.oracle_text ?? null
      },
      update: {
        name: card.name,
        manaCost: card.mana_cost ?? null,
        manaValue: card.cmc ?? null,
        colorIdentity: card.color_identity ?? [],
        colorIdentityKnown: Array.isArray(card.color_identity),
        typeLine: card.type_line,
        oracleText: card.oracle_text ?? null
      }
    });

    const printing = await this.prisma.cardPrinting.upsert({
      where: { scryfallId: card.id },
      create: {
        scryfallId: card.id,
        cardId: savedCard.id,
        setCode: card.set,
        collectorNumber: card.collector_number,
        language: card.lang,
        imageUris: card.image_uris
          ? (card.image_uris as Prisma.InputJsonValue)
          : Prisma.JsonNull,
        releasedAt: card.released_at ? new Date(card.released_at) : null
      },
      update: {
        cardId: savedCard.id,
        setCode: card.set,
        collectorNumber: card.collector_number,
        language: card.lang,
        imageUris: card.image_uris
          ? (card.image_uris as Prisma.InputJsonValue)
          : Prisma.JsonNull,
        releasedAt: card.released_at ? new Date(card.released_at) : null
      }
    });

    return {
      card: savedCard,
      printing
    };
  }

  private async fetchNamedCard(name: string): Promise<ScryfallCard> {
    await this.waitForRateLimit();

    const url = new URL(`${this.baseUrl}/cards/named`);
    url.searchParams.set("exact", name);

    let response: Response;

    try {
      response = await fetch(url, {
        headers: {
          "User-Agent":
            this.config.get<string>("SCRYFALL_USER_AGENT") ??
            "MTGDeckBuilder/0.1.0 (+https://github.com/Jyagami99/mtg-deck-builder)",
          Accept: "application/json"
        },
        signal: AbortSignal.timeout(10000)
      });
    } catch (error) {
      this.logger.error("Could not connect to Scryfall", error);
      throw new ServiceUnavailableException(
        "Could not connect to the Scryfall API."
      );
    }

    const payload = (await response.json()) as
      | ScryfallCard
      | ScryfallError;

    if (!response.ok) {
      const details =
        "details" in payload && payload.details
          ? payload.details
          : "Scryfall request failed.";

      if (response.status === 404) {
        throw new NotFoundException(details);
      }

      if (response.status === 429) {
        throw new ServiceUnavailableException(
          "Scryfall rate limit reached. Please wait before trying again."
        );
      }

      this.logger.warn(
        `Scryfall returned HTTP ${response.status}: ${details}`
      );
      throw new BadGatewayException("Scryfall could not process the request.");
    }

    return payload as ScryfallCard;
  }

  private validateCard(card: ScryfallCard): void {
    if (
      !card.id ||
      !card.oracle_id ||
      !card.name ||
      !card.type_line ||
      !card.set ||
      !card.collector_number ||
      !card.lang
    ) {
      throw new BadGatewayException(
        "Scryfall returned a card with missing required fields."
      );
    }
  }

  private async waitForRateLimit(): Promise<void> {
    const schedule = this.requestQueue.then(async () => {
      const minimumIntervalMs = 100;
      const elapsed = Date.now() - this.lastRequestAt;
      const waitMs = Math.max(0, minimumIntervalMs - elapsed);

      if (waitMs > 0) {
        await new Promise((resolve) => setTimeout(resolve, waitMs));
      }

      this.lastRequestAt = Date.now();
    });

    this.requestQueue = schedule.catch(() => undefined);
    await schedule;
  }
}
