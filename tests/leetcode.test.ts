import { describe, expect, it } from 'vitest';
import {
  classifySubmissionStatusText,
  detectSubmissionStatusInDom,
  extractProblemSlugFromUrl,
  extractSubmissionIdFromUrl,
  hasRecentUserSubmitIntent,
  recordUserSubmitIntent
} from '../src/content/adapters/leetcode/detector';
import { extractAcceptedLeetCodeSubmission } from '../src/content/adapters/leetcode/extractor';

describe('LeetCode Submission Detection', () => {
  it('classifies Accepted strictly and rejects non-accepted verdicts', () => {
    expect(classifySubmissionStatusText('Accepted')).toBe('Accepted');
    expect(classifySubmissionStatusText('  accepted  ')).toBe('Accepted');
    expect(classifySubmissionStatusText('Wrong Answer')).toBe('Rejected');
    expect(classifySubmissionStatusText('Time Limit Exceeded')).toBe('Rejected');
    expect(classifySubmissionStatusText('Memory Limit Exceeded')).toBe('Rejected');
    expect(classifySubmissionStatusText('Runtime Error')).toBe('Rejected');
    expect(classifySubmissionStatusText('Compile Error')).toBe('Rejected');
    expect(classifySubmissionStatusText('Pending')).toBe('Pending');
    expect(classifySubmissionStatusText('Judging')).toBe('Pending');
  });

  it('detects Accepted verdict in DOM and parses URL metadata', () => {
    document.body.innerHTML = `
      <div>
        <span data-e2e-locator="submission-result">Accepted</span>
        <div>Submitted at Just now</div>
      </div>
    `;
    const detected = detectSubmissionStatusInDom(document);
    expect(detected.verdict).toBe('Accepted');
    expect(detected.isFreshTimestamp).toBe(true);
    expect(extractProblemSlugFromUrl('https://leetcode.com/problems/two-sum/submissions/123456789/')).toBe('two-sum');
    expect(extractSubmissionIdFromUrl('https://leetcode.com/problems/two-sum/submissions/123456789/')).toBe('123456789');
  });

  it('records and checks user submit intent in sessionStorage', () => {
    recordUserSubmitIntent();
    expect(hasRecentUserSubmitIntent()).toBe(true);
  });
});

describe('LeetCode Source Code Extraction', () => {
  it('extracts actual submitted code from submission details and ignores Monaco editor', () => {
    document.title = '1. Two Sum - LeetCode';
    document.body.innerHTML = `
      <a href="/problems/two-sum/">1. Two Sum</a>
      <div class="text-difficulty-easy">Easy</div>
      <a href="/tag/array/">Array</a>
      <a href="/tag/hash-table/">Hash Table</a>
      <div data-track-load="description_content">
        Given an array of integers nums and an integer target, return indices of the two numbers.
        Example 1: Input: nums = [2,7,11,15], target = 9
      </div>
      <div class="monaco-editor">
        <pre><code>// WRONG UNSUBMITTED EDITOR DRAFT
class Solution { public: vector<int> twoSum() { return {}; } };</code></pre>
      </div>
      <div data-e2e-locator="submission-detail">
        <div><span>Runtime</span><span>0 ms</span></div>
        <div><span>Memory</span><span>14.2 MB</span></div>
        <span data-e2e-locator="submission-result">Accepted</span>
        <span>C++</span>
        <div data-e2e-locator="submission-code">
          <pre><code class="language-cpp">class Solution {
public:
    vector&lt;int&gt; twoSum(vector&lt;int&gt;&amp; nums, int target) {
        unordered_map&lt;int, int&gt; seen;
        for (int i = 0; i &lt; (int)nums.size(); ++i) {
            int need = target - nums[i];
            if (seen.count(need)) return {seen[need], i};
            seen[nums[i]] = i;
        }
        return {};
    }
};</code></pre>
        </div>
      </div>
    `;

    const res = extractAcceptedLeetCodeSubmission(
      document,
      'https://leetcode.com/problems/two-sum/submissions/987654321/'
    );

    expect(res.ok).toBe(true);
    if (res.ok) {
      expect(res.submission.problemNumber).toBe('1');
      expect(res.submission.problemTitle).toBe('Two Sum');
      expect(res.submission.difficulty).toBe('Easy');
      expect(res.submission.language).toBe('C++');
      expect(res.submission.fileExtension).toBe('cpp');
      expect(res.submission.submissionId).toBe('987654321');
      expect(res.submission.runtime).toBe('0 ms');
      expect(res.submission.memory).toBe('14.2 MB');
      expect(res.submission.code).toContain('unordered_map<int, int> seen');
      expect(res.submission.code).not.toContain('WRONG UNSUBMITTED EDITOR DRAFT');
    }
  });

  it('never falls back to editor code if submission code DOM is missing', () => {
    document.body.innerHTML = `
      <a href="/problems/two-sum/">1. Two Sum</a>
      <div class="monaco-editor">
        <pre><code>def twoSum(nums, target): return [0, 1]</code></pre>
      </div>
      <span data-e2e-locator="submission-result">Accepted</span>
    `;

    const res = extractAcceptedLeetCodeSubmission(
      document,
      'https://leetcode.com/problems/two-sum/submissions/555/'
    );

    expect(res.ok).toBe(false);
    if (!res.ok) {
      expect(res.partial.submissionId).toBe('555');
      expect(res.reason).toContain('will not substitute the active editor code');
    }
  });
});
