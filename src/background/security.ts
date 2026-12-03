import type { PlatformId } from '../shared/types';

/**
 * Verifies that a runtime message originates from a trusted StudySync extension
 * context (Popup, Onboarding, Dashboard, Preview) and NOT from a website content
 * script or external origin.
 *
 * Note: Extension pages opened via chrome.tabs.create() (such as onboarding,
 * dashboard, and preview) DO have `sender.tab` populated in Brave/Chromium,
 * so checking `!sender.tab` alone incorrectly rejects them. Instead, we verify
 * `sender.id` AND that `sender.url` / `sender.origin` strictly belong to this
 * extension's `chrome-extension://<id>` origin (and that any enclosing tab URL
 * is also within `chrome-extension://<id>/`).
 */
export function isTrustedExtensionSender(
  sender: chrome.runtime.MessageSender,
  extensionId: string = chrome.runtime.id,
  extensionBaseUrl: string = chrome.runtime.getURL('')
): boolean {
  if (!sender || !extensionId || sender.id !== extensionId) {
    return false;
  }

  const normalizedBase = extensionBaseUrl.endsWith('/')
    ? extensionBaseUrl
    : `${extensionBaseUrl}/`;
  const expectedOrigin = `chrome-extension://${extensionId}`;

  // Reject any message whose enclosing tab is a web page (e.g., content scripts)
  if (sender.tab?.url && !sender.tab.url.startsWith(normalizedBase)) {
    return false;
  }

  // Must explicitly validate sender.origin when present (reject 'null' or https://...)
  if (sender.origin !== undefined && sender.origin !== expectedOrigin) {
    return false;
  }

  // Must explicitly validate sender.url when present (reject https://... content scripts)
  if (sender.url !== undefined && !sender.url.startsWith(normalizedBase)) {
    return false;
  }

  // Require at least one positive extension-origin signal (origin or url),
  // unless neither is provided in a non-tab extension context (popup/worker).
  if (sender.origin === expectedOrigin) {
    return true;
  }
  if (typeof sender.url === 'string' && sender.url.startsWith(normalizedBase)) {
    return true;
  }

  return !sender.tab;
}

const ALLOWED_PLATFORM_ORIGINS: Record<PlatformId, string[]> = {
  leetcode: ['https://leetcode.com'],
  chatgpt: ['https://chatgpt.com', 'https://chat.openai.com'],
  gemini: ['https://gemini.google.com']
};

/**
 * Verifies that a content-script message claiming `platform` actually comes from
 * an allowed origin for that platform (or from a trusted extension UI page).
 */
export function isAllowedPlatformSender(
  sender: chrome.runtime.MessageSender,
  platform: PlatformId,
  extensionId: string = chrome.runtime.id,
  extensionBaseUrl: string = chrome.runtime.getURL('')
): boolean {
  if (!sender || !extensionId || sender.id !== extensionId) {
    return false;
  }

  if (isTrustedExtensionSender(sender, extensionId, extensionBaseUrl)) {
    return true;
  }

  const allowedOrigins = ALLOWED_PLATFORM_ORIGINS[platform];
  if (!allowedOrigins) return false;

  const senderUrl = sender.url || sender.tab?.url || '';
  let parsedOrigin = sender.origin || '';
  if (!parsedOrigin && senderUrl) {
    try {
      parsedOrigin = new URL(senderUrl).origin;
    } catch {
      return false;
    }
  }

  return allowedOrigins.includes(parsedOrigin);
}
