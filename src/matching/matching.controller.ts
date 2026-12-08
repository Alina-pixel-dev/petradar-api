import { Controller, Get, Param, ParseIntPipe, UseGuards } from '@nestjs/common';
import { CurrentUser } from '../common/auth/current-user.decorator';
import { JwtAuthGuard } from '../common/auth/jwt-auth.guard';
import { AuthUser } from '../domain/models';
import { MatchingService } from './matching.service';

@Controller('api/v1/listings')
export class MatchingController {
  constructor(private readonly matching: MatchingService) {}

  @Get(':id/matches') @UseGuards(JwtAuthGuard)
  list(@CurrentUser() user: AuthUser, @Param('id', ParseIntPipe) id: number) { return this.matching.listForOwner(user, id); }
}
