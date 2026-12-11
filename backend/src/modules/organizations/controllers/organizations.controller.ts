import {
  Controller,
  Post,
  Get,
  Patch,
  Delete,
  Body,
  Param,
  ParseUUIDPipe,
} from '@nestjs/common';
import { OrganizationsService } from '../services/organizations.service';
import { InvitesService } from '../services/invites.service';
import { MembershipsService } from '../services/memberships.service';
import { SubgroupsService } from '../services/subgroups.service';
import {
  CreateOrganizationDto,
  CreateInviteDto,
  SwitchOrganizationDto,
  UpdateOrgSettingsDto,
  UpdateMemberRoleDto,
  CreateShareInviteDto,
  CreateSubgroupDto,
  UpdateSubgroupDto,
  AssignMemberSubgroupsDto,
} from '../dto';
import { CurrentUser } from '../../../common/decorators/current-user.decorator';
import { OrgScoped } from '../../../common/decorators/org-scoped.decorator';
import { Roles } from '../../../common/decorators/roles.decorator';
import { RequirePermissions } from '../../../common/decorators/permissions.decorator';
import { RequireLimit } from '../../billing/decorators/require-limit.decorator';
import { RequestContext } from '../../../shared/interfaces';
import { Permission, Role } from '../../../shared/enums';

@Controller('organizations')
export class OrganizationsController {
  constructor(
    private readonly organizationsService: OrganizationsService,
    private readonly invitesService: InvitesService,
    private readonly membershipsService: MembershipsService,
    private readonly subgroupsService: SubgroupsService,
  ) {}

  @Post()
  async create(
    @CurrentUser() user: RequestContext,
    @Body() dto: CreateOrganizationDto,
  ) {
    return this.organizationsService.createOrganization(user.userId, dto);
  }

  @Get()
  async listMyOrgs(@CurrentUser() user: RequestContext) {
    return this.organizationsService.listUserOrganizations(user.userId);
  }

  @Post('switch')
  async switchOrg(
    @CurrentUser() user: RequestContext,
    @Body() dto: SwitchOrganizationDto,
  ) {
    return this.organizationsService.switchOrganization(
      user.userId,
      dto.organizationId,
    );
  }

  @OrgScoped()
  @RequirePermissions(Permission.ORG_READ)
  @Get('current')
  async getCurrent(@CurrentUser() user: RequestContext) {
    return this.organizationsService.findById(user.organizationId!);
  }

  @OrgScoped()
  @RequirePermissions(Permission.ORG_READ)
  @Get('my-permissions')
  async getMyPermissions(@CurrentUser() user: RequestContext) {
    return {
      organizationId: user.organizationId,
      role: user.role,
      permissions: user.permissions ?? [],
    };
  }

  @OrgScoped()
  @Roles(Role.ADMIN)
  @RequirePermissions(Permission.ORG_UPDATE_SETTINGS)
  @Patch('current/settings')
  async updateSettings(
    @CurrentUser() user: RequestContext,
    @Body() dto: UpdateOrgSettingsDto,
  ) {
    return this.organizationsService.updateSettings(
      user.organizationId!,
      user.userId,
      dto,
    );
  }

  @OrgScoped()
  @RequirePermissions(Permission.ORG_READ)
  @Get('members')
  async listMembers(@CurrentUser() user: RequestContext) {
    return this.membershipsService.listOrgMembers(user.organizationId!);
  }

  @OrgScoped()
  @Roles(Role.ADMIN)
  @RequirePermissions(Permission.ORG_MANAGE_MEMBERS)
  @Patch('members/:memberId/role')
  async updateMemberRole(
    @CurrentUser() user: RequestContext,
    @Param('memberId', ParseUUIDPipe) memberId: string,
    @Body() dto: UpdateMemberRoleDto,
  ) {
    return this.membershipsService.updateMemberRole(
      user.organizationId!,
      memberId,
      user.userId,
      dto.role,
    );
  }

  @OrgScoped()
  @RequirePermissions(Permission.ORG_READ)
  @Delete('members/:memberId')
  async removeMember(
    @CurrentUser() user: RequestContext,
    @Param('memberId', ParseUUIDPipe) memberId: string,
  ) {
    return this.membershipsService.removeMember(
      user.organizationId!,
      memberId,
      user.userId,
      user.role!,
    );
  }

