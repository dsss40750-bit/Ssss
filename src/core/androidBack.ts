import { useEffect, useRef } from 'react';

export interface BackStackHistoryAdapter {
  pushState: (data: unknown, unused: string, url?: string | URL | null) => void;
  go: (delta?: number) => void;
}

interface BackEntry {
  id: number;
  onBack: () => void;
}

export class BackStackController {
  private stack: BackEntry[] = [];
  private pushedDepth = 0;
  private ignoreNextPopCount = 0;
  private reconcileTimer: ReturnType<typeof setTimeout> | null = null;
  private nextId = 1;
  private readonly history: BackStackHistoryAdapter | null;

  constructor(historyAdapter?: BackStackHistoryAdapter | null) {
    if (historyAdapter !== undefined) {
      this.history = historyAdapter;
    } else if (typeof window !== 'undefined' && window.history) {
      this.history = {
        pushState: (data, unused, url) => window.history.pushState(data, unused, url),
        go: (delta) => window.history.go(delta),
      };
    } else {
      this.history = null;
    }
  }

  private scheduleReconcile(): void {
    if (!this.history) return;
    if (this.reconcileTimer !== null) return;
    this.reconcileTimer = setTimeout(() => {
      this.reconcileTimer = null;
      this.reconcileNow();
    }, 0);
  }

  reconcileNow(): void {
    if (!this.history) return;
    const delta = this.stack.length - this.pushedDepth;
    if (delta > 0) {
      for (let i = 0; i < delta; i += 1) {
        this.pushedDepth += 1;
        try {
          this.history.pushState({ smaxBackDepth: this.pushedDepth }, '');
        } catch {
          // ignore restricted history environments
        }
      }
    } else if (delta < 0) {
      this.ignoreNextPopCount += 1;
      this.pushedDepth = this.stack.length;
      try {
        this.history.go(delta);
      } catch {
        this.ignoreNextPopCount = Math.max(0, this.ignoreNextPopCount - 1);
      }
    }
  }

  push(onBack: () => void): () => void {
    const id = this.nextId++;
    this.stack.push({ id, onBack });

    if (this.history) {
      if (this.reconcileTimer !== null) {
        clearTimeout(this.reconcileTimer);
        this.reconcileTimer = null;
      }
      while (this.pushedDepth < this.stack.length) {
        this.pushedDepth += 1;
        try {
          this.history.pushState({ smaxBackDepth: this.pushedDepth }, '');
        } catch {
          break;
        }
      }
    }

    return () => {
      const idx = this.stack.findIndex((entry) => entry.id === id);
      if (idx === -1) return;
      this.stack.splice(idx, 1);
      this.scheduleReconcile();
    };
  }

  handlePopState(): boolean {
    if (this.ignoreNextPopCount > 0) {
      this.ignoreNextPopCount -= 1;
      return false;
    }

    if (this.pushedDepth > 0) {
      this.pushedDepth -= 1;
    }

    const top = this.stack.pop();
    if (!top) return false;

    try {
      top.onBack();
    } catch {
      // ensure handler errors never break stack state
    }
    return true;
  }

  getDepth(): number {
    return this.stack.length;
  }

  getPushedDepth(): number {
    return this.pushedDepth;
  }
}

export const androidBackStack = new BackStackController();

let popListenerAttached = false;

function ensurePopListenerAttached(): void {
  if (popListenerAttached || typeof window === 'undefined') return;
  popListenerAttached = true;
  window.addEventListener('popstate', () => {
    androidBackStack.handlePopState();
  });
}

export function useBackHandler(active: boolean, onBack: () => void): void {
  const onBackRef = useRef(onBack);
  onBackRef.current = onBack;

  useEffect(() => {
    if (!active || typeof window === 'undefined') return;
    ensurePopListenerAttached();
    const unregister = androidBackStack.push(() => {
      onBackRef.current();
    });
    return unregister;
  }, [active]);
}
