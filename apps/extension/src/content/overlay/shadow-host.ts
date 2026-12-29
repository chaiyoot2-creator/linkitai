import type { ToneProfile, WritingIssue } from '@likit/core';
import type { FieldAdapter } from '../adapters/eligibility.js';
import { OVERLAY_CSS } from './styles.js';

export interface OverlayCallbacks {
  onAccept(issue: WritingIssue, replacement: string): void;
  onIgnore(issue: WritingIssue): void;
  onAddToDictionary(word: string): void;
  onRewrite(tone: ToneProfile): void;
  onDisableDomain?(): void;
}

export interface OverlayState {
  issues: WritingIssue[];
  busy: boolean;
  piiMaskedCount: number;
  usedAi: boolean;
  cacheHit: boolean;
  aiError?: string;
  mode: 'local-only' | 'hybrid';
  tone: ToneProfile;
}

export type PillPlacement =
  | 'outside-top'
  | 'outside-bottom'
  | 'outside-right'
  | 'outside-left'
  | 'corner'
  | 'manual';

function hasVisibleFrame(el: HTMLElement): boolean {
  const style = window.getComputedStyle(el);
  const borderWidths = [
    parseFloat(style.borderTopWidth) || 0,
    parseFloat(style.borderRightWidth) || 0,
    parseFloat(style.borderBottomWidth) || 0,
    parseFloat(style.borderLeftWidth) || 0,
  ];
  const borderStyles = [
    style.borderTopStyle,
    style.borderRightStyle,
    style.borderBottomStyle,
    style.borderLeftStyle,
  ];
  const hasBorder = borderWidths.some((w, i) => w > 0 && borderStyles[i] && borderStyles[i] !== 'none');
  if (hasBorder) return true;

  const hasShadow = Boolean(style.boxShadow && style.boxShadow !== 'none');
  if (hasShadow) return true;

  const hasOutline =
    (parseFloat(style.outlineWidth) || 0) > 0 &&
    Boolean(style.outlineStyle && style.outlineStyle !== 'none');
  if (hasOutline) return true;

  const bg = style.backgroundColor;
  const hasBg = Boolean(bg && bg !== 'transparent' && bg !== 'rgba(0, 0, 0, 0)');
  const radius = parseFloat(style.borderRadius) || 0;
  return hasBg && radius > 0;
}

/**
 * Walks up a few tight ancestors to find the outer visual composer box
 * (e.g., rounded/bordered chat bar wrapping a contenteditable/textarea + Send/Emoji buttons)
 * so the floating pill always sits outside the entire chat box, never inside its border
 * or on top of inline action buttons.
 */
export function resolveVisualContainerRect(el: HTMLElement): DOMRect {
  let bestRect = el.getBoundingClientRect();
  if (bestRect.width <= 0 || bestRect.height <= 0) return bestRect;

  const viewportWidth = window.innerWidth || 1280;
  let parent = el.parentElement;
  for (let depth = 0; depth < 4 && parent; depth++) {
    if (parent === document.body || parent === document.documentElement) break;
    const pRect = parent.getBoundingClientRect();
    if (pRect.width <= 0 || pRect.height <= 0) {
      parent = parent.parentElement;
      continue;
    }

    const encloses =
      pRect.left <= bestRect.left + 2 &&
      pRect.right >= bestRect.right - 2 &&
      pRect.top <= bestRect.top + 2 &&
      pRect.bottom >= bestRect.bottom - 2;

    const maxHeight = Math.min(260, Math.max(bestRect.height * 2.4, bestRect.height + 64));
    const maxWidth = Math.min(
      viewportWidth * 0.96,
      Math.max(bestRect.width * 2.2, bestRect.width + 260),
    );

    if (encloses && pRect.height <= maxHeight && pRect.width <= maxWidth && hasVisibleFrame(parent)) {
      bestRect = pRect;
    }
    parent = parent.parentElement;
  }

  return bestRect;
}

