import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Req,
  UseGuards
} from "@nestjs/common";
import { AuthenticatedRequest, JwtAuthGuard } from "../auth/jwt-auth.guard";
import { AddDeckCardDto } from "./dto/add-deck-card.dto";
import { CreateDeckDto } from "./dto/create-deck.dto";
import { UpdateDeckCardDto } from "./dto/update-deck-card.dto";
import { UpdateDeckDto } from "./dto/update-deck.dto";
import { DecksService } from "./decks.service";

@Controller("decks")
@UseGuards(JwtAuthGuard)
export class DecksController {
  constructor(private readonly decksService: DecksService) {}

  @Get()
  findAll(@Req() request: AuthenticatedRequest) {
    return this.decksService.findAll(request.user.userId);
  }

  @Post()
  create(
    @Req() request: AuthenticatedRequest,
    @Body() dto: CreateDeckDto
  ) {
    return this.decksService.create(request.user.userId, dto);
  }

  @Get(":id")
  findOne(
    @Req() request: AuthenticatedRequest,
    @Param("id", new ParseUUIDPipe()) id: string
  ) {
    return this.decksService.findOne(request.user.userId, id);
  }

  @Get(":id/stats")
  getStats(
    @Req() request: AuthenticatedRequest,
    @Param("id", new ParseUUIDPipe()) id: string
  ) {
    return this.decksService.getStats(request.user.userId, id);
  }

  @Patch(":id")
  update(
    @Req() request: AuthenticatedRequest,
    @Param("id", new ParseUUIDPipe()) id: string,
    @Body() dto: UpdateDeckDto
  ) {
    return this.decksService.update(request.user.userId, id, dto);
  }

  @Delete(":id")
  remove(
    @Req() request: AuthenticatedRequest,
    @Param("id", new ParseUUIDPipe()) id: string
  ) {
    return this.decksService.remove(request.user.userId, id);
  }

  @Post(":deckId/cards")
  addCard(
    @Req() request: AuthenticatedRequest,
    @Param("deckId", new ParseUUIDPipe()) deckId: string,
    @Body() dto: AddDeckCardDto
  ) {
    return this.decksService.addCard(request.user.userId, deckId, dto);
  }

  @Patch(":deckId/cards/:deckCardId")
  updateCard(
    @Req() request: AuthenticatedRequest,
    @Param("deckId", new ParseUUIDPipe()) deckId: string,
    @Param("deckCardId", new ParseUUIDPipe()) deckCardId: string,
    @Body() dto: UpdateDeckCardDto
  ) {
    return this.decksService.updateCard(
      request.user.userId,
      deckId,
      deckCardId,
      dto
    );
  }

  @Delete(":deckId/cards/:deckCardId")
  removeCard(
    @Req() request: AuthenticatedRequest,
    @Param("deckId", new ParseUUIDPipe()) deckId: string,
    @Param("deckCardId", new ParseUUIDPipe()) deckCardId: string
  ) {
    return this.decksService.removeCard(
      request.user.userId,
      deckId,
      deckCardId
    );
  }
}
