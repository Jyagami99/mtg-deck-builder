import { IsOptional, IsString, MaxLength, MinLength } from "class-validator";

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
  @MaxLength(32)
  format?: string;
}