export function computePillPosition(
  anchorRect: Pick<DOMRect, 'top' | 'right' | 'bottom' | 'left' | 'width' | 'height'>,
  pillSize: { width: number; height: number },
  viewport: { width: number; height: number },
  manualOffset?: { dx: number; dy: number } | null,
): { left: number; top: number; placement: PillPlacement } {
  const GAP = 6;
  const EDGE = 8;
  const maxLeft = Math.max(EDGE, viewport.width - pillSize.width - EDGE);
  const maxTop = Math.max(EDGE, viewport.height - pillSize.height - EDGE);

  if (manualOffset) {
    return {
      left: clamp(anchorRect.right + manualOffset.dx, EDGE, maxLeft),
      top: clamp(anchorRect.top + manualOffset.dy, EDGE, maxTop),
      placement: 'manual',
    };
  }

  // 1. Outside top-right border (preferred — never overlaps typed text, composer wrappers, or right-side Send/Emoji buttons)
  if (anchorRect.top - GAP - pillSize.height >= EDGE) {
    return {
      left: clamp(anchorRect.right - pillSize.width, EDGE, maxLeft),
      top: anchorRect.top - GAP - pillSize.height,
      placement: 'outside-top',
    };
  }

  // 2. Outside bottom-right border (when field sits near the top edge of viewport)
  if (anchorRect.bottom + GAP + pillSize.height <= viewport.height - EDGE) {
    return {
      left: clamp(anchorRect.right - pillSize.width, EDGE, maxLeft),
      top: anchorRect.bottom + GAP,
      placement: 'outside-bottom',
    };
  }

  // 3. Outside right (for tall editors that span top-to-bottom with horizontal margin)
  if (anchorRect.right + GAP + pillSize.width <= viewport.width - EDGE) {
    return {
      left: anchorRect.right + GAP,
      top: clamp(anchorRect.top, EDGE, maxTop),
      placement: 'outside-right',
    };
  }

  // 4. Outside left
  if (anchorRect.left - GAP - pillSize.width >= EDGE) {
    return {
      left: anchorRect.left - GAP - pillSize.width,
      top: clamp(anchorRect.top, EDGE, maxTop),
      placement: 'outside-left',
    };
  }

  // 5. Fullscreen / tiny-iframe edge-to-edge fallback
  return {
    left: Math.max(EDGE, viewport.width - pillSize.width - EDGE),
    top: EDGE,
    placement: 'corner',
  };
}

function clamp(val: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, val));
}

function stopHostModalDismiss(el: HTMLElement): void {
  // Prevent Radix UI / Headless UI outside-click handlers from closing host dialogs
  el.addEventListener('pointerdown', (e) => e.stopPropagation());
  el.addEventListener('mousedown', (e) => e.stopPropagation());
  el.addEventListener('click', (e) => e.stopPropagation());
}

export class ShadowOverlayHost {
  private host: HTMLElement;
  private shadow: ShadowRoot;
  private layer: HTMLDivElement;
  private underlinesLayer: HTMLDivElement;
  private pill: HTMLButtonElement;
  private popover: HTMLDivElement | null = null;
  private activeIssueId: string | null = null;
  private panelOpen = false;
  private adapter: FieldAdapter | null = null;
  private manualOffset: { dx: number; dy: number } | null = null;
  private isDragging = false;
  private didDrag = false;
  private cleanupDragListeners: (() => void) | null = null;
  private state: OverlayState = {
    issues: [],
    busy: false,
    piiMaskedCount: 0,
    usedAi: false,
    cacheHit: false,
    mode: 'local-only',
    tone: 'business',
  };
  private callbacks: OverlayCallbacks;

  constructor(callbacks: OverlayCallbacks) {
    this.callbacks = callbacks;
    this.host = document.createElement('likit-overlay');
    this.shadow = this.host.attachShadow({ mode: 'open' });

    const style = document.createElement('style');
    style.textContent = OVERLAY_CSS;

    this.layer = document.createElement('div');
    this.layer.className = 'likit-layer';

    this.underlinesLayer = document.createElement('div');

    this.pill = document.createElement('button');
    this.pill.type = 'button';
    this.pill.className = 'likit-pill';
    this.pill.style.display = 'none';
    stopHostModalDismiss(this.pill);
    this.pill.addEventListener('pointerdown', (e) => {
      if (e.button !== 0 || !this.adapter) return;
      this.didDrag = false;
      this.isDragging = true;
      const startX = e.clientX;
      const startY = e.clientY;
      const pillRect = this.pill.getBoundingClientRect();
      const originLeft = pillRect.left;
      const originTop = pillRect.top;
      const anchorRect = resolveVisualContainerRect(this.adapter.element);
      const pillWidth = this.pill.offsetWidth || 72;
      const pillHeight = this.pill.offsetHeight || 22;

      const onMove = (moveEvent: PointerEvent) => {
        const dx = moveEvent.clientX - startX;
        const dy = moveEvent.clientY - startY;
        if (!this.didDrag && Math.hypot(dx, dy) > 4) {
          this.didDrag = true;
          this.pill.classList.add('likit-pill--dragging');
        }
        if (!this.didDrag) return;
        const nextLeft = clamp(originLeft + dx, 8, Math.max(8, window.innerWidth - pillWidth - 8));
        const nextTop = clamp(originTop + dy, 8, Math.max(8, window.innerHeight - pillHeight - 8));
        this.manualOffset = {
          dx: nextLeft - anchorRect.right,
          dy: nextTop - anchorRect.top,
        };
        this.pill.style.left = `${nextLeft}px`;
        this.pill.style.top = `${nextTop}px`;
      };

      const onUp = () => {
        this.isDragging = false;
        this.pill.classList.remove('likit-pill--dragging');
        window.removeEventListener('pointermove', onMove);
        window.removeEventListener('pointerup', onUp);
        window.removeEventListener('pointercancel', onUp);
        this.cleanupDragListeners = null;
      };

      this.cleanupDragListeners?.();
      window.addEventListener('pointermove', onMove);
      window.addEventListener('pointerup', onUp);
      window.addEventListener('pointercancel', onUp);
      this.cleanupDragListeners = onUp;
    });
    this.pill.addEventListener('click', () => {
      if (this.didDrag) {
        this.didDrag = false;
        return;
      }
      this.activeIssueId = null;
      this.panelOpen = !this.panelOpen;
      this.renderPopover();
    });
    this.pill.addEventListener('dblclick', (e) => {
      e.preventDefault();
      this.manualOffset = null;
      this.render();
    });

    this.layer.append(this.underlinesLayer, this.pill);
    this.shadow.append(style, this.layer);
    document.documentElement.appendChild(this.host);
  }

