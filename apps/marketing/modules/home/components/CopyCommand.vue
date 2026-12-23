<template>
  <div class="min-w-0 rounded-md border border-line">
    <!-- A row of its own, so the button never covers the code. -->
    <div class="flex justify-end border-b border-line">
      <button
        type="button"
        class="min-h-11 cursor-pointer rounded-se-md border-0 border-s border-solid border-line bg-transparent px-4 text-base text-ink font-650 hover:bg-raised"
        @click="copy"
      >
        <span data-word>{{ word }}</span>
        <span class="sr-only">{{ ' ' }}{{ stepName }}</span>
      </button>
    </div>
    <!-- A named box in the tab order scrolls with the keyboard. No ligatures: they draw `--` as one
         long dash, and a reader may type what they see. -->
    <pre
      role="group"
      tabindex="0"
      :aria-label="t('marketing.install.copy.box', { step })"
      class="m-0 overflow-x-auto rounded-b-md p-4 font-mono text-sm leading-[1.75] [font-variant-ligatures:none]"
    ><code ref="code">{{ command }}</code></pre>
    <!-- In the page before it speaks, or a screen reader misses the first message. -->
    <span role="status" class="sr-only">{{ state === 'idle' ? '' : word }}</span>
  </div>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, shallowRef, useTemplateRef } from 'vue';

const { command, step } = defineProps<{
  /** The commands to copy. Code, so never translated. */
  command: string;
  /** The number of the step, so each button has its own name. */
  step: number;
}>();

const SHOWN_MS = 1600;

const { t } = useI18n();
const state = shallowRef<'idle' | 'copied' | 'refused'>('idle');
const code = useTemplateRef<HTMLElement>('code');

const word = computed(() => {
  if (state.value === 'copied') return t('marketing.install.copy.done');
  if (state.value === 'refused') return t('marketing.install.copy.refused');
  return t('marketing.install.copy.idle');
});
const stepName = computed(() => t('marketing.install.copy.step', { step }));

let timer: ReturnType<typeof setTimeout> | undefined;
// The clipboard can answer after the component is gone. Nothing may start then.
let gone = false;

// A plain `http` page and some embedded browsers have no clipboard. Both that and a refusal
// end as `refused`, which the reader sees.
async function write(text: string): Promise<'copied' | 'refused'> {
  if (!navigator.clipboard) return 'refused';
  return navigator.clipboard.writeText(text).then(
    () => 'copied' as const,
    () => 'refused' as const,
  );
}

async function copy(): Promise<void> {
  const outcome = await write(command);
  if (gone) return;

  clearTimeout(timer);
  state.value = outcome;
  if (outcome === 'refused') {
    if (code.value) window.getSelection()?.selectAllChildren(code.value);
    return;
  }
  timer = setTimeout(() => {
    state.value = 'idle';
  }, SHOWN_MS);
}

onBeforeUnmount(() => {
  gone = true;
  clearTimeout(timer);
});
</script>
