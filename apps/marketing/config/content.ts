/**
 * Structure of the landing page: which cards exist, in which order, and which translation key
 * each one carries.
 *
 * Copy itself lives in `@code-zero/i18n` (`locales/<locale>/marketing.json`) so translators work
 * from one place and Lunaria can report staleness. This file only holds what is not language —
 * ordering and icons — which is also what the unit tests assert against the
 * dictionaries.
 */

export interface FeatureCard {
  /** Key under `marketing.features.items`; also the Vue list key. */
  readonly id: string;
  readonly layout: 'lead' | 'standard';
}

export interface FaqEntry {
  /** Key under `marketing.faq.items`. */
  readonly id: string;
}

export interface PricingPlan {
  /** Key under `marketing.pricing.plans`. */
  readonly id: string;
  /** Keys under `marketing.pricing.plans.<id>.features`, in render order. */
  readonly features: readonly string[];
}

export const featureCards = [
  { id: 'observe', layout: 'lead' },
  { id: 'runner', layout: 'standard' },
  { id: 'verify', layout: 'standard' },
  { id: 'models', layout: 'standard' },
  { id: 'policy', layout: 'standard' },
] as const satisfies readonly FeatureCard[];

export const faqEntries = [
  { id: 'write' },
  { id: 'models' },
  { id: 'selfhost' },
  { id: 'secrets' },
] as const satisfies readonly FaqEntry[];

export const pricingPlans = [
  { id: 'community', features: ['one', 'two', 'three', 'four'] },
] as const satisfies readonly PricingPlan[];

/**
 * Tools the pipeline already speaks, rendered as a wordmark row instead of customer logos: the
 * project has no logo usage rights to claim, and inventing them on a public page would be a lie.
 */
export const logoCloud = [
  { id: 'github', label: 'GitHub', icon: 'lucide:github' },
  { id: 'git', label: 'Git', icon: 'lucide:git-branch' },
  { id: 'node', label: 'Node.js', icon: 'lucide:hexagon' },
  { id: 'openai', label: 'OpenAI', icon: 'lucide:sparkles' },
  { id: 'anthropic', label: 'Anthropic', icon: 'lucide:brain-circuit' },
  { id: 'docker', label: 'Containers', icon: 'lucide:container' },
] as const satisfies readonly { id: string; label: string; icon: string }[];
