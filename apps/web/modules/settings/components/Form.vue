<template>
  <!-- `novalidate`: the inputs carry the bounds as hints, but the server's parser is the judge, and
       a value it refuses comes back beside the field it belongs to. -->
  <form class="panel" novalidate :aria-busy="saving" @submit.prevent="submit">
    <h2 class="section-title m-0 text-xs">{{ $t('dashboard.settings.sections.execution') }}</h2>
    <div class="grid gap-4 p-4 md:grid-cols-2">
      <CzField
        v-slot="field"
        :label="$t('dashboard.settings.fields.maxConcurrentTasks')"
        :hint="
          $t('dashboard.settings.hints.maxConcurrentTasks', {
            min: bounds.maxConcurrentTasks.minimum,
            max: bounds.maxConcurrentTasks.maximum,
          })
        "
        :error="issueText(issues.maxConcurrentTasks)"
      >
        <CzInput
          v-bind="field"
          v-model="form.maxConcurrentTasks"
          class="font-mono"
          type="number"
          inputmode="numeric"
          step="1"
          :min="bounds.maxConcurrentTasks.minimum"
          :max="bounds.maxConcurrentTasks.maximum"
          :disabled="saving"
          name="maxConcurrentTasks"
        />
      </CzField>

      <CzField
        v-slot="field"
        :label="$t('dashboard.settings.fields.commandTimeoutMinutes')"
        :hint="
          $t('dashboard.settings.hints.commandTimeoutMinutes', {
            min: bounds.commandTimeoutMinutes.minimum,
            max: bounds.commandTimeoutMinutes.maximum,
          })
        "
        :error="issueText(issues.commandTimeoutMinutes)"
      >
        <CzInput
          v-bind="field"
          v-model="form.commandTimeoutMinutes"
          class="font-mono"
          type="number"
          inputmode="numeric"
          step="1"
          :min="bounds.commandTimeoutMinutes.minimum"
          :max="bounds.commandTimeoutMinutes.maximum"
          :disabled="saving"
          name="commandTimeoutMinutes"
        />
      </CzField>

      <SettingsFieldset
        v-slot="{ describedBy }"
        :label="$t('dashboard.settings.fields.allowedModes')"
        :hint="$t('dashboard.settings.hints.allowedModes')"
        :issues="issues.allowedModes"
      >
        <SettingsModeSwitches
          v-model="form.allowedModes"
          :modes="RUN_MODES"
          :disabled="saving"
          :aria-describedby="describedBy"
        />
      </SettingsFieldset>

      <CzField
        v-slot="field"
        :label="$t('dashboard.settings.fields.maxNetwork')"
        :hint="$t('dashboard.settings.hints.maxNetwork')"
        :error="issueText(issues.maxNetwork)"
      >
        <CzSelect
          v-bind="field"
          v-model="form.maxNetwork"
          :options="networkOptions"
          :disabled="saving"
        />
      </CzField>
    </div>

    <h2 class="section-title m-0 border-t border-line text-xs">
      {{ $t('dashboard.settings.sections.model') }}
    </h2>
    <div class="grid gap-4 p-4 md:grid-cols-2">
      <div class="md:col-span-2">
        <CzField
          v-slot="field"
          :label="$t('dashboard.settings.fields.modelSource')"
          :hint="$t('dashboard.settings.hints.model')"
          :error="issueText(issues.modelSource)"
        >
          <CzSelect
            v-bind="field"
            v-model="form.modelSource"
            :options="modelSourceOptions"
            :disabled="saving"
          />
        </CzField>
      </div>

      <template v-if="form.modelSource === 'deployment'">
        <CzField
          v-slot="field"
          :label="$t('dashboard.settings.fields.provider')"
          :error="issueText(issues.modelProvider)"
        >
          <CzSelect
            v-bind="field"
            v-model="form.modelProvider"
            class="font-mono"
            :options="providerOptions"
            :disabled="saving"
          />
        </CzField>

        <CzField
          v-slot="field"
          :label="$t('dashboard.settings.fields.modelName')"
          :error="issueText(issues.modelName)"
        >
          <CzInput
            v-bind="field"
            v-model="form.modelName"
            class="font-mono"
            type="text"
            autocomplete="off"
            spellcheck="false"
            :placeholder="$t('dashboard.settings.placeholders.modelName')"
            :disabled="saving"
            name="modelName"
          />
        </CzField>
      </template>
    </div>

    <h2 class="section-title m-0 border-t border-line text-xs">
      {{ $t('dashboard.settings.sections.runner') }}
    </h2>
    <div class="grid gap-4 p-4 md:grid-cols-2">
      <div class="md:col-span-2">
        <CzField
          v-slot="field"
          :label="$t('dashboard.settings.fields.runnerSource')"
          :hint="$t('dashboard.settings.hints.runner')"
          :error="issueText(issues.runnerSource)"
        >
          <CzSelect
            v-bind="field"
            v-model="form.runnerSource"
            :options="runnerSourceOptions"
            :disabled="saving"
          />
        </CzField>
      </div>

      <template v-if="form.runnerSource === 'container'">
        <CzField
          v-slot="field"
          :label="$t('dashboard.settings.fields.engine')"
          :error="issueText(issues.runnerEngine)"
        >
          <CzSelect
            v-bind="field"
            v-model="form.runnerEngine"
            class="font-mono"
            :options="engineOptions"
            :disabled="saving"
          />
        </CzField>

        <CzField
          v-slot="field"
          :label="$t('dashboard.settings.fields.image')"
          :error="issueText(issues.runnerImage)"
        >
          <CzInput
            v-bind="field"
            v-model="form.runnerImage"
            class="font-mono"
            type="text"
            autocomplete="off"
            spellcheck="false"
            :placeholder="$t('dashboard.settings.placeholders.image')"
            :disabled="saving"
            name="runnerImage"
          />
        </CzField>
      </template>
    </div>

    <SettingsSaveBar
      :error="error"
      :form-issues="issues.form"
      :saved="saved"
      :saving="saving"
      :dirty="dirty"
      :save-label="$t('dashboard.settings.form.save')"
      @reset="reset"
    />
  </form>
