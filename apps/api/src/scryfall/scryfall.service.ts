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
import {
  ScryfallCard,
  ScryfallError,
  ScryfallSearchResponse
} from "./scryfall.types";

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
    this.validateCanonicalCard(card);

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

    const printing = await this.upsertPrinting(savedCard.id, card);
    await this.syncPrintings(savedCard.id, card.oracle_id!);

    return {
      card: savedCard,
      printing
    };
  }

  private async syncPrintings(cardId: string, oracleId: string): Promise<void> {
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

  private validateCanonicalCard(card: ScryfallCard): void {
    const requiredFields = [
      "id",
      "oracle_id",
      "name",
      "type_line",
      "set",
      "collector_number",
      "lang"
    ] as const;

    this.validateRequiredFields(card, requiredFields);
  }

  private validatePrinting(card: ScryfallCard): void {
    const requiredFields = [
      "id",
      "set",
      "collector_number",
      "lang"
    ] as const;

    this.validateRequiredFields(card, requiredFields);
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
