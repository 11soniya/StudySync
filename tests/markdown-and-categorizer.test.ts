import { describe, expect, it } from 'vitest';
import {
  categorizeConversation,
  categorizeLeetCodeProblem
} from '../src/core/categorizer';
import {
  generateDailyDigestMarkdown,
  generateLeetCodeReadme,
  generateStudySessionMarkdown
} from '../src/core/markdown-generator';
import type { ActivityRecord, ExtractedConversation, LeetCodeSubmission } from '../src/shared/types';

describe('Topic Categorization & Markdown Generation', () => {
  it('categorizes LeetCode problems and generates structured README linking solution file', () => {
    const submission: LeetCodeSubmission = {
      platform: 'leetcode',
      problemTitle: 'Two Sum',
      problemNumber: '1',
      problemSlug: 'two-sum',
      problemUrl: 'https://leetcode.com/problems/two-sum/',
      difficulty: 'Easy',
      topicTags: ['Array', 'Hash Table'],
      language: 'C++',
      fileExtension: 'cpp',
      code: `class Solution {
public:
    vector<int> twoSum(vector<int>& nums, int target) {
        unordered_map<int, int> seen;
        for (int i = 0; i < nums.size(); ++i) {
            if (seen.count(target - nums[i])) return {seen[target - nums[i]], i};
            seen[nums[i]] = i;
        }
        return {};
    }
};`,
      submissionId: '112233',
      submissionTimestamp: '2026-12-03T10:00:00.000Z',
      runtime: '4 ms',
      memory: '12.8 MB',
      status: 'Accepted'
    };

    expect(categorizeLeetCodeProblem(submission)).toBe('Hash-Tables');

    const generated = generateLeetCodeReadme(submission);
    expect(generated.codeFilePath).toBe('Hash-Tables/Two-Sum/solution.cpp');
    expect(generated.readmeFilePath).toBe('Hash-Tables/Two-Sum/README.md');
    expect(generated.markdown).toContain('# Two Sum');
    expect(generated.markdown).toContain('- Platform: LeetCode');
    expect(generated.markdown).toContain('Hash Table / Map lookup');
    expect(generated.markdown).toContain('[solution.cpp](./solution.cpp)');
  });

  it('categorizes ChatGPT & Gemini conversations and formats separate Markdown schemas', () => {
    const cgConv: ExtractedConversation = {
      platform: 'chatgpt',
      title: 'Binary Tree Traversals',
      sourceUrl: 'https://chatgpt.com/c/123',
      capturedAt: '2026-12-03T11:00:00.000Z',
      isPotentiallyIncomplete: false,
      messages: [
        {
          id: '1',
          role: 'user',
          content: 'How do inorder and preorder binary tree traversals differ?',
          codeBlocks: [],
          links: [],
          formulas: []
        },
        {
          id: '2',
          role: 'assistant',
          content:
            '### Key Algorithm\n- **Inorder Traversal**: Visits left, root, right.\n- **Important note**: Inorder on a BST yields sorted order.',
          codeBlocks: [{ language: 'python', code: 'def inorder(r): pass' }],
          links: [{ text: 'Wiki', url: 'https://en.wikipedia.org/wiki/Tree_traversal' }],
          formulas: []
        }
      ]
    };

    const cat = categorizeConversation(cgConv);
    expect(cat.category).toBe('DSA/Trees');

    const cgMd = generateStudySessionMarkdown(cgConv);
    expect(cgMd.filePath).toBe('DSA/Trees/Binary-Tree-Traversals.md');
    expect(cgMd.markdown).toContain('- Platform: ChatGPT');
    expect(cgMd.markdown).toContain('## Concepts Learned');
    expect(cgMd.markdown).toContain('## Algorithms / Technical Approaches');
    expect(cgMd.markdown).toContain('```python');

    const gemConv: ExtractedConversation = {
      ...cgConv,
      platform: 'gemini',
      title: 'Transformer Attention Mechanism',
      sourceUrl: 'https://gemini.google.com/app/456',
      messages: [
        {
          id: '1',
          role: 'user',
          content: 'Explain scaled dot-product attention in transformers.',
          codeBlocks: [],
          links: [],
          formulas: []
        },
        {
          id: '2',
          role: 'assistant',
          content:
            '### Attention Mechanism\nUses queries, keys, and values in neural network layers.',
          codeBlocks: [],
          links: [],
          formulas: []
        }
      ]
    };

    const gemMd = generateStudySessionMarkdown(gemConv);
    expect(gemMd.category).toBe('AI-ML');
    expect(gemMd.filePath).toBe('AI-ML/Transformer-Attention-Mechanism.md');
    expect(gemMd.markdown).toContain('- Platform: Gemini');
    expect(gemMd.markdown).toContain('## Concepts and Explanations');
    expect(gemMd.markdown).toContain('## Key Findings');
  });

  it('generates Daily Digest strictly from actual captured activities', () => {
    const acts: ActivityRecord[] = [
      {
        id: '1',
        platform: 'leetcode',
        title: '1. Two Sum',
        category: 'Arrays',
        repoOwner: 'user',
        repoName: 'leetcode-practice',
        branch: 'main',
        filePath: 'Arrays/Two-Sum/README.md',
        commitMessage: 'Add: Two Sum accepted solution',
        status: 'synced',
        htmlUrl: 'https://github.com/user/leetcode-practice/blob/main/Arrays/Two-Sum/README.md',
        createdAt: '2026-12-03T10:00:00.000Z',
        updatedAt: '2026-12-03T10:00:00.000Z',
        contentHash: 'abc',
        sourceUrl: 'https://leetcode.com/problems/two-sum/',
        retryCount: 0,
        metadata: { difficulty: 'Easy', language: 'C++' }
      }
    ];

    const digest = generateDailyDigestMarkdown('2026-12-03', acts);
    expect(digest).toContain('# Daily Learning Digest');
    expect(digest).toContain('**1. Two Sum**');
    expect(digest).toContain('No ChatGPT study sessions saved on this date.');
    expect(digest).toContain('No Gemini research sessions saved on this date.');
  });
});
