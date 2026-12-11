export const API_PREFIX = 'api/v1';
export const DEFAULT_PAGE_SIZE = 20;
export const MAX_PAGE_SIZE = 100;
export const ACCESS_TOKEN_TTL = '15m';
export const REFRESH_TOKEN_TTL = '7d';
export const INVITE_TOKEN_TTL_HOURS = 24;

// Billing
export const ENTITLEMENTS_CACHE_TTL = 600;
export const GRACE_PERIOD_DAYS = 7;
export const PLAN_FREE = 'free';
export const PLAN_PRO = 'pro';
export const PLAN_ENTERPRISE = 'enterprise';
export const SHARE_INVITE_TTL_DAYS = 7;
export const SHARE_INVITE_DEFAULT_MAX_USES = 100;

export { ROLE_PERMISSIONS, getPermissionsForRole } from './role-permissions';
