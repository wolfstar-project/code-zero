import { describe, expect, it } from 'vitest';

import { onboarding } from './steps';

const NEW_ORGANIZATION = {
  installationService: true,
  installations: 0,
  repositories: 0,
  tasks: 0,
  manages: true,
};

/** A Checklist as `onboarding()` answers it, from the three step states. */
function checklist(
  done: number,
  [install, choose, wait]: readonly ['done' | 'current' | 'waiting', ...string[]],
  readOnly = false,
) {
  return {
    _tag: 'Checklist',
    done,
    readOnly,
    steps: [
      { key: 'install', state: install },
      { key: 'choose', state: choose },
      { key: 'wait', state: wait },
    ],
  };
}

describe('onboarding', () => {
  it('starts at the install step', () => {
    expect(onboarding(NEW_ORGANIZATION)).toEqual(checklist(0, ['current', 'waiting', 'waiting']));
  });

  it('moves to choosing once an Installation exists', () => {
    expect(onboarding({ ...NEW_ORGANIZATION, installations: 1 })).toEqual(
      checklist(1, ['done', 'current', 'waiting']),
    );
  });

  it('waits for the first Task once a repository is chosen', () => {
    expect(onboarding({ ...NEW_ORGANIZATION, installations: 2, repositories: 3 })).toEqual(
      checklist(2, ['done', 'done', 'current']),
    );
  });

  it('asks to install again when repositories remain without an Installation', () => {
    expect(onboarding({ ...NEW_ORGANIZATION, repositories: 2 })).toEqual(
      checklist(0, ['current', 'waiting', 'waiting']),
    );
  });

  it.each([
    ['a new Organization', {}],
    ['a set up Organization', { installations: 1, repositories: 1 }],
    ['a member', { manages: false }],
    ['a deployment without the installation service', { installationService: false }],
  ])('hides the checklist once %s has a Task', (_case, input) => {
    expect(onboarding({ ...NEW_ORGANIZATION, ...input, tasks: 1 })).toEqual({ _tag: 'Hidden' });
  });

  it.each([
    [0, 0, 0, ['current', 'waiting', 'waiting']],
    [1, 0, 1, ['done', 'current', 'waiting']],
    [1, 1, 2, ['done', 'done', 'current']],
  ] as const)(
    'shows a member the same steps read-only (%i Installations, %i repositories)',
    (installations, repositories, done, states) => {
      expect(
        onboarding({ ...NEW_ORGANIZATION, installations, repositories, manages: false }),
      ).toEqual(checklist(done, states, true));
    },
  );

  it.each([
    ['nothing connected', {}],
    ['Installations and repositories', { installations: 1, repositories: 1 }],
    ['a member', { manages: false }],
  ])('shows one step without the installation service, with %s', (_case, input) => {
    expect(onboarding({ ...NEW_ORGANIZATION, ...input, installationService: false })).toEqual({
      _tag: 'SelfHosted',
    });
  });
});
