import {
  normalizeLanguageDisplay,
  resolveFileExtension
} from '../../../shared/utils';
import type { LeetCodeSubmission } from '../../../shared/types';
import {
  extractProblemSlugFromUrl,
  extractSubmissionIdFromUrl
} from './detector';

export type LeetCodeExtractionResult =
  | {
      ok: true;
      submission: LeetCodeSubmission;
    }
  | {
      ok: false;
      reason: string;
      partial: {
        problemTitle: string;
        problemNumber: string;
        problemSlug: string;
        problemUrl: string;
        difficulty: LeetCodeSubmission['difficulty'];
        language?: string;
        submissionId?: string;
      };
    };

function parseTitleAndNumber(rawTitle: string, slug: string): {
  number: string;
  title: string;
} {
  const cleaned = rawTitle
    .replace(/\s*-\s*LeetCode.*$/i, '')
    .replace(/\s+/g, ' ')
    .trim();

  const numbered = cleaned.match(/^(\d+)\.\s+(.+)$/);
  if (numbered) {
    return { number: numbered[1], title: numbered[2].trim() };
  }

  if (cleaned) {
    return { number: '', title: cleaned };
  }

  const fromSlug = slug
    .split('-')
    .map((w) => (w ? w[0].toUpperCase() + w.slice(1) : ''))
    .join(' ');
  return { number: '', title: fromSlug || 'LeetCode Problem' };
}

function extractDifficulty(doc: Document): LeetCodeSubmission['difficulty'] {
  const candidates = doc.querySelectorAll(
    'div[class*="text-difficulty"], span[class*="difficulty"], div[class*="text-olive"], div[class*="text-yellow"], div[class*="text-pink"], div[diff]'
  );

  for (const el of Array.from(candidates)) {
    const t = (el.textContent || '').trim();
    if (t === 'Easy' || t === 'Medium' || t === 'Hard') {
      return t;
    }
  }

  // Fallback scan of small badge elements near problem header
  const badges = doc.querySelectorAll('div, span');
  for (const el of Array.from(badges).slice(0, 250)) {
    const t = (el.textContent || '').trim();
    if (t === 'Easy' || t === 'Medium' || t === 'Hard') {
      return t;
    }
  }

  return 'Unknown';
}

function extractTopicTags(doc: Document): string[] {
  const tags = new Set<string>();
  const links = doc.querySelectorAll('a[href*="/tag/"]');
  for (const link of Array.from(links)) {
    const t = (link.textContent || '').trim();
    if (t && t.length <= 40) {
      tags.add(t);
    }
  }
  return Array.from(tags);
}

function extractProblemDescription(doc: Document): string | undefined {
  const descEl =
    doc.querySelector('[data-track-load="description_content"]') ||
    doc.querySelector('div[class*="elfjS"]');
  if (!descEl) return undefined;
  const text = (descEl.textContent || '').replace(/\s+\n/g, '\n').trim();
  if (!text) return undefined;
  // Stop before Example 1 so summary stays concise
  const beforeExamples = text.split(/\bExample\s+1\b/i)[0].trim();
  return (beforeExamples || text).slice(0, 600);
}

function extractRuntimeAndMemory(doc: Document): {
  runtime?: string;
  memory?: string;
} {
  let runtime: string | undefined;
  let memory: string | undefined;

  const blocks = doc.querySelectorAll('div, section');
  for (const block of Array.from(blocks)) {
    const text = (block.textContent || '').replace(/\s+/g, ' ').trim();
    if (!text || text.length > 100) continue;

    if (!runtime && /^Runtime(?:\b|\d)/i.test(text)) {
      const m = text.match(/(\d+(?:\.\d+)?\s*(?:ms|s))/i);
      if (m) runtime = m[1];
    }
    if (!memory && /^Memory(?:\b|\d)/i.test(text)) {
      const m = text.match(/(\d+(?:\.\d+)?\s*(?:MB|KB|GB))/i);
      if (m) memory = m[1];
    }
    if (runtime && memory) break;
  }

  return { runtime, memory };
}

function isInsideInteractiveEditor(el: Element): boolean {
  return Boolean(
    el.closest('.monaco-editor') ||
      el.closest('.CodeMirror') ||
      el.closest('[data-track-load="code_editor"]') ||
      el.closest('[data-track-load="description_content"]')
  );
}

