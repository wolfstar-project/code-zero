export type StepState = 'done' | 'current' | 'waiting';

/** What the empty Inbox shows a new Organization in place of the strip. */
export type Onboarding =
  /** The Organization has a Task. */
  | { readonly _tag: 'Hidden' }
  /** No installation service on this deployment: one step. */
  | { readonly _tag: 'SelfHosted' }
  | {
      readonly _tag: 'Checklist';
      readonly done: number;
      /** A Member who cannot manage the Organization sees the steps and no controls. */
      readonly readOnly: boolean;
      readonly steps: readonly [
        { key: 'install'; state: StepState },
        { key: 'choose'; state: StepState },
        { key: 'wait'; state: StepState },
      ];
    };

/**
 * Derive the onboarding steps from the Organization's data, so no progress is stored. A step is
 * done only when the steps before it are done. The last step is never done: the first Task hides
 * the checklist.
 */
export function onboarding(input: {
  installationService: boolean;
  installations: number;
  repositories: number;
  tasks: number;
  manages: boolean;
}): Onboarding {
  if (input.tasks > 0) return { _tag: 'Hidden' };
  if (!input.installationService) return { _tag: 'SelfHosted' };

  const installed = input.installations > 0;
  const chosen = installed && input.repositories > 0;

  return {
    _tag: 'Checklist',
    done: Number(installed) + Number(chosen),
    readOnly: !input.manages,
    steps: [
      { key: 'install', state: installed ? 'done' : 'current' },
      { key: 'choose', state: chosen ? 'done' : installed ? 'current' : 'waiting' },
      { key: 'wait', state: chosen ? 'current' : 'waiting' },
    ],
  };
}
