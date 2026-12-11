import { Injectable, CanActivate, ExecutionContext } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { Permission } from '../../shared/enums';
import { getPermissionsForRole } from '../../shared/constants';
import { PERMISSIONS_KEY } from '../decorators/permissions.decorator';
import { IS_PUBLIC_KEY } from '../decorators/public.decorator';
import { AppError } from '../../shared/errors/app-error';
import { ErrorCodes } from '../../shared/errors/error-codes';

@Injectable()
export class PermissionsGuard implements CanActivate {
  constructor(private readonly reflector: Reflector) {}

  canActivate(context: ExecutionContext): boolean {
    const isPublic = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (isPublic) return true;

    const requiredPermissions = this.reflector.getAllAndOverride<Permission[]>(
      PERMISSIONS_KEY,
      [context.getHandler(), context.getClass()],
    );
    if (!requiredPermissions?.length) {
      return true;
    }

    const { user } = context.switchToHttp().getRequest();
    if (!user?.role) {
      throw new AppError(
        ErrorCodes.INSUFFICIENT_PERMISSION,
        'Organization role context not available. Ensure this route is marked @OrgScoped().',
        403,
      );
    }

    const userPermissions: Permission[] =
      Array.isArray(user.permissions) && user.permissions.length > 0
        ? user.permissions
        : getPermissionsForRole(user.role);

    const hasAll = requiredPermissions.every((perm) =>
      userPermissions.includes(perm),
    );

    if (!hasAll) {
      throw new AppError(
        ErrorCodes.INSUFFICIENT_PERMISSION,
        'Insufficient permissions for this action',
        403,
      );
    }

    return true;
  }
}