  attach(adapter: FieldAdapter): void {
    if (this.adapter?.element !== adapter.element) {
      this.manualOffset = null;
    }
    this.adapter = adapter;
    this.activeIssueId = null;
    this.panelOpen = false;
    this.render();
  }

  isInteracting(): boolean {
    return this.panelOpen || this.activeIssueId !== null || this.isDragging;
  }

  detach(): void {
    this.adapter = null;
    this.activeIssueId = null;
    this.panelOpen = false;
    this.underlinesLayer.textContent = '';
    this.pill.style.display = 'none';
    this.closePopover();
  }

  update(nextState: Partial<OverlayState>): void {
    this.state = { ...this.state, ...nextState };
    if (this.activeIssueId && !this.state.issues.some((i) => i.id === this.activeIssueId)) {
      this.activeIssueId = null;
    }
    this.render();
  }

  reposition(): void {
    this.render();
  }

  private closePopover(): void {
    if (this.popover) {
      this.popover.remove();
      this.popover = null;
    }
  }

  private render(): void {
    this.underlinesLayer.textContent = '';
    if (!this.adapter || !this.adapter.element.isConnected) {
      this.pill.style.display = 'none';
      this.closePopover();
      return;
    }

    const fieldRect = this.adapter.getVisibleRect();
    if (fieldRect.width < 20 || fieldRect.height < 16) {
      this.pill.style.display = 'none';
      this.closePopover();
      return;
    }

    const anchorRect = resolveVisualContainerRect(this.adapter.element);

    // 1. Render color-coded underlines
    let activeAnchorRect: DOMRect | null = null;
    for (const issue of this.state.issues) {
      const rects = this.adapter.getRectsForRange(issue.start, issue.end);
      for (const rect of rects) {
        const line = document.createElement('div');
        const variant =
          issue.source === 'ai'
            ? 'ai'
            : issue.severity === 'error'
              ? 'error'
              : issue.severity === 'warning'
                ? 'warning'
                : 'suggestion';
        line.className = `likit-underline likit-underline--${variant}`;
        line.style.left = `${rect.left}px`;
        line.style.top = `${rect.bottom - 3}px`;
        line.style.width = `${Math.max(8, rect.width)}px`;
        line.setAttribute('role', 'button');
        line.setAttribute('aria-label', issue.titleTh);
        stopHostModalDismiss(line);
        line.addEventListener('click', () => {
          this.panelOpen = false;
          this.activeIssueId = this.activeIssueId === issue.id ? null : issue.id;
          this.renderPopover(rect);
        });
        this.underlinesLayer.appendChild(line);

        if (issue.id === this.activeIssueId && !activeAnchorRect) {
          activeAnchorRect = rect;
        }
      }
    }

    // 2. Render discreet floating status pill
    const errCount = this.state.issues.length;
    const hasError = this.state.issues.some((i) => i.severity === 'error');
    const hasAiFailure =
      this.state.mode === 'hybrid' && Boolean(this.state.aiError) && !this.state.busy;
    const dotClass = this.state.busy
      ? 'likit-pill__dot--busy'
      : hasAiFailure
        ? 'likit-pill__dot--issues'
        : errCount === 0
          ? ''
          : hasError
            ? 'likit-pill__dot--error'
            : 'likit-pill__dot--issues';

    this.pill.textContent = '';
    const dot = document.createElement('span');
    dot.className = `likit-pill__dot ${dotClass}`;
    const label = document.createElement('span');
    label.textContent = this.state.busy
      ? 'Likit...'
      : hasAiFailure
        ? errCount === 0
          ? 'Likit !'
          : `Likit ${errCount} !`
        : errCount === 0
          ? 'Likit ✓'
          : `Likit ${errCount}`;
    const dragHint = 'ลากย้ายตำแหน่งได้ · ดับเบิลคลิกเพื่อรีเซ็ต';
    this.pill.title = hasAiFailure
      ? `AI เชื่อมต่อไม่ได้: ${this.state.aiError} (${dragHint})`
      : `Likit AI (${dragHint})`;
    this.pill.append(dot, label);

    this.pill.style.display = 'inline-flex';
    const pillSize = {
      width: this.pill.offsetWidth || 72,
      height: this.pill.offsetHeight || 22,
    };
    const pos = computePillPosition(
      anchorRect,
      pillSize,
      { width: window.innerWidth, height: window.innerHeight },
      this.manualOffset,
    );
    if (
      pos.placement === 'corner' &&
      errCount === 0 &&
      !this.state.busy &&
      !hasAiFailure &&
      anchorRect.height < 80
    ) {
      this.pill.style.display = 'none';
      this.closePopover();
      return;
    }
    this.pill.style.left = `${pos.left}px`;
    this.pill.style.top = `${pos.top}px`;

    // 3. Keep popover aligned
    if (this.activeIssueId && activeAnchorRect) {
      this.renderPopover(activeAnchorRect);
    } else if (this.panelOpen) {
      this.renderPopover();
    } else {
      this.closePopover();
    }
  }

