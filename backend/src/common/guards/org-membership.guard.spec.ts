import { ExecutionContext } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { OrgMembershipGuard } from './org-membership.guard';
import { ErrorCodes } from '../../shared/errors';

describe('OrgMembershipGuard', () => {
  const ORG_UUID = '11111111-1111-4111-8111-111111111111';
  const USER_UUID = '22222222-2222-4222-8222-222222222222';

  let reflector: { getAllAndOverride: jest.Mock };
  let membershipsService: { getMembership: jest.Mock };
  let usersService: { findById: jest.Mock };
  let cacheService: { get: jest.Mock; set: jest.Mock };
  let guard: OrgMembershipGuard;

  function makeContext(
    headers: Record<string, string> = {},
    user: Record<string, unknown> | undefined = { userId: USER_UUID },
  ): { ctx: ExecutionContext; req: any } {
    const req: any = { headers, user };
    const ctx = {
      getHandler: () => ({}),
      getClass: () => ({}),
      switchToHttp: () => ({
        getRequest: () => req,
      }),
    } as unknown as ExecutionContext;
    return { ctx, req };
  }

  beforeEach(() => {
    reflector = { getAllAndOverride: jest.fn() };
    membershipsService = { getMembership: jest.fn() };
    usersService = { findById: jest.fn() };
    cacheService = { get: jest.fn(), set: jest.fn() };
    guard = new OrgMembershipGuard(
      reflector as unknown as Reflector,
      membershipsService as any,
      usersService as any,
      cacheService as any,
    );
  });

  it('allows public routes immediately', async () => {
    reflector.getAllAndOverride.mockReturnValueOnce(true);
    const { ctx } = makeContext();
    await expect(guard.canActivate(ctx)).resolves.toBe(true);
  });

  it('allows non-org-scoped routes immediately', async () => {
    reflector.getAllAndOverride
      .mockReturnValueOnce(false)
      .mockReturnValueOnce(false);
    const { ctx } = makeContext();
    await expect(guard.canActivate(ctx)).resolves.toBe(true);
  });

  it('rejects malformed x-organization-id header before querying DB', async () => {
    reflector.getAllAndOverride
      .mockReturnValueOnce(false)
      .mockReturnValueOnce(true);
    const { ctx } = makeContext({ 'x-organization-id': 'not-a-uuid' });

    await expect(guard.canActivate(ctx)).rejects.toMatchObject({
      code: ErrorCodes.VALIDATION_ERROR,
      statusCode: 400,
    });
    expect(cacheService.get).not.toHaveBeenCalled();
    expect(membershipsService.getMembership).not.toHaveBeenCalled();
  });

  it('attaches organizationId and role when membership exists in DB', async () => {
    reflector.getAllAndOverride
      .mockReturnValueOnce(false)
      .mockReturnValueOnce(true);
    cacheService.get.mockResolvedValue(null);
    membershipsService.getMembership.mockResolvedValue({ role: 'admin' });
    const { ctx, req } = makeContext({ 'x-organization-id': ORG_UUID });

    await expect(guard.canActivate(ctx)).resolves.toBe(true);
    expect(req.user.organizationId).toBe(ORG_UUID);
    expect(req.user.role).toBe('admin');
    expect(cacheService.set).toHaveBeenCalled();
  });

  it('throws 403 NOT_A_MEMBER when user has no membership', async () => {
    reflector.getAllAndOverride
      .mockReturnValueOnce(false)
      .mockReturnValueOnce(true);
    cacheService.get.mockResolvedValue(null);
    membershipsService.getMembership.mockResolvedValue(null);
    const { ctx } = makeContext({ 'x-organization-id': ORG_UUID });

    await expect(guard.canActivate(ctx)).rejects.toMatchObject({
      code: ErrorCodes.NOT_A_MEMBER,
      statusCode: 403,
    });
  });
});
