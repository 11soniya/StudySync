import type {
  ExtensionMessage,
  LeetCodePageStatus,
  PlatformStateResponse
} from '../../../shared/types/messages';
import { watchUrlChanges } from '../../shared/spa-watcher';
import { showPageToast } from '../../shared/toast';
import {
  detectSubmissionStatusInDom,
  extractProblemSlugFromUrl,
  extractSubmissionIdFromUrl,
  hasRecentUserSubmitIntent,
  recordUserSubmitIntent
} from './detector';
import {
  extractAcceptedLeetCodeSubmission,
  extractLeetCodeProblemSummary
} from './extractor';

export class LeetCodeAdapter {
  private observer: MutationObserver | null = null;
  private stopUrlWatch: (() => void) | null = null;
  private checkDebounceTimer: number | null = null;
  private sawPendingSubmission = false;
  private processedLocalKeys = new Set<string>();
  private detectorState: LeetCodePageStatus['detectorState'] = 'watching';
  private lastExtractionError: string | undefined;

  async init(): Promise<void> {
    this.attachSubmitListeners();
    this.attachMessageListener();
    this.stopUrlWatch = watchUrlChanges(() => {
      this.scheduleCheck(350);
    });

    this.observer = new MutationObserver(() => {
      this.scheduleCheck(300);
    });

    if (document.body) {
      this.observer.observe(document.body, {
        childList: true,
        subtree: true
      });
    }

    await this.evaluateCurrentPage();
  }

  private attachSubmitListeners(): void {
    document.addEventListener(
      'click',
      (ev) => {
        const target = ev.target as HTMLElement | null;
        if (!target) return;
        const submitBtn = target.closest(
          'button[data-e2e-locator="console-submit-button"], button[data-cy="submit-code-btn"]'
        );
        if (submitBtn) {
          recordUserSubmitIntent();
          this.sawPendingSubmission = true;
          this.detectorState = 'judging';
          return;
        }
        const btn = target.closest('button');
        if (btn && /^submit$/i.test((btn.textContent || '').trim())) {
          recordUserSubmitIntent();
          this.sawPendingSubmission = true;
          this.detectorState = 'judging';
        }
      },
      true
    );

    document.addEventListener(
      'keydown',
      (ev) => {
        if ((ev.ctrlKey || ev.metaKey) && ev.key === 'Enter') {
          recordUserSubmitIntent();
          this.sawPendingSubmission = true;
          this.detectorState = 'judging';
        }
      },
      true
    );
  }

  private attachMessageListener(): void {
    chrome.runtime.onMessage.addListener((message: ExtensionMessage, _sender, sendResponse) => {
      if (message.type === 'GET_LEETCODE_PAGE_STATUS') {
        const slug = extractProblemSlugFromUrl(window.location.href);
        const summary = slug ? extractLeetCodeProblemSummary(document, window.location.href) : null;
        const status: LeetCodePageStatus = {
          onProblemPage: Boolean(slug),
          problemTitle: summary?.problemTitle,
          problemNumber: summary?.problemNumber,
          problemSlug: summary?.problemSlug,
          difficulty: summary?.difficulty,
          detectorState: this.detectorState,
          lastExtractionError: this.lastExtractionError
        };
        sendResponse(status);
        return false;
      }
      return false;
    });
  }

  private scheduleCheck(delayMs: number): void {
    if (this.checkDebounceTimer !== null) {
      window.clearTimeout(this.checkDebounceTimer);
    }
    this.checkDebounceTimer = window.setTimeout(() => {
      void this.evaluateCurrentPage();
    }, delayMs);
  }

  private async getPlatformState(): Promise<PlatformStateResponse> {
    return chrome.runtime.sendMessage({
      type: 'GET_PLATFORM_STATE',
      platform: 'leetcode'
    });
  }

  private async evaluateCurrentPage(): Promise<void> {
    const url = window.location.href;
    if (!extractProblemSlugFromUrl(url)) {
      this.detectorState = 'idle';
      return;
    }

    let state: PlatformStateResponse;
    try {
      state = await this.getPlatformState();
    } catch {
      return;
    }

    if (state.paused) {
      this.detectorState = 'paused';
      return;
    }
    if (!state.enabled) {
      this.detectorState = 'disabled';
      return;
    }

    const detection = detectSubmissionStatusInDom(document);
    if (detection.verdict === 'Pending') {
      this.sawPendingSubmission = true;
      this.detectorState = 'judging';
      return;
    }

    if (detection.verdict === 'Rejected') {
      this.sawPendingSubmission = false;
      this.detectorState = 'watching';
      return;
    }

    if (detection.verdict !== 'Accepted') {
      this.detectorState = 'watching';
      return;
    }

    // Verify this is an active/fresh submission (not browsing an ancient submission history tab)
    const isFresh =
      this.sawPendingSubmission ||
      hasRecentUserSubmitIntent() ||
      detection.isFreshTimestamp;

    if (!isFresh) {
      return;
    }

    const submissionId = extractSubmissionIdFromUrl(url);
    const localDedupeKey = submissionId || `${extractProblemSlugFromUrl(url)}:${detection.rawText}`;
    if (this.processedLocalKeys.has(localDedupeKey)) {
      return;
    }

    // Wait briefly for LeetCode's submission code block to render if it is still hydrating
    let extraction = extractAcceptedLeetCodeSubmission(document, url);
    if (!extraction.ok) {
      await new Promise((r) => setTimeout(r, 1400));
      extraction = extractAcceptedLeetCodeSubmission(document, url);
    }

    this.processedLocalKeys.add(localDedupeKey);
    this.sawPendingSubmission = false;

    if (!extraction.ok) {
      this.detectorState = 'extraction_failed';
      this.lastExtractionError = extraction.reason;
      await chrome.runtime.sendMessage({
        type: 'LEETCODE_EXTRACTION_FAILED',
        reason: extraction.reason,
        ...extraction.partial
      });
      showPageToast(
        'Accepted detected, but exact submitted code was unavailable. Open StudySync popup for manual recovery.',
        'warning',
        7000
      );
      return;
    }

    this.detectorState = 'accepted';
    this.lastExtractionError = undefined;

    const resp = (await chrome.runtime.sendMessage({
      type: 'LEETCODE_SUBMISSION_ACCEPTED',
      submission: extraction.submission
    })) as { status?: string; error?: string };

    if (resp?.status === 'published') {
      showPageToast('Accepted solution saved to GitHub.', 'success');
    } else if (resp?.status === 'queued') {
      showPageToast(
        `Accepted solution queued locally${resp.error ? `: ${resp.error}` : '.'}`,
        'warning'
      );
    }
  }

  destroy(): void {
    this.observer?.disconnect();
    this.stopUrlWatch?.();
    if (this.checkDebounceTimer !== null) {
      window.clearTimeout(this.checkDebounceTimer);
    }
  }
}
