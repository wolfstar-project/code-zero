import { useHotkeys, useHotkeySequences } from '@tanstack/vue-hotkeys';
import { useEventListener } from '@vueuse/core';
// Imported explicitly rather than relying on Nuxt auto-imports: the package's plain `tsc` pass
// checks `app/**/*.ts` without the generated auto-import declarations that `vue-tsc` sees.
// `useRouter` comes from `nuxt/app` rather than `vue-router`, which is not a direct dependency
// here and so does not resolve in that pass.
import { useRouter, useState } from 'nuxt/app';
import type { Ref } from 'vue';

import { createChordTracker } from '../utils/chord';
import { useSidebarCollapsed } from './useSidebarCollapsed';

/**
 * One row of the shortcut sheet.
 *
 * `chords` is what the reader presses: a single entry is a plain hotkey, more than one is a
 * sequence pressed in order. The strings are TanStack Hotkeys syntax, which is also what
 * `formatForDisplay` renders, so the sheet can never drift from what is actually registered.
 */
export interface AppShortcut {
  chords: readonly string[];
  labelKey: string;
}

/**
 * Every shortcut the dashboard binds, in the order the sheet lists them.
 *
 * Kept as one table rather than declared at each call site because the help sheet is only useful
 * if it is exhaustive, and a shortcut registered somewhere this list does not know about is a
 * shortcut nobody can discover. The page-scoped rows are registered by their own page and do
 * nothing elsewhere; they are listed here so `?` answers "what can I press" for the whole app.
 */
export const APP_SHORTCUTS: readonly AppShortcut[] = [
  { chords: ['G', 'I'], labelKey: 'dashboard.shortcuts.inbox' },
  { chords: ['G', 'C'], labelKey: 'dashboard.shortcuts.inboxAlias' },
  { chords: ['G', 'T'], labelKey: 'dashboard.shortcuts.tasks' },
  { chords: ['G', 'R'], labelKey: 'dashboard.shortcuts.repositories' },
  { chords: ['G', 'L'], labelKey: 'dashboard.shortcuts.audit' },
  { chords: ['G', 'A'], labelKey: 'dashboard.shortcuts.auditAlias' },
  { chords: ['G', 'O'], labelKey: 'dashboard.shortcuts.organization' },
  { chords: ['G', 'S'], labelKey: 'dashboard.shortcuts.settings' },
  { chords: ['B'], labelKey: 'dashboard.shortcuts.sidebar' },
  { chords: ['Shift+/'], labelKey: 'dashboard.shortcuts.help' },
  { chords: ['R'], labelKey: 'dashboard.shortcuts.refresh' },
  { chords: ['/'], labelKey: 'dashboard.shortcuts.filter' },
  { chords: ['J'], labelKey: 'dashboard.shortcuts.next' },
  { chords: ['K'], labelKey: 'dashboard.shortcuts.previous' },
  { chords: ['M'], labelKey: 'dashboard.shortcuts.more' },
];

/** The pause the hotkeys library allows between the two keys of a sequence. */
const CHORD_TIMEOUT_MS = 1000;

const chords = createChordTracker({
  prefix: 'g',
  ends: APP_SHORTCUTS.filter((shortcut) => shortcut.chords.length === 2).map(
    (shortcut) => shortcut.chords[1] ?? '',
  ),
  timeoutMs: CHORD_TIMEOUT_MS,
});

/**
 * Whether the key being handled ends a chord, such as the `r` of `g r`.
 *
 * A page that binds a letter alone must call this in its callback, not in `enabled`: the library
 * reads `enabled` when its dependencies change, not on each key. While it is true the chord
 * belongs to the shell and the page is about to unmount. Without the check `g r` also refreshes
 * the page it leaves.
 */
export function endsChord(): boolean {
  return chords.endsChord();
}

/** Whether the shortcut sheet is open; shared so any surface can toggle it. */
export function useShortcutsDialog(): Ref<boolean> {
  return useState<boolean>('shortcuts-dialog', () => false);
}

/**
 * Whether a native modal `dialog` (such as the new-task form) is open.
 *
 * `showModal()` makes the rest of the document inert, but document-wide shortcuts still fire: `g a`
 * would navigate away and discard a draft, and `?` would open the sheet behind the modal. Every
 * binding outside the modal stands down while this is set; the modal component sets it.
 */
export function useModalDialogOpen(): Ref<boolean> {
  return useState<boolean>('modal-dialog-open', () => false);
}

/**
 * Binds the shortcuts that work on every dashboard page.
 *
 * Called from the default layout rather than from a plugin, so the bindings live and die with the
 * dashboard shell: the sign-in pages use a different layout and should not answer to `g a`.
 * Registration happens on the client only — the composables attach to `document`, which does not
 * exist during SSR.
 */
export function useAppShortcuts(): void {
  const router = useRouter();
  const collapsed = useSidebarCollapsed();
  const dialogOpen = useShortcutsDialog();
  const modalOpen = useModalDialogOpen();

  // Capture phase on the window, so the tracker sees each key before any binding does.
  useEventListener('keydown', (event) => chords.observe(event), { capture: true });

  // Gated on the sheet being closed: it is a modal overlay, and without the guard `g a`/`g c`
  // would still navigate and `b` would still move the sidebar out from under it while the reader
  // is looking at the sheet instead of the page it would obscure.
  const notWhileDialogOpen = { enabled: () => !dialogOpen.value && !modalOpen.value };

  // Vim-style prefixes: `g` then the page's initial. A sequence rather than a bare letter because
  // single letters are the scarce namespace, and navigation is the least frequent action here.
  useHotkeySequences(
    [
      { sequence: ['G', 'I'], callback: () => void router.push('/') },
      { sequence: ['G', 'C'], callback: () => void router.push('/') },
      { sequence: ['G', 'T'], callback: () => void router.push('/tasks') },
      { sequence: ['G', 'R'], callback: () => void router.push('/repositories') },
      { sequence: ['G', 'L'], callback: () => void router.push('/audit') },
      { sequence: ['G', 'A'], callback: () => void router.push('/audit') },
      { sequence: ['G', 'O'], callback: () => void router.push('/organization') },
      { sequence: ['G', 'S'], callback: () => void router.push('/settings/profile') },
    ],
    notWhileDialogOpen,
  );

  useHotkeys([
    {
      hotkey: 'B',
      callback: () => {
        collapsed.value = !collapsed.value;
      },
      options: notWhileDialogOpen,
    },
    {
      // Object form because the `Hotkey` string union does not enumerate Shift with punctuation;
      // `?` is Shift+/ on the layouts this dashboard targets. Left ungated, unlike the bindings
      // above: it is also how the sheet closes, so disabling it while open would trap the reader.
      hotkey: { key: '/', shift: true },
      callback: () => {
        dialogOpen.value = !dialogOpen.value;
      },
      // A native modal would leave the sheet inert behind it.
      options: { enabled: () => !modalOpen.value },
    },
  ]);
}
