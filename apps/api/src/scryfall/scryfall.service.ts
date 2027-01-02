import {
  BadGatewayException,
  ConflictException,
  Inject,
  Injectable,
  OnModuleDestroy,
  Logger,
  NotFoundException,
  ServiceUnavailableException
} from "@nestjs/common";
import { InjectQueue } from "@nestjs/bullmq";
import { ConfigService } from "@nestjs/config";
import { Prisma } from "@prisma/client";
import { Queue } from "bullmq";
import Redis from "ioredis";
import { PrismaService } from "../prisma/prisma.service";
import { SCRYFALL_PRINTINGS_QUEUE } from "../queue/queue.constants";
import {
  ScryfallCard,
  ScryfallError,
  ScryfallSearchResponse
} from "./scryfall.types";

export const SCRYFALL_REDIS = "SCRYFALL_REDIS";

export interface ScryfallPrintingsJob {
  cardId: string;
  oracleId: string;
}

@Injectable()
export class ScryfallService implements OnModuleDestroy {
  private readonly logger = new Logger(ScryfallService.name);
  private readonly baseUrl = "https://api.scryfall.com";

  constructor(
    private readonly config: ConfigService,
    private readonly prisma: PrismaService,
    @InjectQueue(SCRYFALL_PRINTINGS_QUEUE)
    private readonly printingsQueue: Queue<ScryfallPrintingsJob>,
    @Inject(SCRYFALL_REDIS)
    private readonly redis: Redis
  ) {}

