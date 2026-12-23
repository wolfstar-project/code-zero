import { defineCodeZeroUno, displayText } from '@code-zero/ui';

// The marketing site is read at arm's length rather than scanned, so its rhythm is wider and
// softer than the Dashboard's dense panels, and it opts into the display type steps. Controls are
// 44 px high; colours, radius and control borders follow the shared shortcuts in `@code-zero/ui`.
export default defineCodeZeroUno({
  text: displayText,
  shortcuts: [
    ['shell', 'mx-auto w-full max-w-6xl px-5 sm:px-8'],
    ['section-y', 'py-16 sm:py-24'],
    ['card', 'panel p-6 transition hover:border-muted'],
    ['eyebrow', 'text-base text-muted font-650'],
    ['lede', 'text-base text-muted leading-relaxed sm:text-lg'],
    [
      'btn',
      'h-11 inline-flex items-center justify-center gap-2 rounded-md border px-5 text-base text-ink font-650 transition disabled:cursor-not-allowed disabled:opacity-60',
    ],
    // The one solid control on a screen. Same treatment as the Dashboard's, at 44 px.
    ['btn-primary', 'btn border-ink bg-ink text-canvas hover:bg-ink/88'],
    [
      'btn-icon',
      'h-11 w-11 grid shrink-0 place-items-center rounded-md border border-line-strong bg-raised text-ink transition hover:border-muted',
    ],
    ['input-field', 'h-11 rounded-md border border-line-strong bg-raised px-3 text-base text-ink'],
    ['btn-link', 'text-base text-link'],
  ],
});
