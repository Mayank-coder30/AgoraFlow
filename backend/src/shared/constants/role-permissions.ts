import { Permission } from '../enums/permission.enum';
import { Role } from '../enums/role.enum';

export const ROLE_PERMISSIONS: Record<Role, readonly Permission[]> = {
  [Role.ADMIN]: Object.values(Permission),
  [Role.MEMBER]: [
    Permission.ORG_READ,
    Permission.ORG_VIEW_INVITES,
    Permission.PROJECT_CREATE,
    Permission.PROJECT_UPDATE,
    Permission.TASK_CREATE,
    Permission.TASK_UPDATE,
    Permission.TASK_DELETE,
    Permission.PROPOSAL_CREATE,
    Permission.PROPOSAL_READ,
    Permission.PROPOSAL_UPDATE,
    Permission.PROPOSAL_DELETE,
    Permission.PROPOSAL_VOTE,
    Permission.COMMENT_CREATE,
    Permission.AI_TRIGGER,
    Permission.ACTIVITY_VIEW,
    Permission.BILLING_VIEW,
  ],
};

export function getPermissionsForRole(role: string): Permission[] {
  if (role === Role.ADMIN) {
    return [...ROLE_PERMISSIONS[Role.ADMIN]];
  }
  if (role === Role.MEMBER) {
    return [...ROLE_PERMISSIONS[Role.MEMBER]];
  }
  return [];
}
