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
            <template v-if="!item.unchanged">
              <span class="text-ok">+{{ item.view.added }}</span>
              <span class="text-danger">-{{ item.view.removed }}</span>
            </template>
          </div>
          <p v-if="item.unchanged" class="m-0 border border-line rounded-md p-3 text-xs text-muted">
            {{ $t('dashboard.task.fix.unchanged') }}
          </p>
          <p
            v-else-if="item.empty"
            class="m-0 border border-line rounded-md p-3 text-xs text-muted"
          >
            {{ $t('dashboard.task.fix.empty') }}
          </p>
          <template v-else>
            <p v-if="item.view.lineEndings" class="m-0 pb-2 text-xs text-muted">
              {{ $t(LINE_ENDING_NOTES[item.view.lineEndings]) }}
            </p>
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
          <p class="mb-0 mt-1">{{ unavailableLabel(item.view.code) }}</p>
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
import type { Finding } from '@code-zero/shared';
import { hunkFor, type FileDiffView } from '~~/modules/dashboard/utils/diff';

const LINE_ENDING_NOTES = {
  'crlf-to-lf': 'dashboard.task.fix.lineEndingsToLf',
  'lf-to-crlf': 'dashboard.task.fix.lineEndingsToCrlf',
  mixed: 'dashboard.task.fix.lineEndingsMixed',
} as const;

const { views, findings, focus } = defineProps<{
  /** Computed once by the page, which also reads them to find a Finding's hunk. */
  views: readonly FileDiffView[];
  findings: readonly Finding[];
  /**
   * The line of the base file to bring into view, set when a Member selects a Finding. A focus set
   * at mount scrolls too. To scroll to the same line again, pass a new object: the watch compares
   * by identity.
   */
  focus: { path: string; oldLine: number } | null;
}>();

const root = useTemplateRef<HTMLElement>('root');

const { t } = useI18n();

// An added or deleted file with no content has no hunk; an empty figure would say nothing.
const items = computed(() =>
  views.map((view) => {
    const bare = view._tag === 'Diff' && view.hunks.length === 0;
    return {
      view,
      empty: bare && view.kind !== 'Modified',
      // A Modified file whose text did not change has no hunk and no note: `+0 -0` alone would
      // say nothing. A change of line endings or of the final newline is a change.
      unchanged:
        bare && view.kind === 'Modified' && view.finalNewline === null && view.lineEndings === null,
    };
  }),
);

// The server sends a code, never a sentence. A code this build does not know reads generically.
const unavailableLabels = computed<Record<string, string>>(() => ({
  'too-large': t('dashboard.task.fix.unavailable.tooLarge'),
  binary: t('dashboard.task.fix.unavailable.binary'),
  'not-utf8': t('dashboard.task.fix.unavailable.notUtf8'),
  unreadable: t('dashboard.task.fix.unavailable.unreadable'),
  'too-complex': t('dashboard.task.fix.unavailable.tooComplex'),
}));

function unavailableLabel(code: string): string {
  return unavailableLabels.value[code] ?? t('dashboard.task.fix.unavailable.generic');
}
const total = computed(() => {
  let added = 0;
  let removed = 0;
  for (const view of views) {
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
        hunkFor(views, finding.location) === null &&
        !views.some((view) => view._tag === 'Unavailable' && view.path === finding.location?.path),
    )
    .map((finding) => ({
      id: finding.id,
      subject:
        finding.location === null
          ? finding.title
          : `${finding.location.path}:${finding.location.startLine}`,
    })),
);

async function scrollToFocus(target: typeof focus): Promise<void> {
  if (target === null) return;
  await nextTick();
  const file = [...(root.value?.querySelectorAll<HTMLElement>('[data-path]') ?? [])].find(
    (element) => element.dataset.path === target.path,
  );
  file?.querySelector(`[data-old-line="${target.oldLine}"]`)?.scrollIntoView({ block: 'center' });
}

watch(() => focus, scrollToFocus);
// The watch alone misses a focus set at mount, and an `immediate` watch runs before the section
// is in the DOM. The server renders no DOM to scroll, so this runs in the browser only.
onMounted(() => scrollToFocus(focus));
</script>
