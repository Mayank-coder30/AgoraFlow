import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  CreateDateColumn,
  UpdateDateColumn,
  ManyToOne,
  JoinColumn,
  Index,
} from 'typeorm';
import { Organization } from '../../organizations/entities/organization.entity';
import { OrganizationSubgroup } from '../../organizations/entities/organization-subgroup.entity';

export enum ChatRoomType {
  GROUP = 'group',
  SUBGROUP = 'subgroup',
}

@Entity('chat_rooms')
@Index(['organizationId', 'lastMessageAt'])
export class ChatRoom {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ name: 'organization_id', type: 'uuid' })
  organizationId: string;

  @ManyToOne(() => Organization, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'organization_id' })
  organization: Organization;

  @Column({ type: 'varchar', length: 20 })
  type: ChatRoomType;

  @Column({ name: 'subgroup_id', type: 'uuid', nullable: true })
  subgroupId: string | null;

  @ManyToOne(() => OrganizationSubgroup, { onDelete: 'CASCADE', nullable: true })
  @JoinColumn({ name: 'subgroup_id' })
  subgroup: OrganizationSubgroup | null;

  @Column({ name: 'last_message_at', type: 'timestamptz', nullable: true })
  lastMessageAt: Date | null;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt: Date;

  @UpdateDateColumn({ name: 'updated_at', type: 'timestamptz' })
  updatedAt: Date;
}
