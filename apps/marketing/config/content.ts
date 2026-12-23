/**
 * Structure of the landing page: which cards exist, in which order, and which translation key
 * each one carries.
 *
 * Copy itself lives in `@code-zero/i18n` (`locales/<locale>/marketing.json`) so translators work
 * from one place and Lunaria can report staleness. This file only holds what is not language —
 * ordering and icons — which is also what the unit tests assert against the
 * dictionaries.
 */

import type { DiffLine } from '@code-zero/ui/layer/types';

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

export interface ModeRow {
  /** Key under `marketing.modes.rows`. */
  readonly id: 'observe' | 'fix' | 'autonomous';
  /** Mode values. Code, so never translated. `suggest` writes nothing, so it shares a row. */
  readonly modes: readonly string[];
}

export const modeRows: readonly ModeRow[] = [
  { id: 'observe', modes: ['observe', 'suggest'] },
  { id: 'fix', modes: ['fix'] },
  { id: 'autonomous', modes: ['autonomous'] },
];

export interface Claim {
  /** Key under `marketing.hero.claims.items`. */
  readonly id: 'order' | 'await' | 'retry';
  readonly verdict: 'accepted' | 'rejected' | 'inconclusive';
  /** New line numbers in `exampleChange`. */
  readonly citedLines: readonly number[];
}

export const claims: readonly Claim[] = [
  { id: 'order', verdict: 'accepted', citedLines: [115, 116] },
  { id: 'await', verdict: 'rejected', citedLines: [117] },
  { id: 'retry', verdict: 'inconclusive', citedLines: [] },
];

/** The illustrative change that the claims are about. Code is never translated. */
export const exampleChange: { readonly file: string; readonly lines: readonly DiffLine[] } = {
  file: 'src/auth/session.ts',
  lines: [
    { _tag: 'context', newLine: 113, text: 'export async function resumeSession(id: string) {' },
    { _tag: 'context', newLine: 114, text: '  const session = await store.get(id);' },
    { _tag: 'added', newLine: 115, text: '  const token = session.refreshToken;' },
    { _tag: 'context', newLine: 116, text: '  if (!session) return unauthorized();' },
    { _tag: 'removed', text: '  const next = await refresh(session.refreshToken);' },
    { _tag: 'added', newLine: 117, text: '  const next = await refresh(token);' },
    { _tag: 'context', newLine: 118, text: '  return store.put(id, { ...session, ...next });' },
    { _tag: 'context', newLine: 119, text: '}' },
  ],
};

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
