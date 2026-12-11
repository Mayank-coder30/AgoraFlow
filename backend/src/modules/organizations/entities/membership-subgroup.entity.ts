import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  CreateDateColumn,
  ManyToOne,
  JoinColumn,
  Unique,
  Index,
} from 'typeorm';
import { Membership } from './membership.entity';
import { OrganizationSubgroup } from './organization-subgroup.entity';
import { Organization } from './organization.entity';

@Entity('membership_subgroups')
@Unique(['membershipId', 'subgroupId'])
@Index(['organizationId', 'subgroupId'])
export class MembershipSubgroup {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ name: 'membership_id', type: 'uuid' })
  membershipId: string;

  @ManyToOne(() => Membership, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'membership_id' })
  membership: Membership;

  @Column({ name: 'subgroup_id', type: 'uuid' })
  subgroupId: string;

  @ManyToOne(() => OrganizationSubgroup, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'subgroup_id' })
  subgroup: OrganizationSubgroup;

  @Column({ name: 'organization_id', type: 'uuid' })
  organizationId: string;

  @ManyToOne(() => Organization, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'organization_id' })
  organization: Organization;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt: Date;
}
