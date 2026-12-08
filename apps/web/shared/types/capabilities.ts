import type { AuthCapabilities } from '@code-zero/auth/config';

/**
 * What `/api/capabilities` publishes: the sign-in capabilities, and whether this deployment can
 * connect a GitHub App installation. Plain booleans only.
 */
export type DashboardCapabilities = AuthCapabilities & { readonly installations: boolean };
