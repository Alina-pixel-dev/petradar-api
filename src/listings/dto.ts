import { Type } from 'class-transformer';
import { IsIn, IsInt, IsISO8601, IsNumber, IsOptional, IsString, Matches, Max, Min } from 'class-validator';

/** Поля формы приходят в multipart/form-data как строки, поэтому числа преобразуются декоратором @Type. */
export class CreateListingDto {
  @Type(() => Number) @IsInt() breedId!: number;
  @Type(() => Number) @IsInt() colorId!: number;
  @IsISO8601() eventAt!: string;
  @Type(() => Number) @IsNumber() @Min(-90) @Max(90) lat!: number;
  @Type(() => Number) @IsNumber() @Min(-180) @Max(180) lon!: number;
  @IsOptional() @IsIn(['male', 'female', 'unknown']) sex?: 'male' | 'female' | 'unknown';
  @IsOptional() @IsString() petName?: string;
  @IsOptional() @IsString() specialMarks?: string;
  @IsOptional() @Matches(/^\d{15}$/) chipNumber?: string;
  @IsOptional() @IsString() addressText?: string;
  @IsOptional() @Type(() => Number) @IsInt() radiusKm?: number;
}
export class SearchListingsQuery {
  @IsOptional() @IsIn(['lost', 'found']) kind?: 'lost' | 'found';
  @IsOptional() @Type(() => Number) @IsInt() speciesId?: number;
  @IsOptional() @Type(() => Number) @IsNumber() lat?: number;
  @IsOptional() @Type(() => Number) @IsNumber() lon?: number;
  @IsOptional() @Type(() => Number) @IsNumber() radiusKm?: number;
  @IsOptional() @Type(() => Number) @IsInt() limit?: number;
}
