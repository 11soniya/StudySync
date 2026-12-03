import { watchUrlChanges } from '../../shared/spa-watcher';

export class ChatGptObserver {
  private mutationObserver: MutationObserver | null = null;
  private stopUrlWatch: (() => void) | null = null;
  private debounceTimer: number | null = null;

  start(onDomOrRouteSettled: () => void): void {
    this.stopUrlWatch = watchUrlChanges(() => {
      this.schedule(onDomOrRouteSettled, 250);
    });

    // Lightweight observer watching direct body/main additions to keep button mounted across SPA rerenders
    this.mutationObserver = new MutationObserver(() => {
      this.schedule(onDomOrRouteSettled, 450);
    });

    if (document.body) {
      this.mutationObserver.observe(document.body, {
        childList: true,
        subtree: false
      });
    }

    onDomOrRouteSettled();
  }

  private schedule(cb: () => void, ms: number): void {
    if (this.debounceTimer !== null) {
      window.clearTimeout(this.debounceTimer);
    }
    this.debounceTimer = window.setTimeout(cb, ms);
  }

  stop(): void {
    this.mutationObserver?.disconnect();
    this.stopUrlWatch?.();
    if (this.debounceTimer !== null) {
      window.clearTimeout(this.debounceTimer);
    }
  }
}
