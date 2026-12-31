import {
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Query
} from "@nestjs/common";
import { CardsService } from "./cards.service";
import { ListCardsQueryDto } from "./dto/list-cards-query.dto";

@Controller("cards")
export class CardsController {
  constructor(private readonly cardsService: CardsService) {}

  @Get()
  findAll(@Query() query: ListCardsQueryDto) {
    return this.cardsService.findAll(query);
  }

  @Get(":id")
  findOne(@Param("id", new ParseUUIDPipe()) id: string) {
    return this.cardsService.findOne(id);
  }
}
