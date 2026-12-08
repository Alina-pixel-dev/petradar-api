import { Controller, Get, Param, ParseIntPipe, Post, Query, UseGuards } from '@nestjs/common';
import { CurrentUser } from '../common/auth/current-user.decorator';
import { JwtAuthGuard } from '../common/auth/jwt-auth.guard';
import { Roles } from '../common/auth/roles.decorator';
import { RolesGuard } from '../common/auth/roles.guard';
import { AuthUser } from '../domain/models';
import { B2bService } from './b2b.service';

@Controller('api/v1/b2b')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles('b2b_staff')
export class B2bController {
  constructor(private readonly b2b: B2bService) {}

  @Get('lookup')
  lookup(@CurrentUser() user: AuthUser, @Query('chip') chip?: string, @Query('speciesId') speciesId?: string) {
    return this.b2b.lookup(user, { chip, speciesId: speciesId ? Number(speciesId) : undefined });
  }

  @Post('listings/:id/confirm')
  confirm(@CurrentUser() user: AuthUser, @Param('id', ParseIntPipe) id: number) { return this.b2b.confirmFound(user, id); }
}
