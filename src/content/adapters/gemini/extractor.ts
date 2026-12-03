import { generateId } from '../../../shared/utils';
import type { ConversationMessage, ExtractedConversation } from '../../../shared/types';
import { serializeDomElementToMarkdown } from '../../shared/dom-markdown';

function extractGeminiTitle(doc: Document): string {
  const headerTitle =
    doc.querySelector('.conversation-title, [data-test-id="conversation-title"]')
      ?.textContent || '';

  const cleanedHeader = headerTitle.replace(/\s+/g, ' ').trim();
  if (cleanedHeader && !/^gemini$/i.test(cleanedHeader)) {
    return cleanedHeader;
  }

  const rawDocTitle = (doc.title || '')
    .replace(/\s*[|\-–]\s*Google Gemini.*$/i, '')
    .replace(/\s*[|\-–]\s*Gemini.*$/i, '')
    .replace(/^Gemini$/i, '')
    .trim();

  if (rawDocTitle) return rawDocTitle;

  const firstQuery = doc.querySelector(
    'user-query, [data-test-id*="user-query"], .user-query-container'
  );
  const firstText = (firstQuery?.textContent || '').replace(/\s+/g, ' ').trim();
  if (firstText) {
    return firstText.length > 60 ? `${firstText.slice(0, 57)}...` : firstText;
  }

  return 'Gemini Research Session';
}

export function extractGeminiConversation(
  doc: Document = document,
  url: string = window.location.href
): ExtractedConversation {
  const messages: ConversationMessage[] = [];
  const incompleteReasons: string[] = [];

  // Detect active streaming / stop generating button
  if (
    doc.querySelector(
      'button[aria-label*="Stop generating" i], button[aria-label*="Stop response" i], .loading-indicator'
    )
  ) {
    incompleteReasons.push('Gemini appeared to still be generating a response during capture.');
  }

  // Primary strategy: match turn containers or ordered query/response elements in DOM order
  const turnElements = Array.from(
    doc.querySelectorAll(
      'user-query, model-response, [data-test-id*="user-query"], [data-test-id*="model-response"]'
    )
  ).filter((el) => {
    // Avoid double-counting nested elements matching both tag and data-test-id
    const parentMatch = el.parentElement?.closest(
      'user-query, model-response, [data-test-id*="user-query"], [data-test-id*="model-response"]'
    );
    return !parentMatch;
  });

  // Check if scroll history has collapsed/unrendered containers above
  const scrollHost = doc.querySelector('infinite-scroller, .chat-history, main');
  if (scrollHost && scrollHost instanceof HTMLElement && scrollHost.scrollTop > 1200) {
    const emptyTurns = turnElements.filter((el) => (el.textContent || '').trim().length === 0);
    if (emptyTurns.length > 0) {
      incompleteReasons.push(
        'Some earlier turns in this long scrolled conversation had empty/virtualized DOM content.'
      );
    }
  }

  for (const el of turnElements) {
    const tag = el.tagName.toLowerCase();
    const testId = (el.getAttribute('data-test-id') || '').toLowerCase();
    const isUser = tag === 'user-query' || testId.includes('user-query');
    const role: 'user' | 'assistant' = isUser ? 'user' : 'assistant';

    const contentRoot = isUser
      ? el.querySelector('.query-text, .user-query-bubble-with-background, p') || el
      : el.querySelector('message-content, .markdown, .model-response-text') || el;

    const serialized = serializeDomElementToMarkdown(contentRoot);
    if (!serialized.markdown && serialized.codeBlocks.length === 0) {
      incompleteReasons.push(`A ${role} turn had no readable text or code content.`);
      continue;
    }

    messages.push({
      id: el.getAttribute('id') || generateId('gem'),
      role,
      content: serialized.markdown,
      codeBlocks: serialized.codeBlocks,
      links: serialized.links,
      formulas: serialized.formulas
    });
  }

  // Fallback if Gemini uses .conversation-container blocks without custom element tags
  if (messages.length === 0) {
    const containers = Array.from(doc.querySelectorAll('.conversation-container'));
    for (const container of containers) {
      const userEl = container.querySelector('.user-query-container, .query-content');
      const modelEl = container.querySelector('.model-response-text, message-content, .markdown');

      if (userEl) {
        const s = serializeDomElementToMarkdown(userEl);
        if (s.markdown || s.codeBlocks.length > 0) {
          messages.push({
            id: generateId('gem'),
            role: 'user',
            content: s.markdown,
            codeBlocks: s.codeBlocks,
            links: s.links,
            formulas: s.formulas
          });
        }
      }
      if (modelEl) {
        const s = serializeDomElementToMarkdown(modelEl);
        if (s.markdown || s.codeBlocks.length > 0) {
          messages.push({
            id: generateId('gem'),
            role: 'assistant',
            content: s.markdown,
            codeBlocks: s.codeBlocks,
            links: s.links,
            formulas: s.formulas
          });
        }
      }
    }
  }

  return {
    platform: 'gemini',
    title: extractGeminiTitle(doc),
    sourceUrl: url,
    capturedAt: new Date().toISOString(),
    messages,
    isPotentiallyIncomplete: incompleteReasons.length > 0,
    incompleteReason: incompleteReasons.length > 0 ? incompleteReasons.join(' ') : undefined,
    totalTurnElementsDetected: turnElements.length || messages.length
  };
}
