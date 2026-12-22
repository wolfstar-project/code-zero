/** The sections of the Organization page, one route each under `/organization`. */
export type OrganizationSection =
  | 'general'
  | 'members'
  | 'installations'
  | 'deployment'
  | 'billing';

/**
 * The sections this reader is offered, in tab order. A section with nothing behind it is left out:
 * Installations needs the installation service, Deployment needs a reader the settings answer, and
 * Billing exists on the development server only.
 */
export function organizationSections(input: {
  dev: boolean;
  installations: boolean;
  deploymentAdmin: boolean;
}): OrganizationSection[] {
  const sections: OrganizationSection[] = ['general', 'members'];
  if (input.installations) sections.push('installations');
  if (input.deploymentAdmin) sections.push('deployment');
  if (input.dev) sections.push('billing');
  return sections;
}
