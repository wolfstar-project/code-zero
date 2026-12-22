<template>
  <!-- A group of switches is one question with one name, so it is a fieldset. A single control is
       a `CzField`. -->
  <fieldset class="m-0 min-w-0 border-0 p-0" :aria-describedby="describedBy">
    <legend class="p-0 text-xs text-ink font-650">{{ label }}</legend>
    <div class="mt-1.5">
      <slot :described-by="describedBy" />
    </div>
    <p v-if="hint" :id="hintId" class="m-0 mt-1.5 text-xs text-muted">{{ hint }}</p>
    <SettingsIssueList :id="issuesId" :issues="issues" />
  </fieldset>
</template>

<script setup lang="ts">
import type { IssueText } from '../utils/form';

const props = defineProps<{
  label: string;
  hint?: string;
  issues?: readonly IssueText[] | undefined;
}>();

const id = useId();
const hintId = `${id}-hint`;
const issuesId = `${id}-issues`;
const describedBy = computed(
  () =>
    [props.hint ? hintId : '', props.issues?.length ? issuesId : ''].filter(Boolean).join(' ') ||
    undefined,
);
</script>
