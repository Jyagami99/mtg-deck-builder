import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
  Req,
  UseGuards
} from "@nestjs/common";
import { AuthenticatedRequest, JwtAuthGuard } from "../auth/jwt-auth.guard";
import { AddCollectionItemDto } from "./dto/add-collection-item.dto";
import { ListCollectionQueryDto } from "./dto/list-collection-query.dto";
import { UpdateCollectionItemDto } from "./dto/update-collection-item.dto";
import { CollectionService } from "./collection.service";

@Controller("collection")
@UseGuards(JwtAuthGuard)
export class CollectionController {
  constructor(private readonly collectionService: CollectionService) {}

  @Get()
  findAll(
    @Req() request: AuthenticatedRequest,
    @Query() query: ListCollectionQueryDto
  ) {
    return this.collectionService.findAll(request.user.userId, query);
  }

  @Get("stats")
  getStats(@Req() request: AuthenticatedRequest) {
    return this.collectionService.getStats(request.user.userId);
  }

  @Post("items")
  add(
    @Req() request: AuthenticatedRequest,
    @Body() dto: AddCollectionItemDto
  ) {
    return this.collectionService.add(request.user.userId, dto);
  }

  @Patch("items/:id")
  update(
    @Req() request: AuthenticatedRequest,
    @Param("id", new ParseUUIDPipe()) id: string,
    @Body() dto: UpdateCollectionItemDto
  ) {
    return this.collectionService.update(request.user.userId, id, dto);
  }

  @Delete("items/:id")
  remove(
    @Req() request: AuthenticatedRequest,
    @Param("id", new ParseUUIDPipe()) id: string
  ) {
    return this.collectionService.remove(request.user.userId, id);
  }
}
