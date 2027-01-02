import {
  Body,
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
  UseGuards
} from "@nestjs/common";
import { CardsService } from "./cards.service";
import { ListCardsQueryDto } from "./dto/list-cards-query.dto";
import { ImportCardDto } from "../scryfall/dto/import-card.dto";
import { ScryfallService } from "../scryfall/scryfall.service";
import { JwtAuthGuard } from "../auth/jwt-auth.guard";

@Controller("cards")
export class CardsController {
  constructor(
    private readonly cardsService: CardsService,
    private readonly scryfallService: ScryfallService
  ) {}

  @Get()
  findAll(@Query() query: ListCardsQueryDto) {
    return this.cardsService.findAll(query);
  }

  @Post("import")
  importFromScryfall(@Body() body: ImportCardDto) {
    return this.scryfallService.importCardByName(body.name);
  }

  @Post(":id/printings-sync/retry")
  @UseGuards(JwtAuthGuard)
  retryPrintingsSync(@Param("id", new ParseUUIDPipe()) id: string) {
    return this.scryfallService.retryPrintingsSync(id);
  }

  @Get(":id")
  findOne(@Param("id", new ParseUUIDPipe()) id: string) {
    return this.cardsService.findOne(id);
  }
}
