import { Module, forwardRef } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { UsersModule } from '../users/users.module';
import { BillingModule } from '../billing/billing.module';
import { OrganizationsController } from './controllers/organizations.controller';
import { InvitationsController } from './controllers/invitations.controller';
import { OrganizationsService } from './services/organizations.service';
import { MembershipsService } from './services/memberships.service';
import { InvitesService } from './services/invites.service';
import { SubgroupsService } from './services/subgroups.service';
import { OrganizationsRepository } from './repositories/organizations.repository';
import { MembershipsRepository } from './repositories/memberships.repository';
import { InvitesRepository } from './repositories/invites.repository';
import { SubgroupsRepository } from './repositories/subgroups.repository';
import { MembershipListener } from './listeners/membership.listener';
import { Organization } from './entities/organization.entity';
import { Membership } from './entities/membership.entity';
import { Invite } from './entities/invite.entity';
import { OrganizationSubgroup } from './entities/organization-subgroup.entity';
import { MembershipSubgroup } from './entities/membership-subgroup.entity';

@Module({
  imports: [
    TypeOrmModule.forFeature([
      Organization,
      Membership,
      Invite,
      OrganizationSubgroup,
      MembershipSubgroup,
    ]),
    UsersModule,
    forwardRef(() => BillingModule),
  ],
  controllers: [OrganizationsController, InvitationsController],
  providers: [
    OrganizationsService,
    MembershipsService,
    InvitesService,
    SubgroupsService,
    OrganizationsRepository,
    MembershipsRepository,
    InvitesRepository,
    SubgroupsRepository,
    MembershipListener,
  ],
  exports: [OrganizationsService, MembershipsService, SubgroupsService],
})
export class OrganizationsModule {}
