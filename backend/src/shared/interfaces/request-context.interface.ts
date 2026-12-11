import { Permission } from '../enums';

export interface RequestContext {
  userId: string;
  organizationId?: string;
  role?: string;
  permissions?: Permission[];
}
