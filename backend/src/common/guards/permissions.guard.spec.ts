import { ExecutionContext } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { PermissionsGuard } from './permissions.guard';
import { Permission, Role } from '../../shared/enums';
import { ErrorCodes } from '../../shared/errors';
import { getPermissionsForRole } from '../../shared/constants';

describe('PermissionsGuard', () => {
  let reflector: { getAllAndOverride: jest.Mock };
  let guard: PermissionsGuard;

  function makeContext(user?: Record<string, unknown>): ExecutionContext {
    return {
      getHandler: () => ({}),
      getClass: () => ({}),
      switchToHttp: () => ({
        getRequest: () => ({ user }),
      }),
    } as unknown as ExecutionContext;
  }

  beforeEach(() => {
    reflector = { getAllAndOverride: jest.fn() };
    guard = new PermissionsGuard(reflector as unknown as Reflector);
  });

  it('allows public routes', () => {
    reflector.getAllAndOverride.mockReturnValueOnce(true);
    expect(guard.canActivate(makeContext())).toBe(true);
  });

  it('allows routes with no @RequirePermissions metadata', () => {
    reflector.getAllAndOverride
      .mockReturnValueOnce(false)
      .mockReturnValueOnce(undefined);
    expect(guard.canActivate(makeContext({ userId: 'u1' }))).toBe(true);
  });

  it('rejects when role context is missing', () => {
    reflector.getAllAndOverride
      .mockReturnValueOnce(false)
      .mockReturnValueOnce([Permission.ORG_UPDATE_SETTINGS]);

    expect(() => guard.canActivate(makeContext({ userId: 'u1' }))).toThrow(
      expect.objectContaining({
        code: ErrorCodes.INSUFFICIENT_PERMISSION,
        statusCode: 403,
      }),
    );
  });

  it('denies member role for admin-only permission', () => {
    reflector.getAllAndOverride
      .mockReturnValueOnce(false)
      .mockReturnValueOnce([Permission.ORG_MANAGE_MEMBERS]);

    const user = {
      userId: 'u1',
      role: Role.MEMBER,
      permissions: getPermissionsForRole(Role.MEMBER),
    };

    expect(() => guard.canActivate(makeContext(user))).toThrow(
      expect.objectContaining({
        code: ErrorCodes.INSUFFICIENT_PERMISSION,
        statusCode: 403,
      }),
    );
  });

  it('allows admin role for admin permissions', () => {
    reflector.getAllAndOverride
      .mockReturnValueOnce(false)
      .mockReturnValueOnce([Permission.ORG_MANAGE_MEMBERS, Permission.ORG_MANAGE_SUBGROUPS]);

    const user = {
      userId: 'u1',
      role: Role.ADMIN,
      permissions: getPermissionsForRole(Role.ADMIN),
    };

    expect(guard.canActivate(makeContext(user))).toBe(true);
  });

  it('allows member role for project creation permission', () => {
    reflector.getAllAndOverride
      .mockReturnValueOnce(false)
      .mockReturnValueOnce([Permission.PROJECT_CREATE]);

    const user = {
      userId: 'u1',
      role: Role.MEMBER,
      permissions: getPermissionsForRole(Role.MEMBER),
    };

    expect(guard.canActivate(makeContext(user))).toBe(true);
  });
});
