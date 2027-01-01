import { Type } from "class-transformer";
import { CardCondition, CardFinish } from "@prisma/client";
import { IsEnum, IsInt, IsOptional, Min } from "class-validator";

export class UpdateCollectionItemDto {
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  quantity?: number;

  @IsOptional()
  @IsEnum(CardCondition)
  condition?: CardCondition;

  @IsOptional()
  @IsEnum(CardFinish)
  finish?: CardFinish;
}