  private renderPopover(anchorRect?: DOMRect): void {
    this.closePopover();
    if (!this.adapter) return;

    if (this.activeIssueId) {
      const issue = this.state.issues.find((i) => i.id === this.activeIssueId);
      if (!issue) return;
      this.popover = this.buildIssueCard(issue, anchorRect ?? this.adapter.getVisibleRect());
      this.layer.appendChild(this.popover);
      return;
    }

    if (this.panelOpen) {
      this.popover = this.buildSummaryPanel(this.pill.getBoundingClientRect());
      this.layer.appendChild(this.popover);
    }
  }

  private positionCard(card: HTMLDivElement, anchor: DOMRect, estimatedHeight = 200): void {
    const left = clamp(anchor.left, 12, Math.max(12, window.innerWidth - 326));
    const belowTop = anchor.bottom + 8;
    const top =
      belowTop + estimatedHeight <= window.innerHeight - 12
        ? belowTop
        : Math.max(12, anchor.top - estimatedHeight - 8);
    card.style.left = `${left}px`;
    card.style.top = `${top}px`;
  }

  private buildIssueCard(issue: WritingIssue, anchor: DOMRect): HTMLDivElement {
    const card = document.createElement('div');
    card.className = 'likit-card';
    stopHostModalDismiss(card);

    const head = document.createElement('div');
    head.className = 'likit-card__head';

    const badge = document.createElement('span');
    badge.className = `likit-badge likit-badge--${issue.source}`;
    badge.textContent =
      issue.source === 'ai' ? `AI · ${issue.category}` : `Local · ${issue.category}`;

    const closeBtn = document.createElement('button');
    closeBtn.type = 'button';
    closeBtn.className = 'likit-close';
    closeBtn.textContent = '×';
    closeBtn.addEventListener('click', () => {
      this.activeIssueId = null;
      this.closePopover();
    });
    head.append(badge, closeBtn);

    const title = document.createElement('p');
    title.className = 'likit-title';
    title.textContent = issue.titleTh;

    const desc = document.createElement('p');
    desc.className = 'likit-desc';
    desc.textContent = issue.explanationTh;

    const diff = document.createElement('div');
    diff.className = 'likit-diff';
    const orig = document.createElement('span');
    orig.className = 'likit-orig';
    orig.textContent = issue.original;
    diff.appendChild(orig);

    for (const replacement of issue.replacements) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'likit-btn';
      btn.textContent = replacement;
      btn.addEventListener('click', () => {
        this.activeIssueId = null;
        this.closePopover();
        this.callbacks.onAccept(issue, replacement);
      });
      diff.appendChild(btn);
    }

    const actions = document.createElement('div');
    actions.className = 'likit-actions';

