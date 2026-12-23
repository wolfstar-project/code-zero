<template>
  <!-- The fields only. `NewTaskDialog` decides when they are shown and mounts a fresh copy each
       time it opens, which is what discards an earlier draft. -->
  <form class="p-4" @submit.prevent="submit">
    <div class="grid gap-3 sm:grid-cols-2">
      <div class="sm:col-span-2">
        <CzField :label="$t('dashboard.newTask.repository')">
          <template #default="field">
            <CzInput
              v-model="repository"
              class="font-mono"
              :disabled="pending"
              :placeholder="$t('dashboard.newTask.repositoryHint')"
              required
              type="text"
              v-bind="field"
            />
          </template>
        </CzField>
      </div>

      <CzField :label="$t('dashboard.newTask.mode')">
        <template #default="field">
          <select
            :id="field.id"
            v-model="mode"
            class="h-8.5 w-full rounded-md border border-line-strong bg-raised px-2.5 text-xs text-ink max-md:h-11"
            :disabled="pending"
          >
            <option v-for="option in MODES" :key="option" :value="option">
              {{ MODE_LABELS[option]() }}
            </option>
          </select>
        </template>
      </CzField>

      <CzField :label="$t('dashboard.newTask.trigger')">
        <template #default="field">
          <select
            :id="field.id"
            v-model="trigger"
            class="h-8.5 w-full rounded-md border border-line-strong bg-raised px-2.5 text-xs text-ink max-md:h-11"
            :disabled="pending"
          >
            <option v-for="option in TRIGGERS" :key="option" :value="option">
              {{ TRIGGER_LABELS[option]() }}
            </option>
          </select>
        </template>
      </CzField>
    </div>

    <CzField v-if="trigger === 'feedback'" class="mt-3" :label="$t('dashboard.newTask.feedback')">
      <template #default="field">
        <CzTextarea v-model="feedback" :disabled="pending" required rows="3" v-bind="field" />
      </template>
    </CzField>

    <p v-if="error" class="mb-0 mt-3 text-xs text-danger" role="alert">{{ error }}</p>

    <div class="mt-5 flex flex-col gap-3 sm:flex-row sm:items-center">
      <CzButton
        class="shrink-0 px-4 max-md:h-11"
        :disabled="pending"
        type="submit"
        variant="primary"
      >
        {{ $t('dashboard.newTask.submit') }}
      </CzButton>
      <p class="m-0 text-xs text-muted">{{ $t('dashboard.newTask.note') }}</p>
    </div>
  </form>
</template>

<script setup lang="ts">
/** Every mode the router will accept; which of them a principal may request is the server's call. */
const MODES = ['observe', 'suggest', 'fix', 'autonomous'] as const;
const TRIGGERS = ['proactive', 'feedback'] as const;

export interface NewTaskRequest {
  repository: string;
  mode: (typeof MODES)[number];
  trigger: (typeof TRIGGERS)[number];
  feedback?: string;
}

const props = defineProps<{ pending?: boolean; error?: string }>();

/** Submitted rather than sent from here, for the reason `TaskInspector` emits its decision. */
const emit = defineEmits<{ submit: [request: NewTaskRequest] }>();

const { t } = useI18n();
// Literal `t()` calls: `i18n:report` sees a key only there.
const MODE_LABELS = {
  observe: () => t('dashboard.newTask.modes.observe'),
  suggest: () => t('dashboard.newTask.modes.suggest'),
  fix: () => t('dashboard.newTask.modes.fix'),
  autonomous: () => t('dashboard.newTask.modes.autonomous'),
} satisfies Record<(typeof MODES)[number], () => string>;
const TRIGGER_LABELS = {
  proactive: () => t('dashboard.newTask.triggers.proactive'),
  feedback: () => t('dashboard.newTask.triggers.feedback'),
} satisfies Record<(typeof TRIGGERS)[number], () => string>;

const repository = ref('');
const mode = ref<(typeof MODES)[number]>('observe');
const trigger = ref<(typeof TRIGGERS)[number]>('proactive');
const feedback = ref('');

function submit(): void {
  if (props.pending) return;
  emit('submit', {
    repository: repository.value.trim(),
    mode: mode.value,
    trigger: trigger.value,
    ...(trigger.value === 'feedback' ? { feedback: feedback.value.trim() } : {}),
  });
}
</script>
