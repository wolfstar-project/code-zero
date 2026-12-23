export type InlinePart = { readonly _tag: 'text' | 'code'; readonly value: string };

const CODE_SPAN = /`([^`]+)`/;

/** Splits a message at its backtick pairs. An unpaired backtick stays as text. */
export function inlineParts(message: string): readonly InlinePart[] {
  // A split on a pattern with one group alternates text and code, so the odd indexes are code.
  return message
    .split(new RegExp(CODE_SPAN, 'g'))
    .map((value, index): InlinePart => ({ _tag: index % 2 === 0 ? 'text' : 'code', value }))
    .filter((part) => part.value !== '');
}
