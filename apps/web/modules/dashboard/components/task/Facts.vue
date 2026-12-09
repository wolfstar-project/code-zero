<template>
  <ul class="m-0 flex flex-wrap list-none items-center gap-x-4 gap-y-1 p-0 text-xs text-muted">
    <li class="font-mono text-ink">{{ task.id }}</li>
    <li>{{ task.repository }}</li>
    <li v-if="subjectFact">{{ subjectFact }}</li>
    <li v-if="task.mode" class="font-mono">
      {{ $t('dashboard.inspector.mode', { mode: task.mode }) }}
    </li>
    <template v-if="task.result">
      <li>{{ $t('dashboard.task.facts.attempts', { count: task.result.attempts }) }}</li>
      <li class="font-mono">
        {{
          $t('dashboard.task.facts.tokens', {
            count: task.result.usage.totalTokens.toLocaleString(locale),
          })
        }}
      </li>
    </template>
    <li>{{ $t('dashboard.task.facts.updated', { age: age(task.updatedAt) }) }}</li>
    <li v-if="url">
      <a
        class="min-h-11 inline-flex items-center gap-1 text-ink underline underline-offset-2"
        :href="url"
        target="_blank"
        rel="noopener noreferrer"
      >
        {{ $t('dashboard.task.facts.viewOnGithub') }}
        <Icon aria-hidden="true" class="h-3 w-3" name="lucide:external-link" />
      </a>
    </li>
  </ul>
</template>

<script setup lang="ts">
import type { TaskDetail } from '@code-zero/api';
import { subjectLine } from '~~/modules/dashboard/utils/task-view';

const { task } = defineProps<{ task: TaskDetail }>();

const { t, locale } = useI18n();
const age = useAge();

const subjectFact = computed(() => {
  const line = subjectLine(task.subject);
  if (line === null) return null;
  if (line.kind === 'issue') return t('dashboard.inspector.issue', { number: line.number });
  const author = task.subject?._tag === 'PullRequest' ? task.subject.details?.author : undefined;
  return author === undefined
    ? t('dashboard.inspector.pullRequest', { number: line.number })
    : t('dashboard.task.facts.pullRequestBy', { number: line.number, author });
});

// The address comes from the server and is never built here. The Dashboard links to GitHub only:
// a pull request of another provider shows no link.
const url = computed(() => {
  const subject = task.subject;
  if (subject === undefined) return null;
  if (subject._tag === 'Issue') return subject.url;
  return subject.provider === 'github' ? (subject.details?.url ?? null) : null;
});
</script>
