<template>
  <section v-if="views.length > 0" ref="root" class="panel">
    <div class="section-title">
      <h2 class="m-0 text-xs font-650">{{ $t('dashboard.task.fix.title') }}</h2>
      <span class="font-mono text-3xs text-muted">
        {{ $t('dashboard.task.fix.files', { count: views.length }) }}
        <template v-if="total.added + total.removed > 0">
          · +{{ total.added }} -{{ total.removed }}
        </template>
      </span>
    </div>
    <div class="flex flex-col gap-3 p-3">
      <div v-for="item in items" :key="item.view.path" :data-path="item.view.path" class="min-w-0">
        <template v-if="item.view._tag === 'Diff'">
          <div class="flex items-center gap-2 pb-1 font-mono text-3xs text-muted">
            <span class="min-w-0 flex-1 truncate text-ink">{{ item.view.path }}</span>
            <span class="text-ok">+{{ item.view.added }}</span>
            <span class="text-danger">-{{ item.view.removed }}</span>
          </div>
          <p v-if="item.empty" class="m-0 border border-line rounded-md p-3 text-xs text-muted">
            {{ $t('dashboard.task.fix.empty') }}
          </p>
          <template v-else>
            <div v-for="(hunk, index) in item.view.hunks" :key="index" class="mb-2">
              <p class="m-0 pb-1 font-mono text-3xs text-muted">{{ hunk.header }}</p>
              <CzDiff :lines="hunk.lines" />
            </div>
            <p v-if="item.view.finalNewline" class="m-0 text-xs text-muted">
              {{
                item.view.finalNewline === 'added'
                  ? $t('dashboard.task.fix.newlineAdded')
                  : $t('dashboard.task.fix.newlineRemoved')
              }}
            </p>
          </template>
        </template>
        <div v-else class="border border-line rounded-md p-3 text-xs text-muted">
          <span class="font-mono text-ink">{{ item.view.path }}</span>
          <p class="mb-0 mt-1">{{ item.view.reason }}</p>
        </div>
      </div>
      <p
        v-for="note in notes"
        :key="note.id"
        data-finding-note
        class="m-0 border border-line rounded-md border-dashed p-3 text-xs text-muted"
      >
        {{ $t('dashboard.task.fix.noChange', { subject: note.subject }) }}
      </p>
    </div>
  </section>
</template>

<script setup lang="ts">
import type { TaskFileChange } from '@code-zero/api';
import type { Finding } from '@code-zero/shared';
import { fileDiff, hunkFor } from '~~/modules/dashboard/utils/diff';

const { changes, findings, focus } = defineProps<{
  changes: readonly TaskFileChange[];
  findings: readonly Finding[];
  /** The line of the base file to bring into view, set when a Member selects a Finding. */
  focus: { path: string; oldLine: number } | null;
}>();

const root = useTemplateRef<HTMLElement>('root');

const views = computed(() => changes.map((change) => fileDiff(change)));
// An added or deleted file with no content has no hunk; an empty figure would say nothing.
const items = computed(() =>
  views.value.map((view, index) => ({
    view,
    empty:
      view._tag === 'Diff' &&
      view.hunks.length === 0 &&
      (changes[index]?._tag === 'Added' || changes[index]?._tag === 'Deleted'),
  })),
);
const total = computed(() => {
  let added = 0;
  let removed = 0;
  for (const view of views.value) {
    if (view._tag !== 'Diff') continue;
    added += view.added;
    removed += view.removed;
  }
  return { added, removed };
});

// A Finding says it has no change whatever its verdict. A file shown as unavailable may hold one.
const notes = computed(() =>
  findings
    .filter(
      (finding) =>
        hunkFor(views.value, finding.location) === null &&
        !views.value.some(
          (view) => view._tag === 'Unavailable' && view.path === finding.location?.path,
        ),
    )
    .map((finding) => ({
      id: finding.id,
      subject:
        finding.location === null
          ? finding.title
          : `${finding.location.path}:${finding.location.startLine}`,
    })),
);

watch(
  () => focus,
  async (target) => {
    if (target === null) return;
    await nextTick();
    const file = [...(root.value?.querySelectorAll<HTMLElement>('[data-path]') ?? [])].find(
      (element) => element.dataset.path === target.path,
    );
    file?.querySelector(`[data-old-line="${target.oldLine}"]`)?.scrollIntoView({ block: 'center' });
  },
);
</script>
