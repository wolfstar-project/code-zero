<template>
  <section ref="section" data-onboarding class="panel overflow-hidden" :aria-labelledby="headingId">
    <div class="flex flex-wrap items-baseline gap-x-2 gap-y-1 border-b border-line px-3 py-2.5">
      <!-- "Nothing needs you" is not said while a Task above waits. -->
      <h2 :id="headingId" class="m-0 text-xs font-650">
        {{
          needsMember
            ? $t('dashboard.onboarding.intro', { organization: organizationName })
            : $t('dashboard.onboarding.title')
        }}
      </h2>
      <template v-if="state._tag === 'Checklist'">
        <p v-if="!needsMember" class="m-0 text-xs text-muted">
          {{ $t('dashboard.onboarding.intro', { organization: organizationName }) }}
        </p>
        <span class="ms-auto font-mono text-3xs text-muted">
          {{ $t('dashboard.onboarding.done', { done: state.done }) }}
        </span>
      </template>
    </div>

    <ol v-if="state._tag === 'Checklist'" class="m-0 list-none p-0">
      <li
        v-for="(step, index) in state.steps"
        :key="step.key"
        :data-step="step.key"
        :aria-current="step.state === 'current' ? 'step' : undefined"
        :tabindex="step.state === 'current' ? -1 : undefined"
        class="flex gap-3 border-t border-line px-3 py-3.5 first:border-t-0"
      >
        <span
          aria-hidden="true"
          class="h-6 w-6 flex shrink-0 items-center justify-center border rounded-full font-mono text-3xs"
          :class="MARKER_CLASSES[step.state]"
        >
          <Icon v-if="step.state === 'done'" data-done class="h-3.5 w-3.5" name="lucide:check" />
          <template v-else>{{ index + 1 }}</template>
        </span>
        <div class="min-w-0 flex flex-col items-start gap-1 text-xs">
          <h3 class="m-0 text-xs font-650" :class="step.state === 'waiting' && 'text-muted'">
            {{ titles[step.key]() }}
            <span v-if="step.state === 'done'" class="sr-only">
              {{ $t('dashboard.onboarding.stepDone') }}
            </span>
          </h3>

          <template v-if="step.key === 'install' && step.state !== 'done'">
            <p class="m-0 max-w-160 text-muted">{{ $t('dashboard.onboarding.install.body') }}</p>
            <p v-if="suspended" class="m-0 text-muted">
              {{ $t('dashboard.onboarding.install.suspended') }}
            </p>
            <p v-if="roleKnown && state.readOnly" class="m-0 text-muted">
              {{ $t('organizations.installations.installReason') }}
            </p>
          </template>
          <template v-else-if="step.key === 'choose'">
            <p class="m-0 max-w-160 text-muted">{{ $t('dashboard.onboarding.choose.body') }}</p>
            <p
              v-if="roleKnown && state.readOnly && step.state === 'current'"
              class="m-0 text-muted"
            >
              {{ $t('organizations.installations.chooseReason') }}
            </p>
          </template>
          <template v-else-if="step.key === 'wait'">
            <p class="m-0 max-w-160 text-muted">{{ $t('dashboard.onboarding.wait.body') }}</p>
            <a class="max-md:min-h-11 inline-flex items-center text-link" :href="SETUP_GUIDE_URL">
              {{ $t('dashboard.onboarding.wait.guide') }}
            </a>
          </template>

          <!-- One control, on the current step. A Member who cannot manage gets none. -->
          <template v-if="step.state === 'current' && step.key !== 'wait'">
            <OrganizationsRoleStatus v-if="!roleKnown" />
            <template v-else-if="!state.readOnly">
              <CzButton
                v-if="step.key === 'install'"
                variant="primary"
                class="mt-1 max-md:h-11"
                :loading="starting"
                @click="install"
              >
                {{ titles.install() }}
              </CzButton>
              <CzButton v-else variant="primary" class="mt-1 max-md:h-11" @click="$emit('choose')">
                {{ titles.choose() }}
              </CzButton>
              <p v-if="step.key === 'install' && startError" class="m-0 text-danger" role="alert">
                {{ startError }}
              </p>
            </template>
          </template>
        </div>
      </li>
    </ol>

    <div v-else data-step="connect" class="flex flex-col items-start gap-1 px-3 py-3.5 text-xs">
      <p class="m-0">{{ $t('organizations.repositories.empty.noServiceBody') }}</p>
      <a class="max-md:min-h-11 inline-flex items-center text-link" :href="SETUP_GUIDE_URL">
        {{ $t('organizations.repositories.empty.docs') }}
      </a>
    </div>
  </section>
</template>

<script setup lang="ts">
import { computed, useId, useTemplateRef } from 'vue';

import type { Onboarding, StepState } from '../../../onboarding/utils/steps';
import { useActiveMember } from '../../../organizations/composables/useActiveMember';
import { useInstallationStart } from '../../../repositories/composables/useInstallationStart';
import { SETUP_GUIDE_URL } from '../../../repositories/utils/setup-guide';

// The page keys this component by the Organization, so no state outlives a switch.
const { state, organizationId, organizationName, suspended, needsMember } = defineProps<{
  state: Exclude<Onboarding, { _tag: 'Hidden' }>;
  /** Empty on a deployment with no installation service, which has no control here. */
  organizationId: string;
  organizationName: string;
  suspended: boolean;
  /** A Task above the checklist waits for the Member. */
  needsMember: boolean;
}>();

defineEmits<{ choose: [] }>();

const { t } = useI18n();
const member = useActiveMember();
const roleKnown = computed(() => member.value.role !== null);
const headingId = useId();
const { starting, startError, install } = useInstallationStart(organizationId);

// Literal `t()` calls: `i18n:report` sees a key only there.
const titles = {
  install: () => t('organizations.installations.install'),
  choose: () => t('organizations.repositories.choose'),
  wait: () => t('dashboard.onboarding.wait.title'),
};

const section = useTemplateRef<HTMLElement>('section');

defineExpose({
  /** Moves the focus to the current step. */
  focusStep: (): void =>
    section.value?.querySelector<HTMLElement>('[aria-current="step"]')?.focus(),
});

const MARKER_CLASSES: Readonly<Record<StepState, string>> = {
  done: 'border-ink bg-ink text-canvas',
  current: 'border-ink text-ink',
  waiting: 'border-line-strong text-muted',
};
</script>
