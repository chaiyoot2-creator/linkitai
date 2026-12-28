import type { ToneProfile, WritingIssue } from '@likit/core';
import type { FieldAdapter } from '../adapters/eligibility.js';
import { OVERLAY_CSS } from './styles.js';

export interface OverlayCallbacks {
  onAccept(issue: WritingIssue, replacement: string): void;
  onIgnore(issue: WritingIssue): void;
  onAddToDictionary(word: string): void;
  onRewrite(tone: ToneProfile): void;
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
    this.pill.addEventListener('click', () => {
      this.activeIssueId = null;
      this.panelOpen = !this.panelOpen;
      this.renderPopover();
    });

    this.layer.append(this.underlinesLayer, this.pill);
    this.shadow.append(style, this.layer);
    document.documentElement.appendChild(this.host);
  }

  attach(adapter: FieldAdapter): void {
    this.adapter = adapter;
    this.activeIssueId = null;
    this.panelOpen = false;
    this.render();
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
    if (!this.adapter) {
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
    this.pill.title = hasAiFailure
      ? `AI เชื่อมต่อไม่ได้: ${this.state.aiError}`
      : 'Likit AI';
    this.pill.append(dot, label);

    const pillLeft = clamp(fieldRect.right - 84, 8, window.innerWidth - 96);
    const pillTop = clamp(fieldRect.bottom - 32, 8, window.innerHeight - 36);
    this.pill.style.left = `${pillLeft}px`;
    this.pill.style.top = `${pillTop}px`;
    this.pill.style.display = 'inline-flex';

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

    this.positionCard(card, anchor, Math.min(340, 140 + this.state.issues.length * 36));
    return card;
  }

  destroy(): void {
    this.detach();
    this.host.remove();
  }
}
