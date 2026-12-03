import { generateId } from '../../../shared/utils';
import type { ConversationMessage, ExtractedConversation } from '../../../shared/types';
import { serializeDomElementToMarkdown } from '../../shared/dom-markdown';

function extractChatGptTitle(doc: Document): string {
  const rawTitle = (doc.title || '')
    .replace(/\s*[|\-–]\s*ChatGPT.*$/i, '')
    .replace(/^ChatGPT$/i, '')
    .trim();

  if (rawTitle) return rawTitle;

  const firstPrompt = doc.querySelector('[data-message-author-role="user"]');
  const firstText = (firstPrompt?.textContent || '').replace(/\s+/g, ' ').trim();
  if (firstText) {
    return firstText.length > 60 ? `${firstText.slice(0, 57)}...` : firstText;
  }

  return 'ChatGPT Study Session';
}

export function extractChatGptConversation(
  doc: Document = document,
  url: string = window.location.href
): ExtractedConversation {
  const messages: ConversationMessage[] = [];
  const incompleteReasons: string[] = [];

  // Check if assistant is currently streaming
  if (doc.querySelector('button[data-testid="stop-button"]')) {
    incompleteReasons.push('ChatGPT was still generating a response when Save Session was clicked.');
  }

  // Primary strategy: ordered conversation turns
  const turnArticles = Array.from(
    doc.querySelectorAll('article[data-testid^="conversation-turn-"]')
  );

  let totalTurnElementsDetected = turnArticles.length;

  if (turnArticles.length > 0) {
    // Check for DOM virtualization gaps in turn indices (e.g. turn-1 missing when turn-20 is rendered)
    const turnNumbers = turnArticles
      .map((el) => {
        const testId = el.getAttribute('data-testid') || '';
        const m = testId.match(/conversation-turn-(\d+)/);
        return m ? Number(m[1]) : null;
      })
      .filter((n): n is number => n !== null);

    if (turnNumbers.length > 0) {
      const minTurn = Math.min(...turnNumbers);
      const maxTurn = Math.max(...turnNumbers);
      if (minTurn > 2) {
        incompleteReasons.push(
          `Earlier turns (1–${minTurn - 1}) appear virtualized or unrendered above the current scroll window.`
        );
      }
      for (let i = 1; i < turnNumbers.length; i++) {
        if (turnNumbers[i] - turnNumbers[i - 1] > 1) {
          incompleteReasons.push(
            `Detected skipped turn indices between turn ${turnNumbers[i - 1]} and ${turnNumbers[i]}.`
          );
          break;
        }
      }
      totalTurnElementsDetected = Math.max(totalTurnElementsDetected, maxTurn);
    }

    for (const turn of turnArticles) {
      const roleNodes = Array.from(turn.querySelectorAll('[data-message-author-role]'));
      if (roleNodes.length === 0) {
        // Check if virtualized placeholder
        if ((turn.textContent || '').trim().length === 0) {
          incompleteReasons.push('One or more conversation turn elements were empty/virtualized.');
        }
        continue;
      }

      for (const node of roleNodes) {
        const rawRole = node.getAttribute('data-message-author-role');
        if (rawRole !== 'user' && rawRole !== 'assistant') continue;

        const contentRoot =
          node.querySelector('.markdown, .whitespace-pre-wrap') || node;
        const serialized = serializeDomElementToMarkdown(contentRoot);
        if (!serialized.markdown && serialized.codeBlocks.length === 0) {
          incompleteReasons.push(`A ${rawRole} message turn had no accessible text content.`);
          continue;
        }

        messages.push({
          id: node.getAttribute('data-message-id') || generateId('msg'),
          role: rawRole,
          content: serialized.markdown,
          codeBlocks: serialized.codeBlocks,
          links: serialized.links,
          formulas: serialized.formulas
        });
      }
    }
  } else {
    // Fallback selector for layouts without article[data-testid^="conversation-turn-"]
    const roleNodes = Array.from(doc.querySelectorAll('[data-message-author-role]'));
    totalTurnElementsDetected = roleNodes.length;

    for (const node of roleNodes) {
      const rawRole = node.getAttribute('data-message-author-role');
      if (rawRole !== 'user' && rawRole !== 'assistant') continue;
      const contentRoot = node.querySelector('.markdown, .whitespace-pre-wrap') || node;
      const serialized = serializeDomElementToMarkdown(contentRoot);
      if (!serialized.markdown && serialized.codeBlocks.length === 0) continue;

      messages.push({
        id: node.getAttribute('data-message-id') || generateId('msg'),
        role: rawRole,
        content: serialized.markdown,
        codeBlocks: serialized.codeBlocks,
        links: serialized.links,
        formulas: serialized.formulas
      });
    }
  }

  return {
    platform: 'chatgpt',
    title: extractChatGptTitle(doc),
    sourceUrl: url,
    capturedAt: new Date().toISOString(),
    messages,
    isPotentiallyIncomplete: incompleteReasons.length > 0,
    incompleteReason: incompleteReasons.length > 0 ? incompleteReasons.join(' ') : undefined,
    totalTurnElementsDetected
  };
}
