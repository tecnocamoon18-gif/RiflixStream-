import { useEffect } from 'react';

interface TvRemoteOptions {
  enabled?: boolean;
  onBack?: () => boolean | void;
}

type Direction = 'up' | 'down' | 'left' | 'right';

const FOCUSABLE_SELECTOR = [
  'button:not([disabled])',
  'a[href]',
  'select:not([disabled])',
  'input:not([disabled]):not([type="hidden"])',
  '[tabindex]:not([tabindex="-1"])',
].join(',');

function isVisible(el: HTMLElement): boolean {
  if (el.offsetParent === null && getComputedStyle(el).position !== 'fixed') {
    return false;
  }
  const style = getComputedStyle(el);
  if (style.visibility === 'hidden' || style.display === 'none' || style.opacity === '0') {
    return false;
  }
  const rect = el.getBoundingClientRect();
  return rect.width > 4 && rect.height > 4;
}

function getActiveScope(): HTMLElement | Document {
  const dialogs = Array.from(
    document.querySelectorAll<HTMLElement>('[role="dialog"][aria-modal="true"]')
  ).filter(isVisible);
  if (dialogs.length > 0) {
    return dialogs[dialogs.length - 1];
  }
  return document;
}

function getFocusableElements(scope: HTMLElement | Document): HTMLElement[] {
  return Array.from(scope.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR)).filter(
    (el) => !el.hasAttribute('aria-hidden') && isVisible(el)
  );
}

function findNextInDirection(
  current: HTMLElement,
  candidates: HTMLElement[],
  dir: Direction
): HTMLElement | null {
  const from = current.getBoundingClientRect();
  const cx = from.left + from.width / 2;
  const cy = from.top + from.height / 2;

  let best: HTMLElement | null = null;
  let bestScore = Infinity;

  for (const el of candidates) {
    if (el === current) continue;
    const rect = el.getBoundingClientRect();
    const tx = rect.left + rect.width / 2;
    const ty = rect.top + rect.height / 2;

    const dx = tx - cx;
    const dy = ty - cy;

    let primary = 0;
    let secondary = 0;
    let overlapBonus = 0;

    if (dir === 'right') {
      if (dx <= 6) continue;
      primary = dx;
      secondary = Math.abs(dy);
      if (rect.top < from.bottom && rect.bottom > from.top) overlapBonus = -120;
    } else if (dir === 'left') {
      if (dx >= -6) continue;
      primary = -dx;
      secondary = Math.abs(dy);
      if (rect.top < from.bottom && rect.bottom > from.top) overlapBonus = -120;
    } else if (dir === 'down') {
      if (dy <= 6) continue;
      primary = dy;
      secondary = Math.abs(dx);
      if (rect.left < from.right && rect.right > from.left) overlapBonus = -120;
    } else if (dir === 'up') {
      if (dy >= -6) continue;
      primary = -dy;
      secondary = Math.abs(dx);
      if (rect.left < from.right && rect.right > from.left) overlapBonus = -120;
    }

    // Strongly favor aligned items on the same row/column before jumping diagonally
    const score = primary + secondary * 2.4 + overlapBonus;
    if (score < bestScore) {
      bestScore = score;
      best = el;
    }
  }

  return best;
}

export function useTvRemoteNavigation({ enabled = true, onBack }: TvRemoteOptions = {}) {
  useEffect(() => {
    if (!enabled) return;

    const handleKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const tag = target?.tagName?.toLowerCase();
      const inputType = target instanceof HTMLInputElement ? target.type.toLowerCase() : '';
      const isTextInput =
        (tag === 'input' && inputType !== 'range' && inputType !== 'button' && inputType !== 'submit') ||
        tag === 'textarea';
      const isRangeInput = tag === 'input' && inputType === 'range';

      // TV Remote Back / Return keys (including LG 461 & Samsung 10009)
      const isBackKey =
        e.key === 'Escape' ||
        e.key === 'BrowserBack' ||
        e.key === 'GoBack' ||
        e.keyCode === 461 ||
        e.keyCode === 10009 ||
        (e.key === 'Backspace' && !isTextInput);

      if (isBackKey) {
        if (onBack?.()) {
          e.preventDefault();
        }
        return;
      }

      // Preserve native typing / range scrubbing inside inputs
      if (isTextInput) return;
      if (isRangeInput && (e.key === 'ArrowLeft' || e.key === 'ArrowRight')) return;

      const dirMap: Record<string, Direction> = {
        ArrowUp: 'up',
        ArrowDown: 'down',
        ArrowLeft: 'left',
        ArrowRight: 'right',
      };
      const dir = dirMap[e.key];
      if (!dir) return;

      const scope = getActiveScope();
      const candidates = getFocusableElements(scope);
      if (candidates.length === 0) return;

      e.preventDefault();

      const activeEl = document.activeElement as HTMLElement | null;
      const insideScope =
        activeEl &&
        activeEl !== document.body &&
        (scope === document ? true : scope.contains(activeEl)) &&
        candidates.includes(activeEl);

      if (!insideScope || !activeEl) {
        candidates[0].focus({ preventScroll: false });
        candidates[0].scrollIntoView({ behavior: 'smooth', block: 'nearest', inline: 'nearest' });
        return;
      }

      const next = findNextInDirection(activeEl, candidates, dir);
      if (next) {
        next.focus({ preventScroll: true });
        next.scrollIntoView({ behavior: 'smooth', block: 'nearest', inline: 'nearest' });
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [enabled, onBack]);
}
