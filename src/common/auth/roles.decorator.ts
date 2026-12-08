import { SetMetadata } from '@nestjs/common';
import { Role } from '../../domain/models';

export const ROLES_KEY = 'roles';
/** Ограничивает доступ к методу контроллера перечисленными ролями. */
export const Roles = (...roles: Role[]) => SetMetadata(ROLES_KEY, roles);
