<template>
  <TabsRoot v-model="model" :default-value="tabs[0]?.value" class="flex flex-col gap-4">
    <TabsList class="flex gap-1 border-b border-line">
      <TabsTrigger
        v-for="tab in tabs"
        :key="tab.value"
        :value="tab.value"
        class="h-8.5 max-md:h-11 -mb-px border-b-2 border-transparent bg-transparent px-2.5 text-xs text-muted font-650 hover:text-ink data-[state=active]:border-ink data-[state=active]:text-ink"
      >
        {{ tab.label }}
      </TabsTrigger>
    </TabsList>
    <TabsContent v-for="tab in tabs" :key="tab.value" :value="tab.value">
      <slot :name="tab.value" />
    </TabsContent>
  </TabsRoot>
</template>

<script setup lang="ts">
import { TabsContent, TabsList, TabsRoot, TabsTrigger } from 'reka-ui';

// Each panel is the slot named after its tab's value: `<template #general>`. Without a bound
// `v-model`, the first tab is active.
const { tabs } = defineProps<{
  tabs: readonly { value: string; label: string }[];
}>();

const model = defineModel<string>();
</script>