  async importCardByName(name: string) {
    const card = await this.fetchNamedCard(name.trim());
    this.validateCanonicalCard(card);

    const oracleId = card.oracle_id!;
    const savedCard = await this.prisma.card.upsert({
      where: { oracleId },
      create: {
        oracleId,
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

    const printing = await this.upsertPrinting(savedCard.id, card);
    await this.printingsQueue.add(
      "sync-printings",
      { cardId: savedCard.id, oracleId },
      { jobId: `scryfall-printings-${oracleId}` }
    );

    return { card: savedCard, printing };
  }

  async retryPrintingsSync(cardId: string, requestedByUserId: string) {
    const card = await this.prisma.card.findUnique({
      where: { id: cardId },
      select: { oracleId: true }
    });

    if (!card) {
      throw new NotFoundException("Card was not found.");
    }

    const jobId = `scryfall-printings-${card.oracleId}`;
    const job = await this.printingsQueue.getJob(jobId);

    if (!job) {
      throw new NotFoundException(
        "No retained printing synchronization job was found."
      );
    }

    const state = await job.getState();
    if (state !== "failed") {
      throw new ConflictException(
        `Printing synchronization job cannot be retried while its state is "${state}".`
      );
    }

    await job.log(
      `Manual retry requested by authenticated user ${requestedByUserId}.`
    );

    try {
      await job.retry("failed", { resetAttemptsMade: true });
    } catch (error) {
      const currentState = await job.getState();
      if (currentState !== "failed") {
        throw new ConflictException(
          "Printing synchronization job is no longer available for retry."
        );
      }
      throw error;
    }

    return { jobId, status: "retry_requested" as const };
  }

  async syncPrintings(cardId: string, oracleId: string): Promise<void> {
    let nextPage: string | null = this.buildPrintingsSearchUrl(oracleId);

    while (nextPage) {
      const result = await this.fetchPrintingsPage(nextPage);

      for (const printing of result.data) {
        this.validatePrinting(printing);

        if (printing.oracle_id && printing.oracle_id !== oracleId) {
          this.logger.warn(
            `Skipping Scryfall printing ${printing.id}: oracle_id mismatch.`
          );
          continue;
        }

        await this.upsertPrinting(cardId, printing);
      }

      nextPage = result.has_more ? result.next_page ?? null : null;
      if (result.has_more && !nextPage) {
        throw new BadGatewayException(
          "Scryfall indicated more printings but did not provide a next page."
        );
      }
      if (nextPage) this.validateNextPageUrl(nextPage);
    }
  }

  private validateNextPageUrl(pageUrl: string): void {
    let url: URL;
    try {
      url = new URL(pageUrl);
    } catch {
      throw new BadGatewayException("Scryfall returned an invalid next page URL.");
    }

    if (url.protocol !== "https:" || url.hostname !== "api.scryfall.com") {
      throw new BadGatewayException(
        "Scryfall returned an untrusted next page URL."
      );
    }
  }

  private buildPrintingsSearchUrl(oracleId: string): string {
    const url = new URL(`${this.baseUrl}/cards/search`);
    url.searchParams.set("q", `oracleid:${oracleId} lang:any`);
    url.searchParams.set("unique", "prints");
    url.searchParams.set("order", "released");
    url.searchParams.set("dir", "desc");
    return url.toString();
  }

  private async fetchPrintingsPage(
    pageUrl: string
  ): Promise<ScryfallSearchResponse> {
    await this.waitForRateLimit();

    let response: Response;
    try {
      response = await fetch(pageUrl, {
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
      | ScryfallSearchResponse
      | ScryfallError;

    if (!response.ok) {
      const details =
        "details" in payload && payload.details
          ? payload.details
          : "Scryfall request failed.";

      if (response.status === 429) {
        throw new ServiceUnavailableException(
          "Scryfall rate limit reached. Please wait before trying again."
        );
      }

      this.logger.warn(
        `Scryfall printing search returned HTTP ${response.status}: ${details}`
      );
      throw new BadGatewayException(
        "Scryfall could not retrieve the card printings."
      );
    }

    if (
      !("data" in payload) ||
      !Array.isArray(payload.data) ||
      typeof payload.has_more !== "boolean"
    ) {
      throw new BadGatewayException(
        "Scryfall returned an invalid printing search response."
      );
    }

    return payload as ScryfallSearchResponse;
  }

  private async upsertPrinting(cardId: string, card: ScryfallCard) {
    return this.prisma.cardPrinting.upsert({
      where: { scryfallId: card.id },
      create: {
        scryfallId: card.id,
        cardId,
        setCode: card.set,
        collectorNumber: card.collector_number,
        language: card.lang,
        imageUris: card.image_uris
          ? (card.image_uris as Prisma.InputJsonValue)
          : Prisma.JsonNull,
        releasedAt: card.released_at ? new Date(card.released_at) : null
      },
      update: {
        cardId,
        setCode: card.set,
        collectorNumber: card.collector_number,
        language: card.lang,
        imageUris: card.image_uris
          ? (card.image_uris as Prisma.InputJsonValue)
          : Prisma.JsonNull,
        releasedAt: card.released_at ? new Date(card.released_at) : null
      }
    });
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

    const payload = (await response.json()) as ScryfallCard | ScryfallError;
    if (!response.ok) {
      const details =
        "details" in payload && payload.details
          ? payload.details
          : "Scryfall request failed.";

      if (response.status === 404) throw new NotFoundException(details);
      if (response.status === 429) {
        throw new ServiceUnavailableException(
          "Scryfall rate limit reached. Please wait before trying again."
        );
      }

      this.logger.warn(`Scryfall returned HTTP ${response.status}: ${details}`);
      throw new BadGatewayException("Scryfall could not process the request.");
    }

    return payload as ScryfallCard;
  }

  private validateCanonicalCard(card: ScryfallCard): void {
    this.validateRequiredFields(card, [
      "id",
      "oracle_id",
      "name",
      "type_line",
      "set",
      "collector_number",
      "lang"
    ]);
  }

  private validatePrinting(card: ScryfallCard): void {
    this.validateRequiredFields(card, ["id", "set", "collector_number", "lang"]);
  }

  private validateRequiredFields(
    card: ScryfallCard,
    requiredFields: readonly (keyof ScryfallCard)[]
  ): void {
    const missingFields = requiredFields.filter((field) => !card[field]);
    if (missingFields.length > 0) {
      this.logger.error(
        `Invalid Scryfall card. Missing fields: ${missingFields.join(", ")}. ` +
          `Card: ${card.name ?? "unknown"} (${card.id ?? "unknown"}).`
      );
      throw new BadGatewayException(
        "Scryfall returned a card with missing required fields."
      );
    }
  }

  private async waitForRateLimit(): Promise<void> {
    const waitMs = (await this.redis.eval(
      `
      local time = redis.call("TIME")
      local now = tonumber(time[1]) * 1000 + math.floor(tonumber(time[2]) / 1000)
      local next_at = tonumber(redis.call("GET", KEYS[1]) or "0")
      local interval = tonumber(ARGV[1])

      local slot = math.max(now, next_at)
      local next_slot = slot + interval

      -- Keep the key alive beyond the last reserved slot, with a safety margin.
      local minimum_ttl = interval * 20
      local reservation_ttl = next_slot - now + 1000
      local ttl = math.max(minimum_ttl, reservation_ttl)

      redis.call("SET", KEYS[1], next_slot, "PX", ttl)
      return slot - now
      `,
      1,
      "mtg-deck-builder:scryfall:next-request",
      100
    )) as number;

    if (waitMs > 0) {
      await new Promise((resolve) => setTimeout(resolve, waitMs));
    }
  }

  async onModuleDestroy(): Promise<void> {
    await this.redis.quit();
  }
}
