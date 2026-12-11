import { Controller, Get, Post, Body, Query } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { BillingService } from '../services/billing.service';
import { SubscriptionService } from '../services/subscription.service';
import { UsageService } from '../services/usage.service';
import { PlanRepository } from '../repositories/plan.repository';
import { CreateCheckoutSessionDto } from '../dto';
import { PaginationDto } from '../../../shared/dto/pagination.dto';
import { CurrentUser } from '../../../common/decorators/current-user.decorator';
import { OrgScoped } from '../../../common/decorators/org-scoped.decorator';
import { Roles } from '../../../common/decorators/roles.decorator';
import { RequirePermissions } from '../../../common/decorators/permissions.decorator';
import { RequestContext } from '../../../shared/interfaces';
import { Permission, Role } from '../../../shared/enums';

@Controller('billing')
export class BillingController {
  constructor(
    private readonly billingService: BillingService,
    private readonly subscriptionService: SubscriptionService,
    private readonly usageService: UsageService,
    private readonly planRepository: PlanRepository,
    private readonly configService: ConfigService,
  ) {}

  @OrgScoped()
  @Get('plans')
  async listPlans() {
    return this.planRepository.findAll();
  }

  @OrgScoped()
  @RequirePermissions(Permission.BILLING_VIEW)
  @Get('subscription')
  async getSubscription(@CurrentUser() user: RequestContext) {
    const sub = await this.billingService.getOrInitializeSubscription(
      user.organizationId!,
    );
    return {
      ...sub,
      stripeConfigured: this.billingService.isStripeConfigured(),
    };
  }

  @OrgScoped()
  @RequirePermissions(Permission.BILLING_VIEW)
  @Get('invoices')
  async listInvoices(
    @CurrentUser() user: RequestContext,
    @Query() query: PaginationDto,
  ) {
    return this.billingService.getInvoices(
      user.organizationId!,
      query.page ?? 1,
      query.limit ?? 20,
    );
  }

  @OrgScoped()
  @Roles(Role.ADMIN)
  @RequirePermissions(Permission.BILLING_MANAGE)
  @Post('reconcile')
  async reconcileUsage(@CurrentUser() user: RequestContext) {
    await this.usageService.reconcile(user.organizationId!);
    await this.subscriptionService.invalidateEntitlements(user.organizationId!);
    return this.usageService.getOrCreateUsage(user.organizationId!);
  }

  @OrgScoped()
  @RequirePermissions(Permission.BILLING_VIEW)
  @Get('entitlements')
  async getEntitlements(@CurrentUser() user: RequestContext) {
    await this.billingService.getOrInitializeSubscription(user.organizationId!);
    return this.subscriptionService.getEntitlements(user.organizationId!);
  }

  @OrgScoped()
  @RequirePermissions(Permission.BILLING_VIEW)
  @Get('usage')
  async getUsage(@CurrentUser() user: RequestContext) {
    return this.usageService.getOrCreateUsage(user.organizationId!);
  }

  @OrgScoped()
  @Roles(Role.ADMIN)
  @RequirePermissions(Permission.BILLING_MANAGE)
  @Post('checkout-session')
  async createCheckoutSession(
    @CurrentUser() user: RequestContext,
    @Body() dto: CreateCheckoutSessionDto,
  ) {
    return this.billingService.createCheckoutSession(
      user.organizationId!,
      dto.planId,
    );
  }

  @OrgScoped()
  @Roles(Role.ADMIN)
  @RequirePermissions(Permission.BILLING_MANAGE)
  @Post('portal-session')
  async createPortalSession(@CurrentUser() user: RequestContext) {
    const frontendUrl = this.configService.get<string>(
      'billing.frontendUrl',
      'http://localhost:3001',
    );
    return this.billingService.createPortalSession(
      user.organizationId!,
      `${frontendUrl}/billing`,
    );
  }
}
