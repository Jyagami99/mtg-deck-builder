import { Module } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import Redis from "ioredis";
import { QueueModule } from "../queue/queue.module";
import { ScryfallPrintingsProcessor } from "./processors/scryfall-printings.processor";
import { SCRYFALL_REDIS, ScryfallService } from "./scryfall.service";

@Module({
  imports: [QueueModule],
  providers: [
    ScryfallService,
    ScryfallPrintingsProcessor,
    {
      provide: SCRYFALL_REDIS,
      inject: [ConfigService],
      useFactory: (config: ConfigService) =>
        new Redis(config.getOrThrow<string>("REDIS_URL"), {
          maxRetriesPerRequest: null
        })
    }
  ],
  exports: [ScryfallService]
})
export class ScryfallModule {}
