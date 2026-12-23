<template>
  <figure data-claims class="m-0 min-w-0">
    <div class="grid rounded-md border border-line lg:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]">
      <div
        class="min-w-0 flex flex-col border-b border-line bg-panel lg:border-b-0 lg:border-e rounded-t-md lg:rounded-se-none lg:rounded-es-md"
      >
        <p class="m-0 px-4 py-4 text-base text-muted">{{ $t('marketing.hero.claims.hint') }}</p>
        <div
          role="tablist"
          aria-orientation="vertical"
          :aria-label="$t('marketing.hero.claims.label')"
          class="flex flex-1 flex-col"
        >
          <button
            v-for="(claim, index) in claims"
            :id="tabId(claim)"
            :key="claim.id"
            ref="tabs"
            type="button"
            role="tab"
            :aria-selected="index === selected"
            :aria-controls="panelId(claim)"
            :tabindex="index === selected ? 0 : -1"
            class="min-h-11 flex flex-1 cursor-pointer focus-visible:relative focus-visible:z-1 items-center border-0 border-t border-line border-solid py-3 pe-4 text-start text-base text-ink"
            :class="
              index === selected
                ? 'border-s-3 border-s-ink bg-canvas ps-4 font-600'
                : 'bg-transparent ps-[calc(1rem+3px)] hover:bg-raised'
            "
            @click="selected = index"
            @keydown="onKeydown($event, index)"
          >
            <!-- The hidden bold copy takes the width of the selected weight, so a claim never
                 wraps to one more line when it is picked. -->
            <span class="grid">
              <span class="[grid-area:1/1]">
                <InlineCode :text="$t(`marketing.hero.claims.items.${claim.id}.claim`)" />
              </span>
              <span aria-hidden="true" class="invisible font-600 [grid-area:1/1]">
                <InlineCode :text="$t(`marketing.hero.claims.items.${claim.id}.claim`)" />
              </span>
            </span>
          </button>
        </div>
      </div>

      <!-- One cell for all panels: the cell keeps the height of the tallest answer. -->
      <div class="grid min-w-0 grid-cols-[minmax(0,1fr)]">
        <div
          v-for="(claim, index) in claims"
          :id="panelId(claim)"
          :key="claim.id"
          role="tabpanel"
          data-claim-panel
          :aria-labelledby="tabId(claim)"
          :hidden="index !== selected"
          class="min-w-0 [grid-area:1/1]"
        >
          <CzDiff
            class="rounded-none! border-x-0! border-t-0! lg:rounded-se-md!"
            :file="exampleChange.file"
            :lines="exampleChange.lines"
            :cited="{ lines: claim.citedLines, label: $t('marketing.hero.claims.cited') }"
            numbers="new"
            size="md"
            :scroll-label="exampleChange.file"
          />
          <div class="px-4 py-5 sm:px-6">
            <p
              data-verdict
              class="m-0 inline-block rounded-md border px-2 font-mono text-base"
              :class="VERDICTS[claim.verdict]"
            >
              {{ claim.verdict }}
            </p>
            <p class="m-0 mt-3 max-w-2xl text-base">
              <InlineCode :text="$t(`marketing.hero.claims.items.${claim.id}.reason`)" />
            </p>
          </div>
        </div>
      </div>
    </div>
    <figcaption class="mt-3 text-base text-muted">
      {{ $t('marketing.hero.claims.caption') }}
    </figcaption>
  </figure>
</template>

<script setup lang="ts">
import { shallowRef, useId, useTemplateRef } from 'vue';
import { claims, exampleChange, type Claim } from '~~/config/content.js';

// The verdict is a word, so the colour only repeats it.
const VERDICTS: Record<Claim['verdict'], string> = {
  accepted: 'border-ok text-ok',
  rejected: 'border-danger text-danger',
  inconclusive: 'border-muted text-muted',
};

const selected = shallowRef(0);
const tabs = useTemplateRef<HTMLButtonElement[]>('tabs');

const id = useId();
const tabId = (claim: Claim) => `${id}-tab-${claim.id}`;
const panelId = (claim: Claim) => `${id}-panel-${claim.id}`;

// The WAI-ARIA tabs pattern with automatic activation: the arrow that moves focus also selects.
function onKeydown(event: KeyboardEvent, from: number): void {
  // Alt+Home or Control+End belongs to the browser.
  if (event.altKey || event.ctrlKey || event.metaKey) return;

  const last = claims.length - 1;
  const moves: Record<string, number> = {
    ArrowDown: from === last ? 0 : from + 1,
    ArrowUp: from === 0 ? last : from - 1,
    Home: 0,
    End: last,
  };
  const to = moves[event.key];
  if (to === undefined) return;

  event.preventDefault();
  selected.value = to;
  tabs.value?.[to]?.focus();
}
</script>

<style scoped>
/* The preflight removes a `hidden` element from the layout. A hidden panel must still hold its
   height. `visibility` also keeps it out of the accessibility tree and the tab order. */
[data-claim-panel][hidden] {
  display: block !important;
  visibility: hidden;
}
</style>
