import { Type } from "class-transformer";
import { CardCondition, CardFinish } from "@prisma/client";
import {
  IsEnum,
  IsInt,
  IsOptional,
  IsUUID,
  Min
} from "class-validator";

export class AddCollectionItemDto {
  @IsUUID()
  printingId!: string;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  quantity = 1;

  @IsOptional()
  @IsEnum(CardCondition)
  condition: CardCondition = CardCondition.NEAR_MINT;

  @IsOptional()
  @IsEnum(CardFinish)
  finish: CardFinish = CardFinish.NON_FOIL;
}
