import type { FieldAdapter } from './eligibility.js';

const MIRROR_STYLE_PROPS = [
  'boxSizing',
  'width',
  'paddingTop',
  'paddingRight',
  'paddingBottom',
  'paddingLeft',
  'borderTopWidth',
  'borderRightWidth',
  'borderBottomWidth',
  'borderLeftWidth',
  'borderTopStyle',
  'borderRightStyle',
  'borderBottomStyle',
  'borderLeftStyle',
  'fontStyle',
  'fontVariant',
  'fontWeight',
  'fontStretch',
  'fontSize',
  'lineHeight',
  'fontFamily',
  'letterSpacing',
  'wordSpacing',
  'textAlign',
  'textTransform',
  'textIndent',
  'tabSize',
  'direction',
] as const;

export class TextAreaAdapter implements FieldAdapter {
  readonly element: HTMLTextAreaElement | HTMLInputElement;
  private mirror: HTMLDivElement | null = null;

  constructor(element: HTMLTextAreaElement | HTMLInputElement) {
    this.element = element;
  }

  getText(): string {
    return this.element.value;
  }

  getVisibleRect(): DOMRect {
    return this.element.getBoundingClientRect();
  }

  private ensureMirror(): HTMLDivElement {
    if (this.mirror) return this.mirror;
    const div = document.createElement('div');
    div.setAttribute('aria-hidden', 'true');
    div.style.position = 'fixed';
    div.style.visibility = 'hidden';
    div.style.pointerEvents = 'none';
    div.style.top = '-9999px';
    div.style.left = '-9999px';
    div.style.overflow = 'hidden';
    document.body.appendChild(div);
    this.mirror = div;
    return div;
  }

  getRectsForRange(start: number, end: number): DOMRect[] {
    const value = this.element.value;
    if (start < 0 || end <= start || end > value.length) return [];

    const elRect = this.element.getBoundingClientRect();
    if (elRect.width === 0 || elRect.height === 0) return [];

    const computed = window.getComputedStyle(this.element);
    const mirror = this.ensureMirror();

    for (const prop of MIRROR_STYLE_PROPS) {
      mirror.style[prop] = computed[prop];
    }

    const isInput = this.element instanceof HTMLInputElement;
    mirror.style.whiteSpace = isInput ? 'pre' : 'pre-wrap';
    mirror.style.overflowWrap = isInput ? 'normal' : 'break-word';
    mirror.style.wordBreak = isInput ? 'normal' : 'break-word';
    mirror.style.top = `${elRect.top}px`;
    mirror.style.left = `${elRect.left}px`;
    mirror.style.width = `${elRect.width}px`;
    mirror.style.height = `${elRect.height}px`;

    // Clear and populate mirror with text nodes + target span
    mirror.textContent = '';
    const before = document.createTextNode(value.slice(0, start));
    const span = document.createElement('span');
    span.textContent = value.slice(start, end);
    const after = document.createTextNode(value.slice(end));
    mirror.append(before, span, after);

    mirror.scrollTop = this.element.scrollTop;
    mirror.scrollLeft = this.element.scrollLeft;

    const rawRects = Array.from(span.getClientRects());
    return rawRects
      .filter((r) => r.width > 0 && r.height > 0)
      .filter(
        (r) =>
          r.bottom > elRect.top &&
          r.top < elRect.bottom &&
          r.right > elRect.left &&
          r.left < elRect.right,
      );
  }

  private setNativeValue(nextValue: string): void {
    const proto =
      this.element instanceof HTMLTextAreaElement
        ? HTMLTextAreaElement.prototype
        : HTMLInputElement.prototype;
    const setter = Object.getOwnPropertyDescriptor(proto, 'value')?.set;
    if (setter) {
      setter.call(this.element, nextValue);
    } else {
      this.element.value = nextValue;
    }
  }

  replaceRange(start: number, end: number, replacement: string): boolean {
    const value = this.element.value;
    if (start < 0 || end < start || end > value.length) return false;

    const nextValue = value.slice(0, start) + replacement + value.slice(end);
    this.setNativeValue(nextValue);

    const caretPos = start + replacement.length;
    try {
      this.element.setSelectionRange(caretPos, caretPos);
    } catch {
      // Certain input types (e.g. email in older engines) disallow selection ranges
    }

    this.element.dispatchEvent(
      new InputEvent('input', {
        bubbles: true,
        cancelable: false,
        inputType: 'insertReplacementText',
        data: replacement,
      }),
    );
    this.element.dispatchEvent(new Event('change', { bubbles: true }));
    return true;
  }

  replaceAll(newText: string): boolean {
    this.setNativeValue(newText);
    this.element.dispatchEvent(
      new InputEvent('input', {
        bubbles: true,
        cancelable: false,
        inputType: 'insertReplacementText',
        data: newText,
      }),
    );
    this.element.dispatchEvent(new Event('change', { bubbles: true }));
    return true;
  }

  destroy(): void {
    if (this.mirror) {
      this.mirror.remove();
      this.mirror = null;
    }
  }
}
