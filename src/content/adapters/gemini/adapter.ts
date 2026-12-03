import type { ExtensionMessage, PlatformStateResponse } from '../../../shared/types/messages';
import type { SaveButtonController } from '../../shared/save-button-ui';
import { showPageToast } from '../../shared/toast';
import { extractGeminiConversation } from './extractor';
import { GeminiObserver } from './observer';
import { createGeminiSaveButton } from './save-button';

export class GeminiAdapter {
  private observer = new GeminiObserver();
  private button: SaveButtonController;

  constructor() {
    this.button = createGeminiSaveButton(() => this.handleSaveSession());
  }

  async init(): Promise<void> {
    this.attachMessageListener();
    this.observer.start(() => {
      void this.syncButtonVisibility();
    });
  }

  private attachMessageListener(): void {
    chrome.runtime.onMessage.addListener((message: ExtensionMessage, _sender, sendResponse) => {
      if (message.type === 'TRIGGER_POPUP_SAVE_SESSION') {
        void this.handleSaveSession().then((ok) => sendResponse({ ok }));
        return true;
      }
      return false;
    });
  }

  private async syncButtonVisibility(): Promise<void> {
    try {
      const state = (await chrome.runtime.sendMessage({
        type: 'GET_PLATFORM_STATE',
        platform: 'gemini'
      })) as PlatformStateResponse;

      if (state.enabled && !state.paused) {
        this.button.mount();
      } else {
        this.button.unmount();
      }
    } catch {
      // Extension context may reload during development
    }
  }

  async handleSaveSession(): Promise<boolean> {
    this.button.setBusy(true);
    try {
      const extracted = extractGeminiConversation(document, window.location.href);
      if (extracted.messages.length === 0) {
        showPageToast(
          'No Gemini messages found on this page yet. Open a conversation first.',
          'warning'
        );
        return false;
      }

      const response = (await chrome.runtime.sendMessage({
        type: 'OPEN_SESSION_PREVIEW',
        extracted
      })) as { ok?: boolean; error?: string };

      if (!response?.ok) {
        showPageToast(
          response?.error || 'Could not open StudySync preview.',
          'error'
        );
        return false;
      }

      if (extracted.isPotentiallyIncomplete) {
        showPageToast(
          'Preview opened with completeness warning — review before pushing.',
          'warning'
        );
      }
      return true;
    } catch (err) {
      showPageToast(
        err instanceof Error ? err.message : 'Failed to extract Gemini session.',
        'error'
      );
      return false;
    } finally {
      this.button.setBusy(false);
    }
  }

  destroy(): void {
    this.observer.stop();
    this.button.unmount();
  }
}
