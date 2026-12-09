import { computed, type ComputedRef } from 'vue';

import { managesOrganization } from '../utils/roles.js';
import { useOrganizations } from './useOrganizations.js';

/**
 * The signed-in Member's role in the active Organization, and whether it manages the Organization.
 * `manages` is the browser's reading of the server's own policy check: it decides what the
 * interface offers, and the server still refuses what the role does not grant.
 */
export function useActiveMember(): ComputedRef<{ role: string | null; manages: boolean }> {
  const { activeMember } = useOrganizations();
  return computed(() => {
    const role = activeMember.value?.role ?? null;
    return { role, manages: managesOrganization(role) };
  });
}