function extractLanguageNearSubmissionCode(
  codeEl: Element,
  doc: Document
): string {
  // 1. Check class="language-python3" or class="language-cpp"
  const classNames = [codeEl.className, codeEl.parentElement?.className || ''].join(' ');
  const langClassMatch = classNames.match(/language-([a-zA-Z0-9+#_-]+)/i);
  if (langClassMatch) {
    return normalizeLanguageDisplay(langClassMatch[1]);
  }

  // 2. Check submission header label e.g. "Code | C++" or "Python3"
  const container =
    codeEl.closest('[data-e2e-locator="submission-detail"]') ||
    codeEl.closest('div[class*="submission"]') ||
    doc.body;

  const headerBadges = container.querySelectorAll('span, div, button');
  const knownLangs = [
    'C++',
    'Python3',
    'Python',
    'Java',
    'JavaScript',
    'TypeScript',
    'C#',
    'C',
    'Go',
    'Rust',
    'Kotlin',
    'Swift',
    'Ruby',
    'PHP',
    'Scala',
    'Dart',
    'MySQL',
    'PostgreSQL'
  ];

  for (const node of Array.from(headerBadges)) {
    if (isInsideInteractiveEditor(node)) continue;
    const t = (node.textContent || '').trim();
    if (t.length > 25) continue;
    for (const lang of knownLangs) {
      if (t.toLowerCase() === lang.toLowerCase()) {
        return normalizeLanguageDisplay(lang);
      }
    }
  }

  return 'Unknown';
}

/**
 * Strictly extracts the ACTUAL submitted source code from the submission details DOM.
 * NEVER reads from the active Monaco/CodeMirror editor to avoid saving edited or wrong code.
 */
export function extractSubmittedCodeFromDom(doc: Document = document): {
  code?: string;
  language?: string;
} {
  const candidates: Element[] = [];

  const primarySelectors = [
    '[data-e2e-locator="submission-code"] code',
    '[data-e2e-locator="submission-code"] pre',
    '[data-e2e-locator="submission-code"]',
    '[data-cy="submission-code"] code',
    '[data-cy="submission-code"]',
    'pre > code[class*="language-"]',
    'div[class*="submission"] pre code',
    'div[class*="submission"] pre'
  ];

  for (const sel of primarySelectors) {
    const found = doc.querySelectorAll(sel);
    for (const el of Array.from(found)) {
      if (!isInsideInteractiveEditor(el)) {
        candidates.push(el);
      }
    }
  }

  for (const el of candidates) {
    // Handle line-numbered code blocks if lines are wrapped in <span> or <tr> without grabbing line numbers
    const lineNodes = el.querySelectorAll('.code-line, [data-line-number]');
    let rawCode = '';
    if (lineNodes.length > 0) {
      rawCode = Array.from(lineNodes)
        .map((n) => n.textContent || '')
        .join('\n');
    } else {
      rawCode = el.textContent || '';
    }

    const cleaned = rawCode.replace(/\u00a0/g, ' ').replace(/\r\n/g, '\n').trimEnd();
    if (cleaned.trim().length >= 10) {
      const language = extractLanguageNearSubmissionCode(el, doc);
      return { code: cleaned, language };
    }
  }

  return {};
}

export function extractLeetCodeProblemSummary(
  doc: Document = document,
  url: string = window.location.href
): {
  problemTitle: string;
  problemNumber: string;
  problemSlug: string;
  problemUrl: string;
  difficulty: LeetCodeSubmission['difficulty'];
  topicTags: string[];
  problemDescription?: string;
} {
  const slug = extractProblemSlugFromUrl(url) || 'unknown-problem';
  const titleEl =
    doc.querySelector(`a[href*="/problems/${slug}"]`) ||
    doc.querySelector('[data-cy="question-title"]') ||
    doc.querySelector('div[class*="text-title-large"]');

  const rawTitle = (titleEl?.textContent || '').trim() || doc.title;
  const parsed = parseTitleAndNumber(rawTitle, slug);

  return {
    problemTitle: parsed.title,
    problemNumber: parsed.number,
    problemSlug: slug,
    problemUrl: `https://leetcode.com/problems/${slug}/`,
    difficulty: extractDifficulty(doc),
    topicTags: extractTopicTags(doc),
    problemDescription: extractProblemDescription(doc)
  };
}

export function extractAcceptedLeetCodeSubmission(
  doc: Document = document,
  url: string = window.location.href
): LeetCodeExtractionResult {
  const summary = extractLeetCodeProblemSummary(doc, url);
  const submissionId = extractSubmissionIdFromUrl(url);
  const { code, language } = extractSubmittedCodeFromDom(doc);

  if (!code) {
    return {
      ok: false,
      reason:
        'Accepted verdict detected, but the submitted source code could not be extracted from the submission details view. StudySync will not substitute the active editor code.',
      partial: {
        problemTitle: summary.problemTitle,
        problemNumber: summary.problemNumber,
        problemSlug: summary.problemSlug,
        problemUrl: summary.problemUrl,
        difficulty: summary.difficulty,
        language,
        submissionId
      }
    };
  }

  const finalLanguage = language || 'Unknown';
  const fileExtension = resolveFileExtension(finalLanguage);
  const { runtime, memory } = extractRuntimeAndMemory(doc);

  return {
    ok: true,
    submission: {
      platform: 'leetcode',
      problemTitle: summary.problemTitle,
      problemNumber: summary.problemNumber,
      problemSlug: summary.problemSlug,
      problemUrl: summary.problemUrl,
      difficulty: summary.difficulty,
      topicTags: summary.topicTags,
      language: finalLanguage,
      fileExtension,
      code,
      submissionId,
      submissionTimestamp: new Date().toISOString(),
      runtime,
      memory,
      status: 'Accepted',
      problemDescription: summary.problemDescription
    }
  };
}
