export const OVERLAY_CSS = `
:host {
  all: initial;
  position: fixed;
  inset: 0;
  z-index: 2147483640;
  pointer-events: none;
  font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", "Noto Sans Thai", "Leelawadee UI", sans-serif;
}

.likit-layer {
  position: fixed;
  inset: 0;
  pointer-events: none;
}

.likit-underline {
  position: fixed;
  height: 4px;
  pointer-events: auto;
  cursor: pointer;
  border-radius: 2px;
  transition: background-color 0.12s ease;
}

.likit-underline--error {
  border-bottom: 2.5px solid #ef4444;
  background: rgba(239, 68, 68, 0.08);
}

.likit-underline--warning {
  border-bottom: 2.5px solid #f59e0b;
  background: rgba(245, 158, 11, 0.08);
}

.likit-underline--suggestion {
  border-bottom: 2px dashed #0ea5e9;
  background: rgba(14, 165, 233, 0.06);
}

.likit-underline--ai {
  border-bottom: 2px solid #8b5cf6;
  background: rgba(139, 92, 246, 0.08);
}

.likit-underline:hover {
  filter: brightness(0.95);
  background: rgba(15, 118, 110, 0.14);
}

.likit-pill {
  position: fixed;
  pointer-events: auto;
  display: inline-flex;
  align-items: center;
  gap: 5px;
  height: 22px;
  padding: 0 8px;
  border-radius: 999px;
  background: #0f172a;
  color: #f8fafc;
  font-size: 10.5px;
  font-weight: 600;
  line-height: 1;
  box-shadow: 0 2px 10px rgba(15, 23, 42, 0.2);
  border: 1px solid rgba(255, 255, 255, 0.14);
  cursor: grab;
  opacity: 0.86;
  user-select: none;
  touch-action: none;
  transition: transform 0.12s ease, background 0.12s ease, opacity 0.12s ease;
}

.likit-pill:hover {
  transform: translateY(-1px);
  background: #1e293b;
  opacity: 1;
}

.likit-pill--dragging {
  cursor: grabbing;
  opacity: 1;
  transition: none;
}

.likit-pill__dot {
  width: 7px;
  height: 7px;
  border-radius: 50%;
  background: #10b981;
}

.likit-pill__dot--issues {
  background: #f59e0b;
}

.likit-pill__dot--error {
  background: #ef4444;
}

.likit-pill__dot--busy {
  background: #38bdf8;
  animation: likit-pulse 1s infinite ease-in-out;
}

@keyframes likit-pulse {
  0%, 100% { opacity: 0.45; }
  50% { opacity: 1; }
}

.likit-card {
  position: fixed;
  pointer-events: auto;
  width: 310px;
  max-width: calc(100vw - 24px);
  background: #ffffff;
  color: #0f172a;
  border: 1px solid #e2e8f0;
  border-radius: 12px;
  box-shadow: 0 12px 32px rgba(15, 23, 42, 0.18);
  padding: 12px;
  font-size: 12.5px;
  line-height: 1.45;
}

.likit-card__head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  margin-bottom: 6px;
}

.likit-badge {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  padding: 2px 7px;
  border-radius: 999px;
  font-size: 10.5px;
  font-weight: 600;
  letter-spacing: 0.01em;
}

.likit-badge--local {
  background: #ecfdf5;
  color: #047857;
}

.likit-badge--ai {
  background: #f5f3ff;
  color: #6d28d9;
}

.likit-close {
  border: none;
  background: transparent;
  color: #64748b;
  font-size: 15px;
  line-height: 1;
  cursor: pointer;
  padding: 2px 4px;
}

.likit-title {
  font-weight: 700;
  font-size: 13px;
  color: #0f172a;
  margin: 0 0 3px;
}

.likit-desc {
  color: #475569;
  font-size: 12px;
  margin: 0 0 8px;
}

.likit-diff {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px;
  margin-bottom: 10px;
}

.likit-orig {
  font-size: 11.5px;
  color: #b91c1c;
  text-decoration: line-through;
  background: #fef2f2;
  padding: 2px 6px;
  border-radius: 6px;
}

.likit-btn {
  border: 1px solid #0f766e;
  background: #0f766e;
  color: #ffffff;
  font-size: 12px;
  font-weight: 600;
  padding: 4px 10px;
  border-radius: 7px;
  cursor: pointer;
}

.likit-btn:hover {
  background: #115e59;
}

.likit-btn--ghost {
  background: #f8fafc;
  color: #334155;
  border-color: #cbd5e1;
  font-weight: 500;
  font-size: 11.5px;
  padding: 4px 8px;
}

.likit-btn--ghost:hover {
  background: #e2e8f0;
}

.likit-btn--ai {
  background: #6d28d9;
  border-color: #6d28d9;
  width: 100%;
  margin-top: 6px;
}

.likit-btn--ai:hover {
  background: #5b21b6;
}

.likit-actions {
  display: flex;
  align-items: center;
  justify-content: flex-end;
  gap: 6px;
  border-top: 1px solid #f1f5f9;
  padding-top: 8px;
}

.likit-list {
  max-height: 220px;
  overflow-y: auto;
  display: flex;
  flex-direction: column;
  gap: 6px;
  margin-top: 8px;
}

.likit-list-item {
  border: 1px solid #e2e8f0;
  border-radius: 8px;
  padding: 7px 9px;
  cursor: pointer;
  background: #f8fafc;
  text-align: left;
}

.likit-list-item:hover {
  border-color: #0f766e;
  background: #f0fdfa;
}

.likit-meta {
  font-size: 11px;
  color: #64748b;
  margin-top: 4px;
}

.likit-error {
  font-size: 11px;
  color: #b91c1c;
  background: #fef2f2;
  border-radius: 6px;
  padding: 5px 8px;
  margin-top: 6px;
}
`;
