import { Body, Controller, Headers, HttpCode, Param, ParseIntPipe, Post, UseGuards } from '@nestjs/common';
import { CurrentUser } from '../common/auth/current-user.decorator';
import { JwtAuthGuard } from '../common/auth/jwt-auth.guard';
import { Roles } from '../common/auth/roles.decorator';
import { RolesGuard } from '../common/auth/roles.guard';
import { AuthUser } from '../domain/models';
import { GatewayCallbackDto } from './dto';
import { PaymentService } from './payment.service';

@Controller('api/v1')
export class PaymentsController {
  constructor(private readonly payments: PaymentService) {}

  @Post('listings/:id/turbo') @UseGuards(JwtAuthGuard, RolesGuard) @Roles('user')
  startTurbo(@CurrentUser() user: AuthUser, @Param('id', ParseIntPipe) id: number) { return this.payments.startTurbo(user, id); }

  @Post('payments/callback') @HttpCode(200)
  callback(@Body() body: GatewayCallbackDto, @Headers('x-signature') signature: string) { return this.payments.handleCallback(body, signature); }
}
