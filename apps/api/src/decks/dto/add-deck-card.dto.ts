import { Type } from "class-transformer";
import { DeckCardBoard } from "@prisma/client";
import { IsEnum, IsInt, IsOptional, IsUUID, Min } from "class-validator";

export class AddDeckCardDto {
  @IsUUID()
  cardId!: string;

  @IsOptional()
  @IsUUID()
  printingId?: string;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  quantity = 1;

  @IsOptional()
  @IsEnum(DeckCardBoard)
  board: DeckCardBoard = DeckCardBoard.MAINBOARD;
}
