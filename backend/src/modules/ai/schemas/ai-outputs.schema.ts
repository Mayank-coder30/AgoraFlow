import { z } from 'zod';
import { PROPOSAL_CATEGORIES } from '../../../shared/enums';

export const ProposalSummaryCategorySchema = z.object({
  summary: z.string().trim().min(20).max(600),
  category: z.enum(PROPOSAL_CATEGORIES),
});

export type ProposalSummaryCategoryOutput = z.infer<
  typeof ProposalSummaryCategorySchema
>;

export const CommentSentimentSchema = z.object({
  sentiment: z.enum(['positive', 'negative', 'neutral']),
  confidence: z.number().min(0).max(1).optional(),
});

export type CommentSentimentOutput = z.infer<typeof CommentSentimentSchema>;

export const ReadinessBriefSchema = z.object({
  executiveSummary: z.string().trim().min(20).max(1000),
  keyArgumentsFor: z.array(z.string().trim().min(3).max(240)).max(5),
  keyConcerns: z.array(z.string().trim().min(3).max(240)).max(5),
  openQuestions: z.array(z.string().trim().min(3).max(240)).max(5),
  riskLevel: z.enum(['low', 'medium', 'high']),
});

export type ReadinessBriefOutput = z.infer<typeof ReadinessBriefSchema>;

export const ProjectBreakdownSchema = z.object({
  projectName: z.string().trim().min(3).max(120),
  projectDescription: z.string().trim().min(10).max(1500),
  suggestedTasks: z
    .array(
      z.object({
        title: z.string().trim().min(3).max(160),
        description: z.string().trim().max(1000),
        priority: z.enum(['low', 'medium', 'high', 'urgent']),
        estimatedDaysFromStart: z.number().int().min(1).max(365).optional(),
      }),
    )
    .min(1)
    .max(20),
});

export type ProjectBreakdownOutput = z.infer<typeof ProjectBreakdownSchema>;

export const ExecutiveAnalyticsReportSchema = z.object({
  executiveSummary: z.string().trim().min(20).max(1200),
  overallHealth: z.enum(['strong', 'steady', 'needs_attention']),
  highlights: z.array(z.string().trim().min(3).max(260)).max(5),
  risksAndBottlenecks: z.array(z.string().trim().min(3).max(260)).max(5),
  governanceHealth: z.string().trim().min(10).max(600),
  recommendedActions: z.array(z.string().trim().min(3).max(260)).min(1).max(5),
});

export type ExecutiveAnalyticsReportOutput = z.infer<
  typeof ExecutiveAnalyticsReportSchema
>;
