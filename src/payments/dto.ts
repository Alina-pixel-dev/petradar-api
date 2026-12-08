import { Type } from 'class-transformer';
import { IsIn, IsNumber, IsString } from 'class-validator';

export class GatewayCallbackDto {
  @IsString() transactionId!: string;
  @IsIn(['successful', 'failed', 'cancelled']) status!: 'successful' | 'failed' | 'cancelled';
  @Type(() => Number) @IsNumber() amount!: number;
}
