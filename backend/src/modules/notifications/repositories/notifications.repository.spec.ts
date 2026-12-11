import { NotificationsRepository } from './notifications.repository';

describe('NotificationsRepository', () => {
  it('queries actor with safe field projection and avoids passwordHash', async () => {
    const qb = {
      leftJoin: jest.fn().mockReturnThis(),
      addSelect: jest.fn().mockReturnThis(),
      where: jest.fn().mockReturnThis(),
      orderBy: jest.fn().mockReturnThis(),
      skip: jest.fn().mockReturnThis(),
      take: jest.fn().mockReturnThis(),
      getManyAndCount: jest.fn().mockResolvedValue([[], 0]),
    };
    const repoMock = {
      createQueryBuilder: jest.fn().mockReturnValue(qb),
    };

    const repository = new NotificationsRepository(repoMock as any);
    await repository.findByUser('user-1', 1, 20);

    expect(qb.leftJoin).toHaveBeenCalledWith('notification.actor', 'actor');
    expect(qb.addSelect).toHaveBeenCalledWith([
      'actor.id',
      'actor.firstName',
      'actor.lastName',
    ]);
    expect(qb.getManyAndCount).toHaveBeenCalled();
  });
});
