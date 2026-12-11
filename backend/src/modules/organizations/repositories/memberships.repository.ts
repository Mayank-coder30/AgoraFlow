import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Membership } from '../entities/membership.entity';

@Injectable()
export class MembershipsRepository {
  constructor(
    @InjectRepository(Membership)
    private readonly repo: Repository<Membership>,
  ) {}

  async create(data: {
    userId: string;
    organizationId: string;
    role: string;
  }): Promise<Membership> {
    const membership = this.repo.create(data);
    return this.repo.save(membership);
  }

  async findByUserAndOrg(
    userId: string,
    organizationId: string,
  ): Promise<Membership | null> {
    return this.repo.findOne({ where: { userId, organizationId } });
  }

  async findByIdAndOrg(
    id: string,
    organizationId: string,
  ): Promise<Membership | null> {
    return this.repo.findOne({ where: { id, organizationId } });
  }

  async countAdmins(organizationId: string): Promise<number> {
    return this.repo.count({
      where: { organizationId, role: 'admin' },
    });
  }

  async countMembers(organizationId: string): Promise<number> {
    return this.repo.count({
      where: { organizationId },
    });
  }

  async updateRole(
    id: string,
    organizationId: string,
    role: string,
  ): Promise<void> {
    await this.repo.update({ id, organizationId }, { role });
  }

  async deleteByIdAndOrg(id: string, organizationId: string): Promise<void> {
    await this.repo.delete({ id, organizationId });
  }

  async findByUserId(userId: string): Promise<Membership[]> {
    return this.repo.find({
      where: { userId },
      relations: ['organization'],
    });
  }

  async findByOrgId(organizationId: string): Promise<Membership[]> {
    return this.repo
      .createQueryBuilder('membership')
      .leftJoin('membership.user', 'user')
      .addSelect([
        'user.id',
        'user.email',
        'user.firstName',
        'user.lastName',
        'user.status',
      ])
      .where('membership.organizationId = :organizationId', {
        organizationId,
      })
      .getMany();
  }

  async countByOrganizationIds(orgIds: string[]): Promise<Map<string, number>> {
    const result = new Map<string, number>();
    if (orgIds.length === 0) return result;
    const rows = await this.repo
      .createQueryBuilder('m')
      .select('m.organizationId', 'organizationId')
      .addSelect('COUNT(m.id)', 'count')
      .where('m.organizationId IN (:...orgIds)', { orgIds })
      .groupBy('m.organizationId')
      .getRawMany<{ organizationId: string; count: string }>();
    for (const row of rows) {
      result.set(row.organizationId, Number(row.count));
    }
    return result;
  }

  async findUserIdsByOrg(organizationId: string): Promise<string[]> {
    const rows = await this.repo
      .createQueryBuilder('m')
      .select('DISTINCT m.userId', 'userId')
      .where('m.organizationId = :organizationId', { organizationId })
      .getRawMany<{ userId: string }>();
    return rows.map((r) => r.userId);
  }
}
