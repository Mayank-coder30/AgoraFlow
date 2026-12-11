import { Controller, Get, Post, Query, UseGuards } from '@nestjs/common';
import { AnalyticsService } from '../services/analytics.service';
import { AnalyticsQueryDto } from '../dto/analytics-query.dto';
import { CurrentUser } from '../../../common/decorators/current-user.decorator';
import { OrgScoped } from '../../../common/decorators/org-scoped.decorator';
import { Roles } from '../../../common/decorators/roles.decorator';
import { RequirePermissions } from '../../../common/decorators/permissions.decorator';
import { RequirePlan } from '../../billing/decorators/require-plan.decorator';
import { PlanGuard } from '../../billing/guards/plan.guard';
import { Permission, Role } from '../../../shared/enums';
import { RequestContext } from '../../../shared/interfaces';

@Controller('analytics')
export class AnalyticsController {
  constructor(private readonly analyticsService: AnalyticsService) {}

  @OrgScoped()
  @RequirePermissions(Permission.ACTIVITY_VIEW)
  @Get('overview')
  async getOverview(
    @CurrentUser() user: RequestContext,
    @Query() query: AnalyticsQueryDto,
  ) {
    return this.analyticsService.getOverview(
      user.organizationId!,
      query.days ?? 14,
    );
  }

  @OrgScoped()
  @RequirePermissions(Permission.ACTIVITY_VIEW)
  @Get('projects')
  async getProjectAnalytics(@CurrentUser() user: RequestContext) {
    return this.analyticsService.getProjectAnalytics(user.organizationId!);
  }

  @OrgScoped()
  @RequirePermissions(Permission.ACTIVITY_VIEW)
  @Get('governance')
  async getGovernanceAnalytics(
    @CurrentUser() user: RequestContext,
    @Query() query: AnalyticsQueryDto,
  ) {
    return this.analyticsService.getGovernanceAnalytics(
      user.organizationId!,
      user.userId,
      user.role!,
      query.days ?? 90,
    );
  }

  @OrgScoped()
  @RequirePermissions(Permission.ACTIVITY_VIEW)
  @Get('ai-report')
  async getLatestAiReport(@CurrentUser() user: RequestContext) {
    return this.analyticsService.getLatestAiReport(user.organizationId!);
  }

  @OrgScoped()
  @UseGuards(PlanGuard)
  @RequirePlan('ai_analysis')
  @Roles(Role.ADMIN)
  @RequirePermissions(Permission.AI_TRIGGER)
  @Post('ai-report')
  async generateAiReport(
    @CurrentUser() user: RequestContext,
    @Query() query: AnalyticsQueryDto,
  ) {
    return this.analyticsService.generateAiReport(
      user.organizationId!,
      user.userId,
      user.role!,
      query.days ?? 30,
    );
  }
}
