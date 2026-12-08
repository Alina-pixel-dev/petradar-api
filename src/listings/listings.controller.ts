import { Body, Controller, Get, Param, ParseIntPipe, Post, Query, UploadedFiles, UseGuards, UseInterceptors } from '@nestjs/common';
import { FilesInterceptor } from '@nestjs/platform-express';
import { CurrentUser } from '../common/auth/current-user.decorator';
import { JwtAuthGuard } from '../common/auth/jwt-auth.guard';
import { Roles } from '../common/auth/roles.decorator';
import { RolesGuard } from '../common/auth/roles.guard';
import { AuthUser, UploadedFile } from '../domain/models';
import { CreateListingDto, SearchListingsQuery } from './dto';
import { ListingCommandService } from './listing-command.service';
import { ListingQueryService } from './listing-query.service';
import { MAX_PHOTOS, MAX_PHOTO_BYTES } from './listing-validation';

const photosInterceptor = FilesInterceptor('photos', MAX_PHOTOS, { limits: { fileSize: MAX_PHOTO_BYTES } });

/** Контроллер только принимает HTTP-запрос и делегирует работу сервисам (принцип SRP, шаблон MVC). */
@Controller('api/v1/listings')
export class ListingsController {
  constructor(private readonly commands: ListingCommandService, private readonly queries: ListingQueryService) {}

  @Get() search(@Query() query: SearchListingsQuery) { return this.queries.search(query); }

  @Get('mine') @UseGuards(JwtAuthGuard) listMine(@CurrentUser() user: AuthUser) { return this.queries.listMine(user); }

  @Get(':id') getOne(@Param('id', ParseIntPipe) id: number) { return this.queries.getPublic(id); }

  @Post('lost') @UseGuards(JwtAuthGuard, RolesGuard) @Roles('user') @UseInterceptors(photosInterceptor)
  createLost(@CurrentUser() user: AuthUser, @Body() dto: CreateListingDto, @UploadedFiles() files: UploadedFile[]) { return this.commands.createLost(user, dto, files ?? []); }

  @Post('found') @UseGuards(JwtAuthGuard, RolesGuard) @Roles('user', 'b2b_staff') @UseInterceptors(photosInterceptor)
  createFound(@CurrentUser() user: AuthUser, @Body() dto: CreateListingDto, @UploadedFiles() files: UploadedFile[]) { return this.commands.createFound(user, dto, files ?? []); }

  @Post(':id/close') @UseGuards(JwtAuthGuard, RolesGuard) @Roles('user')
  close(@CurrentUser() user: AuthUser, @Param('id', ParseIntPipe) id: number) { return this.commands.closeReturnedHome(user, id); }
}
