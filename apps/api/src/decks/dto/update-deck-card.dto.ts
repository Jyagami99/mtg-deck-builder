import { Type } from "class-transformer";
import { DeckCardBoard } from "@prisma/client";
import { IsEnum, IsInt, IsOptional, IsUUID, Min } from "class-validator";

export class UpdateDeckCardDto {
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  quantity?: number;

  @IsOptional()
  @IsEnum(DeckCardBoard)
  board?: DeckCardBoard;

  @IsOptional()
  @IsUUID()
  printingId?: string;
}
