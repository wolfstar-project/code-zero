<template>
  <!-- Narrow screens only: dims the page behind the open drawer and closes it on a tap. -->
  <div
    v-if="open"
    aria-hidden="true"
    class="fixed inset-0 z-30 bg-canvas/70 backdrop-blur-sm md:hidden"
    @click="open = false"
  />

  <!--
    One sidebar for every width. From `md` up it is docked and can collapse to icons; below `md` it
    is a drawer the navbar opens, hidden (and out of the tab order) until then. Rendering it once
    rather than twice keeps a single copy of every control, so nothing on the page is duplicated
    for assistive technology or for a test looking a control up by name.
  -->
  <aside
    id="app-sidebar"
    class="fixed inset-y-0 inset-is-0 z-40 w-72 max-w-[85vw] flex flex-col border-ie border-line bg-panel duration-200 ease-out md:z-20 md:max-w-none"
    :class="[
      // Visibility flips at once when the drawer opens, so focus can move into it straight away,
      // and only after the slide when it closes, so the slide stays visible.
      // (Arbitrary properties: UnoCSS drops `transition-[a,b]` when the list has a comma.)
      open
        ? '[transition-property:translate,width]'
        : '[transition-property:translate,visibility,width] max-md:invisible max-md:-translate-x-full rtl:max-md:translate-x-full',
      compact ? 'md:w-16' : 'md:w-52',
    ]"
  >
    <div
      class="h-16 flex shrink-0 items-center gap-3 border-b border-line"
      :class="compact ? 'justify-center' : 'px-4'"
    >
      <span class="brand-mark h-8 w-8 shrink-0 bg-ink" aria-hidden="true" />
      <div v-if="!compact" class="min-w-0 flex-1">
        <p class="m-0 truncate text-sm font-700 tracking-tight">Code Zero</p>
        <p class="m-0 text-3xs text-muted font-650">
          {{ $t('common.brand.subtitle') }}
        </p>
      </div>
      <button
        v-if="open"
        ref="closeButton"
        class="-me-2 h-11 w-11 grid shrink-0 place-items-center text-muted transition hover:bg-raised hover:text-ink md:hidden"
        type="button"
        :aria-label="$t('dashboard.nav.close')"
        @click="open = false"
      >
        <Icon aria-hidden="true" class="h-5 w-5" name="lucide:x" />
      </button>
    </div>

    <!-- Everything between the brand and the collapse button scrolls as one, so the account menu
         stays reachable on a short screen, such as a phone held in landscape. -->
    <div class="min-h-0 flex flex-1 flex-col overflow-y-auto overscroll-contain">
      <nav :aria-label="$t('dashboard.nav.aria')" class="flex-1 px-3 py-4">
        <NuxtLink
          v-for="entry in entries"
          :key="entry.key"
          :to="entry.to"
          class="mb-1 h-11 w-full flex items-center border-is-2 text-start text-sm font-600 transition md:h-8.5 md:text-xs"
          :class="[
            compact ? 'justify-center px-0' : 'px-3',
            isActive(entry.to)
              ? 'border-ink bg-raised text-ink'
              : 'border-transparent text-muted hover:bg-raised hover:text-ink',
          ]"
          :aria-current="isActive(entry.to) ? 'page' : undefined"
          :title="compact ? $t(entry.labelKey) : undefined"
          :aria-label="compact ? $t(entry.labelKey) : undefined"
          @click="open = false"
        >
          <Icon
            :name="entry.icon"
            aria-hidden="true"
            class="h-4 w-4 shrink-0"
            :class="[compact ? '' : 'me-2.5', isActive(entry.to) ? 'text-ink' : '']"
          />
          <template v-if="!compact">
            <span class="min-w-0 flex-1 truncate">{{ $t(entry.labelKey) }}</span>
            <CzCountBadge v-if="entry.count" :count="entry.count.value" :tone="entry.count.tone" />
          </template>
        </NuxtLink>
      </nav>

      <!-- The foot stays with the account: the Organization, then the avatar row that opens the
           menu upward. Language, theme and the build live in that menu and in Preferences. -->
      <div class="border-t border-line" :class="compact ? 'px-2 py-3' : 'p-2'">
        <ClientOnly>
          <!-- Always there: Deployment settings live in this section, and a deployment without
               Organizations (the default) has no other way in. The name shows only where
               Organizations are on, as `/api/capabilities` reports at runtime; the auth server
               enforces the same policy regardless. -->
          <NuxtLink
            :to="organizationLink"
            class="mb-1 flex items-center rounded-md text-xs transition hover:bg-raised max-md:h-11 md:h-9"
            :class="compact ? 'justify-center px-0' : 'gap-2.5 px-2'"
            :title="compact ? $t('dashboard.nav.organization') : undefined"
            :aria-label="compact ? $t('dashboard.nav.organization') : undefined"
            @click="open = false"
          >
            <Icon aria-hidden="true" class="h-4 w-4 shrink-0 text-muted" name="lucide:building-2" />
            <template v-if="!compact">
              <span class="text-muted font-600">{{ $t('dashboard.nav.organization') }}</span>
              <span
                v-if="enableOrganizations && activeOrganization"
                class="min-w-0 flex-1 truncate text-end font-650"
              >
                {{ activeOrganization.name }}
              </span>
            </template>
          </NuxtLink>
          <AppAccountMenu :compact="compact" />
        </ClientOnly>
      </div>
    </div>

    <!-- Collapsing only means something while the sidebar is docked. -->
    <div class="border-t border-line p-2 max-md:hidden">
      <button
        class="h-8.5 w-full flex items-center text-xs text-muted font-600 transition hover:bg-raised hover:text-ink"
        :class="compact ? 'justify-center px-0' : 'px-3'"
        type="button"
        :aria-expanded="!collapsed"
        :title="collapsed ? $t('dashboard.nav.expand') : $t('dashboard.nav.collapse')"
        @click="collapsed = !collapsed"
      >
        <Icon
          :name="collapsed ? 'lucide:chevrons-right' : 'lucide:chevrons-left'"
          aria-hidden="true"
          class="h-4 w-4 shrink-0 rtl:scale-x-[-1]"
          :class="compact ? '' : 'me-2.5'"
        />
        <span v-if="!compact">{{ $t('dashboard.nav.collapse') }}</span>
        <span v-else class="sr-only">{{ $t('dashboard.nav.expand') }}</span>
      </button>
    </div>
  </aside>
