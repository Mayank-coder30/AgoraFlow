import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
} from 'typeorm';
import { Organization } from '../../organizations/entities/organization.entity';
import { User } from '../../users/entities/user.entity';

@Entity('analytics_reports')
@Index(['organizationId', 'createdAt'])
export class AnalyticsReport {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ name: 'organization_id', type: 'uuid' })
  organizationId: string;

  @ManyToOne(() => Organization, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'organization_id' })
  organization: Organization;

  @Column({ name: 'generated_by', type: 'uuid' })
  generatedBy: string;

  @ManyToOne(() => User, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'generated_by' })
  generator: User;

  @Column({ name: 'window_days', type: 'int', default: 30 })
  windowDays: number;

  @Column({ type: 'jsonb' })
  report: {
    executiveSummary: string;
    overallHealth: 'strong' | 'steady' | 'needs_attention';
    highlights: string[];
    risksAndBottlenecks: string[];
    governanceHealth: string;
    recommendedActions: string[];
  };

  @Column({ type: 'varchar', length: 60 })
  model: string;

  @Column({ name: 'prompt_tokens', type: 'int', default: 0 })
  promptTokens: number;

  @Column({ name: 'completion_tokens', type: 'int', default: 0 })
  completionTokens: number;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt: Date;
}
