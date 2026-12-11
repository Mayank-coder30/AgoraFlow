import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Attachment } from '../entities/attachment.entity';

@Injectable()
export class AttachmentsRepository {
  constructor(
    @InjectRepository(Attachment)
    private readonly repo: Repository<Attachment>,
  ) {}

  async create(data: Partial<Attachment>): Promise<Attachment> {
    const entity = this.repo.create(data);
    return this.repo.save(entity);
  }

  async findByEntity(
    organizationId: string,
    entityType: 'proposal' | 'task',
    entityId: string,
  ): Promise<Attachment[]> {
    return this.repo
      .createQueryBuilder('att')
      .leftJoin('att.uploader', 'uploader')
      .addSelect(['uploader.id', 'uploader.firstName', 'uploader.lastName', 'uploader.email'])
      .where('att.organizationId = :organizationId', { organizationId })
      .andWhere('att.entityType = :entityType', { entityType })
      .andWhere('att.entityId = :entityId', { entityId })
      .orderBy('att.createdAt', 'DESC')
      .getMany();
  }

  async findByIdAndOrg(
    id: string,
    organizationId: string,
  ): Promise<Attachment | null> {
    return this.repo.findOne({ where: { id, organizationId } });
  }

  async softDelete(id: string): Promise<void> {
    await this.repo.softDelete(id);
  }
}