</template>

<script setup lang="ts">
import type { SettingsView } from '@code-zero/api';

import type { SettingsSaver } from '../composables/useDeploymentSettingsForm';
import {
  CONTAINER_ENGINES,
  MODEL_PROVIDERS,
  NETWORK_POLICIES,
  RUN_MODES,
  type SelfHostedSettingsView,
} from '../utils/form';
import { NETWORK_LABEL_KEYS } from '../utils/labels';

const props = defineProps<{ view: SelfHostedSettingsView; save: SettingsSaver }>();
const emit = defineEmits<{ saved: [view: SettingsView] }>();

const { t } = useI18n();
const issueText = useIssueText();
const bounds = computed(() => props.view.bounds);

const networkOptions = computed(() =>
  NETWORK_POLICIES.map((value) => ({ value, label: t(NETWORK_LABEL_KEYS[value]) })),
);
const providerOptions = MODEL_PROVIDERS.map((value) => ({ value, label: value }));
const engineOptions = CONTAINER_ENGINES.map((value) => ({ value, label: value }));
const modelSourceOptions = computed(() => [
  { value: 'repository' as const, label: t('dashboard.settings.choices.modelRepository') },
  { value: 'deployment' as const, label: t('dashboard.settings.choices.modelDeployment') },
]);
const runnerSourceOptions = computed(() => [
  { value: 'repository' as const, label: t('dashboard.settings.choices.runnerRepository') },
  { value: 'container' as const, label: t('dashboard.settings.choices.runnerContainer') },
]);

const { form, issues, error, dirty, saving, saved, submit, reset } = useDeploymentSettingsForm(
  () => props.view,
  (input) => props.save(input),
  (next) => emit('saved', next),
);
</script>
