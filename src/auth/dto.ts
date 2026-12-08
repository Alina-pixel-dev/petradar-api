import { Type } from 'class-transformer';
import { IsBoolean, IsEmail, IsIn, IsNumber, IsOptional, IsString, Matches, MinLength } from 'class-validator';

export class RegisterDto {
  @IsIn(['user', 'b2b']) accountType!: 'user' | 'b2b';
  @IsEmail() email!: string;
  @IsString() @MinLength(8) password!: string;
  @IsString() lastName!: string;
  @IsString() firstName!: string;
  @Matches(/^\+375\d{9}$/) phone!: string;
  @IsBoolean() consent!: boolean;
  @IsOptional() @IsString() orgName?: string;
  @IsOptional() @Matches(/^\d{9}$/) unp?: string;
  @IsOptional() @IsIn(['shelter', 'clinic']) orgKind?: 'shelter' | 'clinic';
  @IsOptional() @IsString() address?: string;
  @IsOptional() @Type(() => Number) @IsNumber() lat?: number;
  @IsOptional() @Type(() => Number) @IsNumber() lon?: number;
  @IsOptional() @Matches(/^\+375\d{9}$/) orgPhone?: string;
}
export class LoginDto {
  @IsEmail() email!: string;
  @IsString() password!: string;
}
