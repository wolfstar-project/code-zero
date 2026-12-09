<template>
  <section class="panel overflow-hidden" :aria-label="stateLabel('needs-human')">
    <template v-if="waiting.length > 0">
      <div class="section-title">
        <h2 class="m-0 flex items-center gap-2 text-xs font-650">
          <CzStateLabel state="needs-human" :label="stateLabel('needs-human')" />
          {{ $t('dashboard.inbox.count', { count: waiting.length }, waiting.length) }}
          <span class="text-muted font-normal">{{ $t('dashboard.inbox.oldestFirst') }}</span>
        </h2>
      </div>
      <ol class="m-0 list-none p-0">
        <li
          v-for="task in waiting"
          :key="task.id"
          class="min-h-9 flex flex-wrap items-center gap-x-3 gap-y-1 border-t border-line px-3 text-xs max-md:py-3 md:grid md:grid-cols-[8.5rem_9rem_minmax(0,1.6fr)_minmax(0,1.4fr)_6.5rem_3.5rem_auto]"
        >
          <span class="font-mono text-link">{{ task.id }}</span>
          <span class="text-ink font-650">{{ task.repository }}</span>
          <span class="min-w-0 max-md:order-last max-md:basis-full md:truncate">
            <template v-if="subjectOf(task)">
              <span class="font-mono text-muted">#{{ subjectOf(task)?.number }}</span>
              {{ subjectOf(task)?.title }}
            </template>
          </span>
          <span class="min-w-0 text-muted max-md:order-last max-md:basis-full md:truncate">
            {{ task.result?.summary }}
          </span>
          <span><TaskCheckTally :task="task" /></span>
          <span class="font-mono text-3xs text-muted max-md:ms-auto md:text-end">
            {{ age(task.updatedAt) }}
          </span>
          <CzButton
            class="max-md:order-last max-md:mt-1 max-md:h-11 max-md:basis-full md:h-7"
            :aria-label="$t('dashboard.inbox.reviewAria', { id: task.id })"
            @click="$emit('review', task.id)"
          >
            {{ $t('dashboard.inbox.review') }}
            <Icon aria-hidden="true" class="h-3.5 w-3.5" name="lucide:chevron-right" />
          </CzButton>
        </li>
      </ol>
    </template>

    <ol v-else class="m-0 list-none p-0">
      <li class="h-9 flex items-center gap-2 px-3 text-xs text-muted">
        <CzStateLabel state="needs-human" :label="stateLabel('needs-human')" />
        {{ $t('dashboard.inbox.empty') }}
      </li>
    </ol>
  </section>
</template>

<script setup lang="ts">
import type { DashboardTask } from '@code-zero/api';
import { inboxTasks, subjectLine } from '~~/modules/dashboard/utils/task-view';

/** The waiting Tasks above the table of all Tasks. Without one, a single sentence says so. */
const { tasks } = defineProps<{ tasks: readonly DashboardTask[] }>();
defineEmits<{ review: [id: string] }>();

const stateLabel = useStateLabel();
const age = useAge();

const waiting = computed(() => inboxTasks(tasks));
const subjectOf = (task: DashboardTask) => subjectLine(task.subject);
</script>
