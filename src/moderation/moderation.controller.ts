import { Body, Controller, Get, Param, ParseIntPipe, Post, UseGuards } from '@nestjs/common';
import { CurrentUser } from '../common/auth/current-user.decorator';
import { JwtAuthGuard } from '../common/auth/jwt-auth.guard';
import { Roles } from '../common/auth/roles.decorator';
import { RolesGuard } from '../common/auth/roles.guard';
import { AuthUser } from '../domain/models';
import { DecisionDto, OrganizationDecisionDto } from './dto';
import { ModerationService } from './moderation.service';
import { OrganizationVerificationService } from './organization-verification.service';

@Controller('api/v1/moderation')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles('admin')
export class ModerationController {
  constructor(private readonly moderation: ModerationService, private readonly organizations: OrganizationVerificationService) {}

  @Get('queue') queue() { return this.moderation.queue(); }

  @Post('listings/:id/decision')
  decide(@CurrentUser() admin: AuthUser, @Param('id', ParseIntPipe) id: number, @Body() dto: DecisionDto) { return this.moderation.decide(admin, id, dto); }

  @Get('organizations') pendingOrganizations() { return this.organizations.listPending(); }

  @Post('organizations/:id/decision')
  decideOrganization(@CurrentUser() admin: AuthUser, @Param('id', ParseIntPipe) id: number, @Body() dto: OrganizationDecisionDto) {
    return this.organizations.decide(admin, id, dto.decision);
  }
}
