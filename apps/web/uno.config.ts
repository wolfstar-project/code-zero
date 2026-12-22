import { defineCodeZeroUno } from '@code-zero/ui';

// The Dashboard is dense: 34 px controls and 13 px body text (`text-xs`). Colours, focus, the
// shared control shortcuts and the dev-time checkers come from `@code-zero/ui` (see its DESIGN.md).
export default defineCodeZeroUno({
  // `text-xs` is the Dashboard body size, 13 px, one step above the default 12 px.
  text: { xs: { fontSize: '0.8125rem', lineHeight: '1.125rem' } },
  shortcuts: [
    [
      'section-title',
      'h-11 flex items-center justify-between border-b border-line px-3.5 font-650',
    ],
    ['label-upper', 'text-4xs text-muted font-700'],
    [
      'btn',
      'h-8.5 flex items-center justify-center border text-xs text-ink font-650 transition disabled:cursor-wait disabled:opacity-60',
    ],
    // The one solid control on a screen: queue a Task, approve a Task. Same treatment as the
    // marketing site's primary action, at the Dashboard's density.
    ['btn-primary', 'btn rounded-md border-ink bg-ink text-canvas hover:bg-ink/88'],
    ['btn-link', 'text-xs text-link'],
  ],
});
