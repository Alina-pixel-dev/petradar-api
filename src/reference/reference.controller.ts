import { Controller, Get, Inject } from '@nestjs/common';
import { REFERENCE_REPOSITORY } from '../common/tokens';
import { ReferenceRepository } from '../domain/ports';

@Controller('api/v1')
export class ReferenceController {
  constructor(@Inject(REFERENCE_REPOSITORY) private readonly reference: ReferenceRepository) {}

  /** Справочники для форм клиента: виды, породы, окрасы. */
  @Get('reference') all() { return this.reference.all(); }

  @Get('health') health() { return { status: 'ok', time: new Date().toISOString() }; }
}