</template>

<script setup lang="ts">
import { useHotkey } from '@tanstack/vue-hotkeys';

import { navigationEntries, type NavigationKey } from '../../utils/navigation.js';

const collapsed = useSidebarCollapsed();
const open = useSidebarOpen();
const route = useRoute();

// Bound to the document rather than to the drawer, so Escape still closes it after a tap on
// something inside that cannot hold focus. `ignoreInputs: false` for the language picker.
useHotkey(
  'Escape',
  () => {
    open.value = false;
  },
  { enabled: open, ignoreInputs: false },
);

/**
 * Whether the sidebar shows icons only. Collapsing is a desktop preference; the drawer a narrow
 * screen opens always shows the labels, whatever that preference says.
 */
const compact = computed(() => collapsed.value && !open.value);

const capabilities = await useAuthCapabilities();
const enableOrganizations = computed(() => capabilities.value.organizations);

/** Without Organizations the section holds Deployment alone, so the link goes straight there. */
const organizationLink = computed(() =>
  enableOrganizations.value ? '/organization/general' : '/organization/deployment',
);

/** The pages that exist. An entry earns its place when it has somewhere to go. */
const PAGES: ReadonlySet<NavigationKey> = new Set<NavigationKey>([
  'inbox',
  'tasks',
  'repositories',
  'audit',
]);

const { overview } = useDashboardOverview();
const { activeOrganization, refresh } = useOrganizations();

// The count comes from the query the Repositories page reads, so the two cost one request. It is
// null where the deployment has no installation service: a count there would say nothing.
const serviceOn = computed(
  () => capabilities.value.installations && capabilities.value.organizations,
);
const chosenRepositories = useChosenRepositories(() => activeOrganization.value?.id, serviceOn);
const repositoryCount = computed(() =>
  serviceOn.value ? (chosenRepositories.data.value?.length ?? null) : null,
);

const entries = computed(() =>
  navigationEntries({
    overview: overview.value,
    repositories: repositoryCount.value,
    pages: PAGES,
  }),
);

/**
 * Active state is derived from the current route rather than declared per entry, so an entry
 * cannot disagree with the address bar. A page below an entry, such as a Task, keeps it active.
 */
function isActive(to: string): boolean {
  return to === '/' ? route.path === '/' : route.path === to || route.path.startsWith(`${to}/`);
}

const closeButton = useTemplateRef<HTMLButtonElement>('closeButton');

/** Where focus was when the drawer opened, so closing it puts the reader back where they were. */
let returnFocusTo: HTMLElement | undefined;

watch(open, async (isOpen) => {
  if (isOpen) {
    returnFocusTo =
      document.activeElement instanceof HTMLElement ? document.activeElement : undefined;
    await nextTick();
    closeButton.value?.focus();
    return;
  }
  // After the render that lifts `inert` from the page, or the button cannot take focus. The navbar
  // that opened the drawer is gone when it closed by navigating; focus then stays with the new
  // page instead of jumping to a detached button.
  const target = returnFocusTo;
  returnFocusTo = undefined;
  await nextTick();
  if (target?.isConnected) target.focus();
});

// Back and forward navigate without a click on the nav, and should still leave the page visible.
watch(
  () => route.fullPath,
  () => {
    open.value = false;
  },
);

/**
 * Closes the drawer when the window grows past `md`: the sidebar docks there, and the layout
 * would otherwise keep the page inert behind a drawer that no longer exists.
 */
let desktop: MediaQueryList | undefined;

function closeOnDesktop(event: MediaQueryListEvent): void {
  if (event.matches) open.value = false;
}

onMounted(() => {
  // The sidebar mounts once per session, so the Organizations are fetched here rather than per page.
  if (enableOrganizations.value) void refresh();
  desktop = window.matchMedia('(min-width: 48rem)');
  desktop.addEventListener('change', closeOnDesktop);
});

onBeforeUnmount(() => {
  desktop?.removeEventListener('change', closeOnDesktop);
});
</script>

<style scoped>
/* A mask, so the mark takes `ink` and follows the Dashboard's scheme rather than the device's. */
.brand-mark {
  mask: url('/logo-mark.svg') center / contain no-repeat;
}

/* Forced colours repaint a background as the canvas, which hides a masked mark. */
@media (forced-colors: active) {
  .brand-mark {
    background-color: CanvasText;
  }
}
</style>
