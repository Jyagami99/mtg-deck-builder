import { IsIn, IsOptional, IsString, MaxLength, MinLength } from "class-validator";
import { DECK_FORMATS } from "../deck-formats";

export class UpdateDeckDto {
  @IsOptional()
  @IsString()
  @MinLength(2)
  @MaxLength(100)
  name?: string;

  @IsOptional()
  @IsString()
  @MaxLength(1000)
  description?: string;

  @IsOptional()
  @IsString()
  @IsIn([...DECK_FORMATS])
  format?: string;
}
