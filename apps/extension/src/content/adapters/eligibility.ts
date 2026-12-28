export interface FieldAdapter {
  readonly element: HTMLElement;
  getText(): string;
  getRectsForRange(start: number, end: number): DOMRect[];
  replaceRange(start: number, end: number, replacement: string): boolean;
  replaceAll(newText: string): boolean;
  getVisibleRect(): DOMRect;
  destroy(): void;
}

const EXCLUDED_INPUT_TYPES = new Set([
  'password',
  'hidden',
  'number',
  'date',
  'datetime-local',
  'month',
  'time',
  'week',
  'color',
  'range',
  'checkbox',
  'radio',
  'file',
  'submit',
  'button',
  'reset',
  'image',
  'tel',
  'url',
]);

export function isEligibleElement(el: EventTarget | null): el is HTMLElement {
  if (!(el instanceof HTMLElement)) return false;
  if (el.closest('likit-overlay')) return false;
  if (el.dataset.likit === 'false' || el.dataset.gramm === 'false') return false;
  if (el.getAttribute('aria-hidden') === 'true') return false;

  const autoComplete = (el.getAttribute('autocomplete') ?? '').toLowerCase();
  if (autoComplete.includes('cc-') || autoComplete === 'one-time-code' || autoComplete === 'current-password' || autoComplete === 'new-password') {
    return false;
  }

  if (el instanceof HTMLTextAreaElement) {
    return !el.readOnly && !el.disabled;
  }

  if (el instanceof HTMLInputElement) {
    if (EXCLUDED_INPUT_TYPES.has(el.type.toLowerCase())) return false;
    return !el.readOnly && !el.disabled;
  }

  if (el.isContentEditable || el.getAttribute('contenteditable') === 'true' || el.getAttribute('contenteditable') === '') {
    return true;
  }

  return false;
}