  @OrgScoped()
  @Roles(Role.ADMIN)
  @RequirePermissions(Permission.ORG_MANAGE_SUBGROUPS)
  @Patch('members/:memberId/subgroups')
  async assignMemberSubgroups(
    @CurrentUser() user: RequestContext,
    @Param('memberId', ParseUUIDPipe) memberId: string,
    @Body() dto: AssignMemberSubgroupsDto,
  ) {
    return this.subgroupsService.assignMemberSubgroups(
      user.organizationId!,
      memberId,
      user.userId,
      dto.subgroupIds,
    );
  }

  @OrgScoped()
  @RequirePermissions(Permission.ORG_VIEW_INVITES)
  @Get('invites')
  async listInvites(@CurrentUser() user: RequestContext) {
    return this.invitesService.listPendingInvites(user.organizationId!);
  }

  @OrgScoped()
  @Roles(Role.ADMIN)
  @RequirePermissions(Permission.ORG_INVITE_MEMBERS)
  @RequireLimit('members')
  @Post('invites')
  async createInvite(
    @CurrentUser() user: RequestContext,
    @Body() dto: CreateInviteDto,
  ) {
    return this.invitesService.createInvite(user, dto);
  }

  @OrgScoped()
  @Roles(Role.ADMIN)
  @RequirePermissions(Permission.ORG_INVITE_MEMBERS)
  @RequireLimit('members')
  @Post('invites/share-link')
  async createShareLink(
    @CurrentUser() user: RequestContext,
    @Body() dto: CreateShareInviteDto,
  ) {
    return this.invitesService.createShareLink(user, dto);
  }

  @OrgScoped()
  @Roles(Role.ADMIN)
  @RequirePermissions(Permission.ORG_INVITE_MEMBERS)
  @Post('invites/:inviteId/resend')
  async resendInvite(
    @CurrentUser() user: RequestContext,
    @Param('inviteId', ParseUUIDPipe) inviteId: string,
  ) {
    return this.invitesService.resendInvite(user, inviteId);
  }

  @OrgScoped()
  @Roles(Role.ADMIN)
  @RequirePermissions(Permission.ORG_INVITE_MEMBERS)
  @Delete('invites/:inviteId')
  async revokeInvite(
    @CurrentUser() user: RequestContext,
    @Param('inviteId', ParseUUIDPipe) inviteId: string,
  ) {
    return this.invitesService.revokeInvite(user, inviteId);
  }

  @OrgScoped()
  @RequirePermissions(Permission.ORG_READ)
  @Get('subgroups')
  async listSubgroups(@CurrentUser() user: RequestContext) {
    return this.subgroupsService.list(user.organizationId!);
  }

  @OrgScoped()
  @Roles(Role.ADMIN)
  @RequirePermissions(Permission.ORG_MANAGE_SUBGROUPS)
  @Post('subgroups')
  async createSubgroup(
    @CurrentUser() user: RequestContext,
    @Body() dto: CreateSubgroupDto,
  ) {
    return this.subgroupsService.create(
      user.organizationId!,
      user.userId,
      dto,
    );
  }

  @OrgScoped()
  @Roles(Role.ADMIN)
  @RequirePermissions(Permission.ORG_MANAGE_SUBGROUPS)
  @Patch('subgroups/:subgroupId')
  async updateSubgroup(
    @CurrentUser() user: RequestContext,
    @Param('subgroupId', ParseUUIDPipe) subgroupId: string,
    @Body() dto: UpdateSubgroupDto,
  ) {
    return this.subgroupsService.update(
      subgroupId,
      user.organizationId!,
      user.userId,
      dto,
    );
  }

  @OrgScoped()
  @Roles(Role.ADMIN)
  @RequirePermissions(Permission.ORG_MANAGE_SUBGROUPS)
  @Delete('subgroups/:subgroupId')
  async removeSubgroup(
    @CurrentUser() user: RequestContext,
    @Param('subgroupId', ParseUUIDPipe) subgroupId: string,
  ) {
    return this.subgroupsService.remove(
      subgroupId,
      user.organizationId!,
      user.userId,
    );
  }
}
