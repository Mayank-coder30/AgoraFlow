import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { DataSource, In, Repository } from 'typeorm';
import { OrganizationSubgroup } from '../entities/organization-subgroup.entity';
import { MembershipSubgroup } from '../entities/membership-subgroup.entity';

@Injectable()
export class SubgroupsRepository {
  constructor(
    @InjectRepository(OrganizationSubgroup)
    private readonly subgroupRepo: Repository<OrganizationSubgroup>,
    @InjectRepository(MembershipSubgroup)
    private readonly memberSubgroupRepo: Repository<MembershipSubgroup>,
    private readonly dataSource: DataSource,
  ) {}

  async findByOrg(organizationId: string): Promise<OrganizationSubgroup[]> {
    return this.subgroupRepo.find({
      where: { organizationId },
      order: { name: 'ASC' },
    });
  }

  async findByIdAndOrg(
    id: string,
    organizationId: string,
  ): Promise<OrganizationSubgroup | null> {
    return this.subgroupRepo.findOne({ where: { id, organizationId } });
  }

  async findByIdsAndOrg(
    ids: string[],
    organizationId: string,
  ): Promise<OrganizationSubgroup[]> {
    if (ids.length === 0) return [];
    return this.subgroupRepo.find({
      where: { id: In(ids), organizationId },
    });
  }

  async findByNameAndOrg(
    name: string,
    organizationId: string,
  ): Promise<OrganizationSubgroup | null> {
    return this.subgroupRepo
      .createQueryBuilder('s')
      .where('s.organizationId = :organizationId', { organizationId })
      .andWhere('LOWER(s.name) = LOWER(:name)', { name })
      .getOne();
  }

  async create(data: {
    organizationId: string;
    name: string;
    description?: string | null;
    createdBy: string;
  }): Promise<OrganizationSubgroup> {
    const subgroup = this.subgroupRepo.create(data);
    return this.subgroupRepo.save(subgroup);
  }

  async update(
    id: string,
    organizationId: string,
    patch: { name?: string; description?: string | null },
  ): Promise<void> {
    await this.subgroupRepo.update({ id, organizationId }, patch);
  }

  async delete(id: string, organizationId: string): Promise<void> {
    await this.subgroupRepo.delete({ id, organizationId });
  }

  async findMemberSubgroupsByOrg(
    organizationId: string,
  ): Promise<MembershipSubgroup[]> {
    return this.memberSubgroupRepo.find({
      where: { organizationId },
      relations: ['subgroup'],
    });
  }

  async findMemberSubgroups(
    membershipId: string,
    organizationId: string,
  ): Promise<OrganizationSubgroup[]> {
    const rows = await this.memberSubgroupRepo.find({
      where: { membershipId, organizationId },
      relations: ['subgroup'],
    });
    return rows.map((r) => r.subgroup).filter(Boolean);
  }

  async findMemberSubgroupIds(
    membershipId: string,
    organizationId: string,
  ): Promise<string[]> {
    const rows = await this.memberSubgroupRepo.find({
      where: { membershipId, organizationId },
      select: ['subgroupId'],
    });
    return rows.map((r) => r.subgroupId);
  }

  async findUserIdsBySubgroup(
    organizationId: string,
    subgroupId: string,
  ): Promise<string[]> {
    const rows = await this.memberSubgroupRepo
      .createQueryBuilder('ms')
      .innerJoin('ms.membership', 'm')
      .select('DISTINCT m.userId', 'userId')
      .where('ms.organizationId = :organizationId', { organizationId })
      .andWhere('ms.subgroupId = :subgroupId', { subgroupId })
      .getRawMany<{ userId: string }>();
    return rows.map((r) => r.userId);
  }

  async replaceMembershipSubgroups(
    membershipId: string,
    organizationId: string,
    subgroupIds: string[],
  ): Promise<void> {
    await this.dataSource.transaction(async (manager) => {
      await manager.delete(MembershipSubgroup, {
        membershipId,
        organizationId,
      });

      if (subgroupIds.length > 0) {
        const rows = subgroupIds.map((subgroupId) =>
          manager.create(MembershipSubgroup, {
            membershipId,
            subgroupId,
            organizationId,
          }),
        );
        await manager.save(MembershipSubgroup, rows);
      }
    });
  }

  async findUserSubgroupsAcrossOrgs(
    userId: string,
  ): Promise<
    {
      id: string;
      organizationId: string;
      organizationName: string;
      name: string;
    }[]
  > {
    return this.memberSubgroupRepo
      .createQueryBuilder('ms')
      .innerJoin('ms.membership', 'm', 'm.userId = :userId', { userId })
      .innerJoin('ms.subgroup', 's')
      .innerJoin('ms.organization', 'o')
      .select('s.id', 'id')
      .addSelect('s.organizationId', 'organizationId')
      .addSelect('o.name', 'organizationName')
      .addSelect('s.name', 'name')
      .orderBy('s.name', 'ASC')
      .getRawMany();
  }

  async countMembersBySubgroupIds(
    subgroupIds: string[],
  ): Promise<Map<string, number>> {
    const result = new Map<string, number>();
    if (subgroupIds.length === 0) return result;
    const rows = await this.memberSubgroupRepo
      .createQueryBuilder('ms')
      .select('ms.subgroupId', 'subgroupId')
      .addSelect('COUNT(DISTINCT ms.membershipId)', 'count')
      .where('ms.subgroupId IN (:...subgroupIds)', { subgroupIds })
      .groupBy('ms.subgroupId')
      .getRawMany<{ subgroupId: string; count: string }>();
    for (const r of rows) {
      result.set(r.subgroupId, Number(r.count));
    }
    return result;
  }
}
