import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
  Req,
  UseGuards
} from "@nestjs/common";
import { CardsService } from "./cards.service";
import { ListCardsQueryDto } from "./dto/list-cards-query.dto";
import { ImportCardDto } from "../scryfall/dto/import-card.dto";
import { AuthenticatedRequest, JwtAuthGuard } from "../auth/jwt-auth.guard";
import { ScryfallService } from "../scryfall/scryfall.service";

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
  @HttpCode(HttpStatus.ACCEPTED)
  @UseGuards(JwtAuthGuard)
  retryPrintingsSync(
    @Param("id", new ParseUUIDPipe()) id: string,
    @Req() request: AuthenticatedRequest
  ) {
    return this.scryfallService.retryPrintingsSync(id, request.user.userId);
  }

  @Get(":id")
  findOne(@Param("id", new ParseUUIDPipe()) id: string) {
    return this.cardsService.findOne(id);
  }
}
