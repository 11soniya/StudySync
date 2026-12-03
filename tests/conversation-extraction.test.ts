import { describe, expect, it } from 'vitest';
import { extractChatGptConversation } from '../src/content/adapters/chatgpt/extractor';
import { extractGeminiConversation } from '../src/content/adapters/gemini/extractor';
import { createSaveSessionButtonController } from '../src/content/shared/save-button-ui';

describe('ChatGPT Conversation Extraction', () => {
  it('extracts ordered turns, code blocks, links, and formulas accurately', () => {
    document.title = 'Binary Tree Traversals | ChatGPT';
    document.body.innerHTML = `
      <article data-testid="conversation-turn-1">
        <div data-message-author-role="user" data-message-id="u1">
          <div class="whitespace-pre-wrap">Explain inorder and level-order binary tree traversals.</div>
        </div>
      </article>
      <article data-testid="conversation-turn-2">
        <div data-message-author-role="assistant" data-message-id="a1">
          <div class="markdown">
            <h3>Inorder Traversal</h3>
            <p>Visit left subtree, root, then right subtree.</p>
            <pre><code class="language-python">def inorder(root):
    if not root:
        return []
    return inorder(root.left) + [root.val] + inorder(root.right)</code></pre>
            <p>Reference: <a href="https://en.wikipedia.org/wiki/Tree_traversal">Tree Traversal</a></p>
          </div>
        </div>
      </article>
    `;

    const extracted = extractChatGptConversation(
      document,
      'https://chatgpt.com/c/abc-123'
    );

    expect(extracted.platform).toBe('chatgpt');
    expect(extracted.title).toBe('Binary Tree Traversals');
    expect(extracted.isPotentiallyIncomplete).toBe(false);
    expect(extracted.messages).toHaveLength(2);
    expect(extracted.messages[0].role).toBe('user');
    expect(extracted.messages[1].role).toBe('assistant');
    expect(extracted.messages[1].codeBlocks).toHaveLength(1);
    expect(extracted.messages[1].codeBlocks[0].language).toBe('python');
    expect(extracted.messages[1].links[0].url).toBe(
      'https://en.wikipedia.org/wiki/Tree_traversal'
    );
  });

  it('flags long virtualized conversations when earlier turns are missing from DOM', () => {
    document.title = 'Long Architecture Discussion - ChatGPT';
    document.body.innerHTML = `
      <article data-testid="conversation-turn-15">
        <div data-message-author-role="user">How does consistent hashing handle node removal?</div>
      </article>
      <article data-testid="conversation-turn-16">
        <div data-message-author-role="assistant"><div class="markdown"><p>Only keys mapped to the removed node move clockwise.</p></div></div>
      </article>
    `;

    const extracted = extractChatGptConversation(
      document,
      'https://chatgpt.com/c/long-thread'
    );

    expect(extracted.isPotentiallyIncomplete).toBe(true);
    expect(extracted.incompleteReason).toContain('virtualized');
  });
});

describe('Gemini Conversation Extraction', () => {
  it('extracts user queries and Gemini responses in order with code blocks', () => {
    document.title = 'Introduction to AI Agents - Google Gemini';
    document.body.innerHTML = `
      <div class="conversation-title">Introduction to AI Agents</div>
      <user-query>
        <div class="query-text">What is a ReAct AI agent loop?</div>
      </user-query>
      <model-response>
        <message-content>
          <p>ReAct interleaves <strong>Reasoning</strong> and <strong>Acting</strong> steps.</p>
          <pre><code class="language-typescript">async function step(goal: string) {
  return { thought: 'search', action: 'lookup', goal };
}</code></pre>
          <p>See <a href="https://arxiv.org/abs/2210.03629">ReAct Paper</a>.</p>
        </message-content>
      </model-response>
    `;

    const extracted = extractGeminiConversation(
      document,
      'https://gemini.google.com/app/xyz'
    );

    expect(extracted.platform).toBe('gemini');
    expect(extracted.title).toBe('Introduction to AI Agents');
    expect(extracted.isPotentiallyIncomplete).toBe(false);
    expect(extracted.messages).toHaveLength(2);
    expect(extracted.messages[0].role).toBe('user');
    expect(extracted.messages[1].role).toBe('assistant');
    expect(extracted.messages[1].codeBlocks[0].language).toBe('typescript');
    expect(extracted.messages[1].links[0].url).toBe('https://arxiv.org/abs/2210.03629');
  });

  it('prevents duplicate Save Session button injection across SPA transitions', () => {
    document.body.innerHTML = '';
    const ctrl = createSaveSessionButtonController({
      hostId: 'studysync-test-btn',
      platformLabel: 'ChatGPT',
      onSaveClick: async () => undefined
    });

    ctrl.mount();
    ctrl.mount();
    ctrl.mount();

    expect(document.querySelectorAll('#studysync-test-btn')).toHaveLength(1);
    ctrl.unmount();
    expect(document.querySelectorAll('#studysync-test-btn')).toHaveLength(0);
  });
});
