/** The name and slug of an Organization as typed, parsed once before they are sent. */
export type ProfileInput =
  | { _tag: 'Valid'; name: string; slug: string }
  | { _tag: 'Invalid'; emptyName: boolean; badSlug: boolean };

const SLUG = /^[a-z0-9-]+$/u;

/**
 * The server accepts any non-empty slug, so the format rule applies to a new slug only: a stored
 * slug that predates the rule must not block a rename.
 */
export function parseProfile(
  input: { name: string; slug: string },
  storedSlug: string,
): ProfileInput {
  const name = input.name.trim();
  const slug = input.slug.trim();
  const emptyName = name === '';
  const badSlug = slug !== storedSlug && !SLUG.test(slug);
  return emptyName || badSlug
    ? { _tag: 'Invalid', emptyName, badSlug }
    : { _tag: 'Valid', name, slug };
}
