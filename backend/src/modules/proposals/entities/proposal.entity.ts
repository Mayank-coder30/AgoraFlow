import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  CreateDateColumn,
  UpdateDateColumn,
  DeleteDateColumn,
  ManyToOne,
  JoinColumn,
  Index,
} from 'typeorm';
import { Organization } from '../../organizations/entities/organization.entity';
import { OrganizationSubgroup } from '../../organizations/entities/organization-subgroup.entity';
import { User } from '../../users/entities/user.entity';
import {
  ProposalAiStatus,
  ProposalPriority,
  ProposalStage,
} from '../../../shared/enums';

@Entity('proposals')
@Index(['organizationId', 'stage', 'createdAt'])
@Index(['organizationId', 'creatorId', 'createdAt'])
@Index(['organizationId', 'subgroupId'])
export class Proposal {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ name: 'organization_id', type: 'uuid' })
  organizationId: string;

  @ManyToOne(() => Organization, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'organization_id' })
  organization: Organization;

  @Column({ name: 'subgroup_id', type: 'uuid', nullable: true })
  subgroupId: string | null;

  @ManyToOne(() => OrganizationSubgroup, { onDelete: 'SET NULL', nullable: true })
  @JoinColumn({ name: 'subgroup_id' })
  subgroup: OrganizationSubgroup | null;

  @Column({ name: 'creator_id', type: 'uuid' })
  creatorId: string;

  @ManyToOne(() => User)
  @JoinColumn({ name: 'creator_id' })
  creator: User;

  @Column({ length: 255 })
  title: string;

  @Column({ type: 'text' })
  description: string;

  @Column({ name: 'problem_statement', type: 'text', nullable: true })
  problemStatement: string | null;

  @Column({ name: 'expected_benefits', type: 'text', nullable: true })
  expectedBenefits: string | null;

  @Column({
    name: 'priority_level',
    type: 'varchar',
    length: 20,
    default: ProposalPriority.MEDIUM,
  })
  priorityLevel: ProposalPriority;

  @Column({ name: 'estimated_cost', type: 'varchar', length: 120, nullable: true })
  estimatedCost: string | null;

  @Column({ name: 'estimated_impact', type: 'varchar', length: 255, nullable: true })
  estimatedImpact: string | null;

  @Column({
    type: 'varchar',
    length: 30,
    default: ProposalStage.SUBMITTED,
  })
  stage: ProposalStage;

  @Column({ name: 'voting_starts_at', type: 'timestamptz', nullable: true })
  votingStartsAt: Date | null;

  @Column({ name: 'voting_ends_at', type: 'timestamptz', nullable: true })
  votingEndsAt: Date | null;

  @Column({ name: 'quorum_percentage', type: 'int', nullable: true })
  quorumPercentage: number | null;

  @Column({ name: 'approval_threshold', type: 'int', nullable: true })
  approvalThreshold: number | null;

  @Column({ name: 'decision_notes', type: 'text', nullable: true })
  decisionNotes: string | null;

  @Column({ name: 'decided_by', type: 'uuid', nullable: true })
  decidedBy: string | null;

  @ManyToOne(() => User, { onDelete: 'SET NULL', nullable: true })
  @JoinColumn({ name: 'decided_by' })
  decider: User | null;

  @Column({ name: 'decided_at', type: 'timestamptz', nullable: true })
  decidedAt: Date | null;

  @Column({ name: 'ai_summary', type: 'text', nullable: true })
  aiSummary: string | null;

  @Column({ name: 'ai_category', type: 'varchar', length: 80, nullable: true })
  aiCategory: string | null;

  @Column({
    name: 'ai_status',
    type: 'varchar',
    length: 20,
    default: ProposalAiStatus.PENDING,
  })
  aiStatus: ProposalAiStatus;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt: Date;

  @UpdateDateColumn({ name: 'updated_at', type: 'timestamptz' })
  updatedAt: Date;

  @DeleteDateColumn({ name: 'deleted_at', type: 'timestamptz' })
  deletedAt: Date | null;
}