    const dictBtn = document.createElement('button');
    dictBtn.type = 'button';
    dictBtn.className = 'likit-btn likit-btn--ghost';
    dictBtn.textContent = '+ พจนานุกรม';
    dictBtn.addEventListener('click', () => {
      this.activeIssueId = null;
      this.closePopover();
      this.callbacks.onAddToDictionary(issue.original);
    });

    const ignoreBtn = document.createElement('button');
    ignoreBtn.type = 'button';
    ignoreBtn.className = 'likit-btn likit-btn--ghost';
    ignoreBtn.textContent = 'ข้าม';
    ignoreBtn.addEventListener('click', () => {
      this.activeIssueId = null;
      this.closePopover();
      this.callbacks.onIgnore(issue);
    });

    actions.append(dictBtn, ignoreBtn);
    card.append(head, title, desc, diff, actions);
    this.positionCard(card, anchor, 180);
    return card;
  }

  private buildSummaryPanel(anchor: DOMRect): HTMLDivElement {
    const card = document.createElement('div');
    card.className = 'likit-card';
    stopHostModalDismiss(card);

    const head = document.createElement('div');
    head.className = 'likit-card__head';

    const badge = document.createElement('span');
    badge.className = `likit-badge likit-badge--${this.state.mode === 'hybrid' ? 'ai' : 'local'}`;
    badge.textContent =
      this.state.mode === 'hybrid'
        ? this.state.cacheHit
          ? 'Hybrid AI (Cached)'
          : 'Hybrid AI'
        : 'Local-Only (Offline)';

    const closeBtn = document.createElement('button');
    closeBtn.type = 'button';
    closeBtn.className = 'likit-close';
    closeBtn.textContent = '×';
    closeBtn.addEventListener('click', () => {
      this.panelOpen = false;
      this.closePopover();
    });
    head.append(badge, closeBtn);

    const title = document.createElement('p');
    title.className = 'likit-title';
    title.textContent =
      this.state.issues.length === 0
        ? 'ไม่พบข้อผิดพลาด'
        : `พบ ${this.state.issues.length} จุดที่ควรปรับปรุง`;

    const meta = document.createElement('p');
    meta.className = 'likit-meta';
    meta.textContent =
      this.state.piiMaskedCount > 0
        ? `PII Shield ปกปิดข้อมูลอ่อนไหว ${this.state.piiMaskedCount} จุดก่อนส่ง AI`
        : 'ข้อมูลของคุณถูกตรวจด้วยเอนจิน Local-First';

    card.append(head, title, meta);

    if (this.state.aiError) {
      const err = document.createElement('div');
      err.className = 'likit-error';
      err.textContent = `AI Fallback (ใช้กฎ Local แทน): ${this.state.aiError}`;
      card.appendChild(err);
    }

    if (this.state.issues.length > 0) {
      const list = document.createElement('div');
      list.className = 'likit-list';
      for (const issue of this.state.issues.slice(0, 12)) {
        const item = document.createElement('button');
        item.type = 'button';
        item.className = 'likit-list-item';
        item.textContent = `${issue.original} → ${issue.replacements[0] ?? ''} (${issue.titleTh})`;
        item.addEventListener('click', () => {
          this.panelOpen = false;
          this.activeIssueId = issue.id;
          this.renderPopover();
        });
        list.appendChild(item);
      }
      card.appendChild(list);
    }

    const rewriteBtn = document.createElement('button');
    rewriteBtn.type = 'button';
    rewriteBtn.className = 'likit-btn likit-btn--ai';
    rewriteBtn.textContent = `ปรับเรียบเรียงทั้งข้อความ (AI · ${this.state.tone})`;
    rewriteBtn.addEventListener('click', () => {
      this.panelOpen = false;
      this.closePopover();
      this.callbacks.onRewrite(this.state.tone);
    });
    card.appendChild(rewriteBtn);

    if (this.callbacks.onDisableDomain && window.location.hostname) {
      const actions = document.createElement('div');
      actions.className = 'likit-actions';
      actions.style.marginTop = '8px';

      const disableBtn = document.createElement('button');
      disableBtn.type = 'button';
      disableBtn.className = 'likit-btn likit-btn--ghost';
      disableBtn.textContent = `ปิดบน ${window.location.hostname}`;
      disableBtn.addEventListener('click', () => {
        this.panelOpen = false;
        this.closePopover();
        this.callbacks.onDisableDomain?.();
      });
      actions.appendChild(disableBtn);
      card.appendChild(actions);
    }

    this.positionCard(card, anchor, Math.min(360, 170 + this.state.issues.length * 36));
    return card;
  }

  destroy(): void {
    this.cleanupDragListeners?.();
    this.detach();
    this.host.remove();
  }
}
