import type { FieldAdapter } from './eligibility.js';

interface TextSegment {
  node: Text;
  start: number;
  end: number;
}

const BLOCK_TAGS = new Set([
  'P',
  'DIV',
  'LI',
  'H1',
  'H2',
  'H3',
  'H4',
  'H5',
  'H6',
  'BLOCKQUOTE',
  'PRE',
]);

function buildTextMap(root: HTMLElement): { text: string; segments: TextSegment[] } {
  const segments: TextSegment[] = [];
  const parts: string[] = [];
  let cursor = 0;

  const walk = (node: Node): void => {
    if (node.nodeType === Node.TEXT_NODE) {
      const textNode = node as Text;
      const val = textNode.nodeValue ?? '';
      if (val.length > 0) {
        segments.push({ node: textNode, start: cursor, end: cursor + val.length });
        parts.push(val);
        cursor += val.length;
      }
      return;
    }

    if (node.nodeType !== Node.ELEMENT_NODE) return;
    const el = node as HTMLElement;

    if (el.tagName === 'BR') {
      parts.push('\n');
      cursor += 1;
      return;
    }

    const isBlock = el !== root && BLOCK_TAGS.has(el.tagName);
    if (isBlock && cursor > 0 && parts[parts.length - 1] !== '\n') {
      parts.push('\n');
      cursor += 1;
    }

    for (let i = 0; i < el.childNodes.length; i++) {
      walk(el.childNodes[i]!);
    }

    if (isBlock && cursor > 0 && parts[parts.length - 1] !== '\n') {
      parts.push('\n');
      cursor += 1;
    }
  };

  walk(root);
  return { text: parts.join(''), segments };
}

function createDomRange(
  segments: TextSegment[],
  start: number,
  end: number,
): Range | null {
  if (segments.length === 0 || end <= start) return null;

  let startSeg: TextSegment | undefined;
  let endSeg: TextSegment | undefined;

  for (const seg of segments) {
    if (!startSeg && start >= seg.start && start <= seg.end) {
      startSeg = seg;
    }
    if (end >= seg.start && end <= seg.end) {
      endSeg = seg;
      break;
    }
  }

  if (!startSeg || !endSeg) return null;

  try {
    const range = document.createRange();
    range.setStart(startSeg.node, Math.max(0, start - startSeg.start));
    range.setEnd(endSeg.node, Math.min(endSeg.node.length, end - endSeg.start));
    return range;
  } catch {
    return null;
  }
}

export class ContentEditableAdapter implements FieldAdapter {
  readonly element: HTMLElement;

  constructor(element: HTMLElement) {
    this.element = element;
  }

  getText(): string {
    return buildTextMap(this.element).text;
  }

  getVisibleRect(): DOMRect {
    return this.element.getBoundingClientRect();
  }

  getRectsForRange(start: number, end: number): DOMRect[] {
    const { segments } = buildTextMap(this.element);
    const range = createDomRange(segments, start, end);
    if (!range) return [];

    const elRect = this.element.getBoundingClientRect();
    return Array.from(range.getClientRects())
      .filter((r) => r.width > 0 && r.height > 0)
      .filter(
        (r) =>
          r.bottom > elRect.top &&
          r.top < elRect.bottom &&
          r.right > elRect.left &&
          r.left < elRect.right,
      );
  }

  private applyRangeReplacement(range: Range, replacement: string): boolean {
    this.element.focus();
    const sel = window.getSelection();
    if (sel) {
      sel.removeAllRanges();
      sel.addRange(range);
    }

    // 1. Gold-standard non-destructive insertion compatible with ProseMirror / Draft.js / Lexical / Gmail
    try {
      if (typeof document.execCommand === 'function') {
        const ok = document.execCommand('insertText', false, replacement);
        if (ok) return true;
      }
    } catch {
      // Fall through to synthetic paste
    }

    // 2. Synthetic ClipboardEvent('paste') fallback for strict editors
    try {
      if (typeof DataTransfer !== 'undefined' && typeof ClipboardEvent !== 'undefined') {
        const dt = new DataTransfer();
        dt.setData('text/plain', replacement);
        const pasteEvt = new ClipboardEvent('paste', {
          bubbles: true,
          cancelable: true,
          clipboardData: dt,
        });
        const dispatched = !this.element.dispatchEvent(pasteEvt);
        if (dispatched) return true;
      }
    } catch {
      // Fall through to direct Range replacement
    }

    // 3. Direct DOM Range replacement (final fallback, e.g., jsdom / simple contenteditable)
    range.deleteContents();
    const textNode = document.createTextNode(replacement);
    range.insertNode(textNode);
    if (sel) {
      sel.removeAllRanges();
      const after = document.createRange();
      after.setStartAfter(textNode);
      after.collapse(true);
      sel.addRange(after);
    }
    this.element.dispatchEvent(
      new InputEvent('input', {
        bubbles: true,
        cancelable: false,
        inputType: 'insertReplacementText',
        data: replacement,
      }),
    );
    return true;
  }

  replaceRange(start: number, end: number, replacement: string): boolean {
    const { segments } = buildTextMap(this.element);
    const range = createDomRange(segments, start, end);
    if (!range) return false;
    return this.applyRangeReplacement(range, replacement);
  }

  replaceAll(newText: string): boolean {
    const range = document.createRange();
    range.selectNodeContents(this.element);
    return this.applyRangeReplacement(range, newText);
  }

  destroy(): void {
    // No mirror DOM resources to release
  }
}
