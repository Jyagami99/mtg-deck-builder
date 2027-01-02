import { Module } from "@nestjs/common";
import { QueueModule } from "../queue/queue.module";
import { ScryfallPrintingsProcessor } from "./processors/scryfall-printings.processor";
import { ScryfallService } from "./scryfall.service";

@Module({
  imports: [QueueModule],
  providers: [ScryfallService, ScryfallPrintingsProcessor],
  exports: [ScryfallService]
})
export class ScryfallModule {}
