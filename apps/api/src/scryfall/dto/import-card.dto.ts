import { IsNotEmpty, IsString, MaxLength } from "class-validator";

export class ImportCardDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(100)
  name!: string;
}
