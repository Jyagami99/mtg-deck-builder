import { Module } from "@nestjs/common";
import { AuthModule } from "../auth/auth.module";
import { ScryfallModule } from "../scryfall/scryfall.module";
import { CardsController } from "./cards.controller";
import { CardsService } from "./cards.service";

@Module({
  imports: [AuthModule, ScryfallModule],
  controllers: [CardsController],
  providers: [CardsService]
})
export class CardsModule {}
