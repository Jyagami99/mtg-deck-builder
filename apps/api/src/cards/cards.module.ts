import { Module } from "@nestjs/common";
import { ScryfallModule } from "../scryfall/scryfall.module";
import { CardsController } from "./cards.controller";
import { CardsService } from "./cards.service";

@Module({
  imports: [ScryfallModule],
  controllers: [CardsController],
  providers: [CardsService]
})
export class CardsModule {}
