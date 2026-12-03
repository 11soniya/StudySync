export type DetectedSubmissionVerdict =
  | 'Accepted'
  | 'Pending'
  | 'Rejected'
  | 'None';

const REJECTED_VERDICTS = [
  'Wrong Answer',
  'Time Limit Exceeded',
  'Memory Limit Exceeded',
  'Runtime Error',
  'Compile Error',
  'Output Limit Exceeded',
  'Internal Error',
  'Unknown Error'
];

const PENDING_VERDICTS = ['Pending', 'Judging', 'Queued', 'Running', 'Submitting'];

const SUBMIT_TIMESTAMP_KEY = 'studysync_lc_last_submit_ts';

export function recordUserSubmitIntent(): void {
  try {
    sessionStorage.setItem(SUBMIT_TIMESTAMP_KEY, String(Date.now()));
  } catch {
    // Ignore restricted storage
  }
}

export function hasRecentUserSubmitIntent(windowMs = 5 * 60 * 1000): boolean {
  try {
    const raw = sessionStorage.getItem(SUBMIT_TIMESTAMP_KEY);
    if (!raw) return false;
    const ts = Number(raw);
    return Number.isFinite(ts) && Date.now() - ts <= windowMs;
  } catch {
    return false;
  }
}

export function classifySubmissionStatusText(text: string): DetectedSubmissionVerdict {
  const clean = text.replace(/\s+/g, ' ').trim();
  if (!clean) return 'None';

  for (const pending of PENDING_VERDICTS) {
    if (new RegExp(`^${pending}\\b`, 'i').test(clean)) {
      return 'Pending';
    }
  }

  for (const rejected of REJECTED_VERDICTS) {
    if (clean.toLowerCase().includes(rejected.toLowerCase())) {
      return 'Rejected';
    }
  }

  if (/^Accepted$/i.test(clean) || /^Accepted\b/i.test(clean)) {
    return 'Accepted';
  }

  return 'None';
}

export function detectSubmissionStatusInDom(doc: Document = document): {
  verdict: DetectedSubmissionVerdict;
  rawText: string;
  isFreshTimestamp: boolean;
} {
  // Primary LeetCode submission verdict locators
  const selectors = [
    '[data-e2e-locator="submission-result"]',
    '[data-cy="submission-result"]',
    'h3[class*="accepted"], h4[class*="accepted"], span[class*="text-green"]',
    'div[class*="submission"] h3, div[class*="submission"] h4'
  ];

  for (const sel of selectors) {
    const nodes = doc.querySelectorAll(sel);
    for (const node of Array.from(nodes)) {
      // Avoid picking up editor or problem list "Accepted" counts like "Accepted 1.2M"
      const text = (node.textContent || '').trim();
      if (!text || text.length > 48) continue;
      if (/\d/.test(text) && !/accepted/i.test(text.split(/\s+/)[0])) continue;

      const verdict = classifySubmissionStatusText(text);
      if (verdict !== 'None') {
        const isFreshTimestamp = hasFreshSubmissionTimestampInDom(doc);
        return { verdict, rawText: text, isFreshTimestamp };
      }
    }
  }

  return {
    verdict: 'None',
    rawText: '',
    isFreshTimestamp: false
  };
}

export function hasFreshSubmissionTimestampInDom(doc: Document = document): boolean {
  const bodyText = doc.body?.innerText || doc.body?.textContent || '';
  return /\bsubmitted at\b.*\b(just now|a few seconds ago|\d+\s*seconds?\s*ago|a minute ago|1 minute ago)\b/i.test(
    bodyText
  ) || /\b(just now|a few seconds ago)\b/i.test(bodyText);
}

export function extractSubmissionIdFromUrl(url: string): string | undefined {
  const match = url.match(/\/submissions\/(\d+)/);
  return match?.[1];
}

export function extractProblemSlugFromUrl(url: string): string | undefined {
  const match = url.match(/\/problems\/([^/?#]+)/);
  return match?.[1];
}
