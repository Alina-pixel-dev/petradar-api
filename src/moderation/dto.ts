import { IsIn, IsOptional, IsString } from 'class-validator';

export class DecisionDto {
  @IsIn(['approved', 'rejected']) verdict!: 'approved' | 'rejected';
  @IsOptional() @IsString() reason?: string;
}
export class OrganizationDecisionDto {
  @IsIn(['verified', 'rejected']) decision!: 'verified' | 'rejected';
}
