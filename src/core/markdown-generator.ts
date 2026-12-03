import {
  getLocalDateKey,
  normalizeLanguageDisplay,
  sanitizeCategoryPath,
  sanitizeMarkdownText,
  sanitizeSlugSegment
} from '../shared/utils';
import type {
  ActivityRecord,
  ExtractedConversation,
  LeetCodeSubmission
} from '../shared/types';
import { categorizeConversation, categorizeLeetCodeProblem } from './categorizer';

interface CodeStructureSignals {
  usesHashMap: boolean;
  usesSort: boolean;
  usesBinarySearch: boolean;
  usesTwoPointers: boolean;
  usesSlidingWindow: boolean;
  usesRecursion: boolean;
  usesDpTable: boolean;
  usesQueueBfs: boolean;
  usesStack: boolean;
  loopNestingDepth: number;
}

function analyzeSubmittedCodeSignals(code: string): CodeStructureSignals {
  const clean = code || '';
  const usesHashMap = /\b(unordered_map|unordered_set|HashMap|HashSet|dict\(|new Map|new Set|Counter|defaultdict|\{\})\b/.test(
    clean
  );
  const usesSort = /\b(sort\(|Arrays\.sort|Collections\.sort|sorted\()\b/.test(clean);
  const usesBinarySearch =
    /(mid\s*=\s*.*(\+|>>)\s*.*\/\s*2|mid\s*=.*(low|left).*(high|right))/.test(clean);
  const usesTwoPointers =
    /\b(left|low|l)\b[\s\S]{0,200}\b(right|high|r)\b/.test(clean) &&
    /(left\+\+|right--|l\+\+|r--|\bl\s*\+=\s*1|\br\s*-=\s*1)/.test(clean);
  const usesSlidingWindow =
    /\b(window|left|start)\b[\s\S]{0,240}\bwhile\b[\s\S]{0,160}(left|start)(\+\+|\s*\+=)/.test(
      clean
    );

  // Detect self-call recursion inside class/function
  const fnMatch = clean.match(/\b(?:def|function|int|void|bool|string|vector|List|public\s+\w+)\s+([a-zA-Z_]\w*)\s*\(/);
  const fnName = fnMatch?.[1];
  const usesRecursion = Boolean(
    fnName &&
      fnName !== 'main' &&
      (clean.match(new RegExp(`\\b${fnName}\\s*\\(`, 'g'))?.length || 0) >= 2
  );

  const usesDpTable = /\b(dp|memo|cache)\s*(\[|\(|=)/.test(clean);
  const usesQueueBfs = /\b(queue|deque|Queue|LinkedList|popleft|shift\()\b/.test(clean);
  const usesStack = /\b(stack|Stack|push\(|pop\()\b/.test(clean);

  // Conservative estimate of loop nesting depth
  const lines = clean.split('\n');
  let currentLoops = 0;
  let maxDepth = 0;
  let braceBalanceAtLoop: number[] = [];
  let braces = 0;

  for (const line of lines) {
    const trimmed = line.trim();
    if (/^(for|while)\b/.test(trimmed) || /\b(for|while)\s*\(/.test(trimmed)) {
      currentLoops++;
      maxDepth = Math.max(maxDepth, currentLoops);
      braceBalanceAtLoop.push(braces);
    }
    const opens = (trimmed.match(/\{/g) || []).length;
    const closes = (trimmed.match(/\}/g) || []).length;
    braces += opens - closes;
    while (
      braceBalanceAtLoop.length > 0 &&
      braces <= braceBalanceAtLoop[braceBalanceAtLoop.length - 1] &&
      closes > 0
    ) {
      braceBalanceAtLoop.pop();
      currentLoops = Math.max(0, currentLoops - 1);
    }
  }

  return {
    usesHashMap,
    usesSort,
    usesBinarySearch,
    usesTwoPointers: usesTwoPointers && !usesBinarySearch,
    usesSlidingWindow,
    usesRecursion,
    usesDpTable,
    usesQueueBfs,
    usesStack,
    loopNestingDepth: maxDepth
  };
}

export function buildLeetCodePaths(submission: LeetCodeSubmission): {
  category: string;
  folderName: string;
  codeFileName: string;
  codeFilePath: string;
  readmeFilePath: string;
} {
  const category = categorizeLeetCodeProblem(submission);
  const folderName = sanitizeSlugSegment(submission.problemTitle || submission.problemSlug, 'Problem');
  const codeFileName = `solution.${submission.fileExtension || 'txt'}`;
  const baseDir = `${category}/${folderName}`;

  return {
    category,
    folderName,
    codeFileName,
    codeFilePath: `${baseDir}/${codeFileName}`,
    readmeFilePath: `${baseDir}/README.md`
  };
}

export function generateLeetCodeReadme(submission: LeetCodeSubmission): {
  markdown: string;
  category: string;
  codeFileName: string;
  codeFilePath: string;
  readmeFilePath: string;
} {
  const { category, codeFileName, codeFilePath, readmeFilePath } = buildLeetCodePaths(submission);
  const dateSolved = getLocalDateKey(new Date(submission.submissionTimestamp));
  const languageDisplay = normalizeLanguageDisplay(submission.language);
  const signals = analyzeSubmittedCodeSignals(submission.code);

  const approaches: string[] = [];
  if (signals.usesBinarySearch) approaches.push('Binary Search over a monotonic search space');
  if (signals.usesHashMap) approaches.push('Hash Table / Map lookup for O(1) average-time checks');
  if (signals.usesTwoPointers) approaches.push('Two-pointer traversal');
  if (signals.usesSlidingWindow) approaches.push('Sliding window expansion and contraction');
  if (signals.usesDpTable) approaches.push('Dynamic Programming / memoized state transitions');
  if (signals.usesQueueBfs) approaches.push('Queue-based Breadth-First traversal');
  if (signals.usesStack) approaches.push('Stack-based LIFO state tracking');
  if (signals.usesRecursion && !signals.usesDpTable) approaches.push('Recursive / Depth-First exploration');
  if (signals.usesSort) approaches.push('Sorting followed by structured scan');

  const approachText =
    approaches.length > 0
      ? `The accepted ${languageDisplay} submission applies ${approaches.join(', ')}.`
      : `The accepted ${languageDisplay} submission solves the problem directly using iterative control flow and standard data structures.`;

  const algorithmSteps: string[] = [
    'Initialize the required variables and auxiliary data structures used in the solution.',
    ...(signals.usesSort ? ['Sort the input collection before traversing elements.'] : []),
    ...(signals.usesBinarySearch
      ? ['Maintain search bounds, compute the midpoint each iteration, and narrow the range based on the condition.']
      : []),
    ...(signals.usesHashMap
      ? ['Record seen values or frequencies in a hash map/set and query complements/matches in constant average time.']
      : []),
    ...(signals.usesTwoPointers
      ? ['Advance left/right pointers based on problem invariants until the pointers cross.']
      : []),
    ...(signals.usesDpTable
      ? ['Populate base cases and compute subsequent DP states from prior subproblem results.']
      : []),
    ...(signals.usesQueueBfs
      ? ['Push starting state(s) into a queue and process nodes level-by-level while marking visited states.']
      : []),
    ...(signals.usesRecursion
      ? ['Handle recursion base cases first, then combine results from recursive subcalls.']
      : []),
    'Return the final computed result once traversal or evaluation completes.'
  ];

  let timeComplexity = 'Depends on input size `n` and observed loop/recursive branching (verify against problem constraints).';
  let spaceComplexity = 'O(1) auxiliary space if only fixed scalar variables are allocated.';

  if (signals.usesBinarySearch && signals.loopNestingDepth <= 1) {
    timeComplexity = 'O(log n) — search interval halves each iteration (assuming single binary search pass).';
  } else if (signals.usesSort && signals.loopNestingDepth <= 1) {
    timeComplexity = 'O(n log n) — dominated by sorting the input.';
  } else if (signals.loopNestingDepth === 1 && !signals.usesRecursion) {
    timeComplexity = 'O(n) — single linear pass over the input.';
  } else if (signals.loopNestingDepth >= 2 && !signals.usesSlidingWindow) {
    timeComplexity = `O(n^${Math.min(signals.loopNestingDepth, 3)}) — nested iteration observed (depth ${signals.loopNestingDepth}).`;
  }

  if (signals.usesHashMap || signals.usesDpTable || signals.usesQueueBfs || signals.usesStack || signals.usesRecursion) {
    spaceComplexity = 'O(n) — auxiliary space for the hash structure, DP state, queue/stack, or recursion call stack.';
  }

  const problemSummaryText = submission.problemDescription
    ? sanitizeMarkdownText(submission.problemDescription).slice(0, 700)
    : `Solution for LeetCode problem **${submission.problemNumber ? `${submission.problemNumber}. ` : ''}${submission.problemTitle}**${submission.topicTags.length ? ` (Topics: ${submission.topicTags.join(', ')})` : ''}. See the [original problem statement](${submission.problemUrl}) for full constraints and examples.`;

  const edgeCases = [
    'Minimum-size or empty input cases allowed by problem constraints.',
    'Duplicate values or repeated elements.',
    signals.usesBinarySearch ? 'Boundary conditions when target equals first/last element or is absent (avoid midpoint overflow).' : null,
    signals.usesRecursion ? 'Base cases and maximum recursion depth on skewed/large inputs.' : null,
    'Large values or boundary limits that could affect numeric types.'
  ].filter(Boolean) as string[];

  const extraStats = [
    submission.submissionId ? `- Submission ID: \`${submission.submissionId}\`` : null,
    submission.runtime ? `- Runtime: ${submission.runtime}` : null,
    submission.memory ? `- Memory Usage: ${submission.memory}` : null
  ]
    .filter(Boolean)
    .join('\n');

  const markdown = `# ${submission.problemTitle}

- Platform: LeetCode
- Problem Number: ${submission.problemNumber || 'N/A'}
- Difficulty: ${submission.difficulty}
- Language: ${languageDisplay}
- Date Solved: ${dateSolved}
- Original Problem Link: ${submission.problemUrl}
${extraStats ? `${extraStats}\n` : ''}
## Problem Summary

${problemSummaryText}

## Approach

${approachText}

## Algorithm

${algorithmSteps.map((step, i) => `${i + 1}. ${step}`).join('\n')}

## Complexity Analysis

- Time Complexity: ${timeComplexity}
- Space Complexity: ${spaceComplexity}

## Edge Cases

${edgeCases.map((c) => `- ${c}`).join('\n')}

## Submitted Solution

The accepted source code is stored separately in [${codeFileName}](./${codeFileName}).
`;

  return {
    markdown: sanitizeMarkdownText(markdown) + '\n',
    category,
    codeFileName,
    codeFilePath,
    readmeFilePath
  };
}

function extractQuestionsFromConversation(conversation: ExtractedConversation): string[] {
  const questions: string[] = [];
  for (const msg of conversation.messages) {
    if (msg.role !== 'user') continue;
    const cleaned = msg.content.replace(/\s+/g, ' ').trim();
    if (!cleaned) continue;
    const firstSentence = cleaned.split(/(?<=[.?!])\s+/)[0] || cleaned;
    const concise = firstSentence.length > 220 ? `${firstSentence.slice(0, 217)}...` : firstSentence;
    questions.push(concise);
  }
  return questions;
}

function extractHeadingsAndConcepts(conversation: ExtractedConversation): string[] {
  const concepts: string[] = [];
  const seen = new Set<string>();

  for (const msg of conversation.messages) {
    if (msg.role !== 'assistant') continue;
    const lines = msg.content.split('\n');
    for (let i = 0; i < lines.length; i++) {
      const line = lines[i].trim();
      // Capture markdown headings or bold bullet lead-ins
      const headingMatch = line.match(/^#{1,4}\s+(.+)$/);
      const boldLeadMatch = line.match(/^(?:[-*]|\d+\.)\s+\*\*(.+?)\*\*\s*[:-]?\s*(.*)$/);

      if (headingMatch) {
        const title = headingMatch[1].trim();
        if (title.length > 2 && title.length < 120 && !seen.has(title.toLowerCase())) {
          seen.add(title.toLowerCase());
          // Grab next non-empty paragraph line as context if available
          const nextLine = lines
            .slice(i + 1, i + 4)
            .map((l) => l.trim())
            .find((l) => l && !l.startsWith('#') && !l.startsWith('```'));
          concepts.push(nextLine ? `**${title}**: ${nextLine}` : `**${title}**`);
        }
      } else if (boldLeadMatch) {
        const label = boldLeadMatch[1].trim();
        const detail = boldLeadMatch[2].trim();
        if (label.length > 2 && !seen.has(label.toLowerCase())) {
          seen.add(label.toLowerCase());
          concepts.push(detail ? `**${label}**: ${detail}` : `**${label}**`);
        }
      }
    }
  }

  return concepts.slice(0, 15);
}

function extractTakeaways(conversation: ExtractedConversation): string[] {
  const takeaways: string[] = [];
  const assistantMsgs = conversation.messages.filter((m) => m.role === 'assistant');

  for (const msg of assistantMsgs) {
    const lines = msg.content.split('\n');
    for (const raw of lines) {
      const line = raw.trim();
      if (/^(?:[-*]|\d+\.)\s+/.test(line)) {
        const cleaned = line.replace(/^(?:[-*]|\d+\.)\s+/, '').trim();
        if (
          cleaned.length >= 20 &&
          cleaned.length <= 280 &&
          /\b(key|important|note|remember|summary|takeaway|best|avoid|ensure|always|never|complexity|advantage|trade-?off)\b/i.test(
            cleaned
          )
        ) {
          takeaways.push(cleaned);
        }
      }
    }
  }

  if (takeaways.length === 0 && assistantMsgs.length > 0) {
    // Fall back to first substantive sentence of the concluding assistant turns
    for (const msg of assistantMsgs.slice(-3)) {
      const plain = msg.content
        .replace(/```[\s\S]*?```/g, '')
        .replace(/\s+/g, ' ')
        .trim();
      if (plain) {
        const sentence = plain.split(/(?<=[.?!])\s+/)[0];
        if (sentence && sentence.length > 20) {
          takeaways.push(sentence.slice(0, 260));
        }
      }
    }
  }

  return Array.from(new Set(takeaways)).slice(0, 8);
}

function extractTechnicalApproaches(conversation: ExtractedConversation): string[] {
  const approaches: string[] = [];
  for (const msg of conversation.messages) {
    if (msg.role !== 'assistant') continue;
    const sections = msg.content.split(/\n(?=#{1,4}\s+)/);
    for (const sec of sections) {
      if (/\b(algorithm|approach|complexity|step|architecture|workflow|implementation|method|solution)\b/i.test(sec)) {
        const snippet = sec
          .replace(/```[\s\S]*?```/g, '[code snippet preserved below]')
          .trim()
          .slice(0, 900);
        if (snippet) {
          approaches.push(snippet);
        }
      }
    }
  }
  return approaches.slice(0, 5);
}

function buildDetailedNotesBody(
  conversation: ExtractedConversation,
  includeTimestamps: boolean
): string {
  const chunks: string[] = [];
  let turnIndex = 0;

  for (const msg of conversation.messages) {
    if (msg.role === 'user') {
      turnIndex++;
      const ts = includeTimestamps && msg.timestamp ? ` _(${msg.timestamp})_` : '';
      const promptText = msg.content.trim();
      chunks.push(`### Prompt ${turnIndex}${ts}\n\n${promptText}`);
    } else {
      // Strip redundant duplicate fenced code blocks only if we want readable prose, OR keep inline context and note code in Code Examples
      const body = msg.content.trim();
      chunks.push(`#### Explanation\n\n${body}`);
    }
  }

  return chunks.join('\n\n');
}

function collectCodeBlocks(conversation: ExtractedConversation): string {
  const blocks: Array<{ language: string; code: string; turn: number }> = [];
  conversation.messages.forEach((msg, idx) => {
    for (const cb of msg.codeBlocks) {
      if (cb.code.trim()) {
        blocks.push({
          language: cb.language || 'text',
          code: cb.code.trimEnd(),
          turn: idx + 1
        });
      }
    }
  });

  if (blocks.length === 0) {
    return '_No code snippets were present in the captured conversation._';
  }

  return blocks
    .map(
      (b, idx) =>
        `### Snippet ${idx + 1} (${b.language}, Turn ${b.turn})\n\n\`\`\`${b.language}\n${b.code}\n\`\`\``
    )
    .join('\n\n');
}

function collectReferences(conversation: ExtractedConversation): string {
  const seen = new Set<string>();
  const refs: Array<{ text: string; url: string }> = [];

  for (const msg of conversation.messages) {
    for (const link of msg.links) {
      if (!link.url || !/^https?:\/\//i.test(link.url)) continue;
      if (seen.has(link.url)) continue;
      seen.add(link.url);
      refs.push(link);
    }
  }

  if (refs.length === 0) {
    return `- [Original ${conversation.platform === 'chatgpt' ? 'ChatGPT' : 'Gemini'} Conversation](${conversation.sourceUrl})`;
  }

  return [
    `- [Original ${conversation.platform === 'chatgpt' ? 'ChatGPT' : 'Gemini'} Conversation](${conversation.sourceUrl})`,
    ...refs.map((r) => `- [${r.text || r.url}](${r.url})`)
  ].join('\n');
}

export function buildStudyFilePath(category: string, title: string): string {
  const cleanCat = sanitizeCategoryPath(category, 'Research');
  const cleanTitle = sanitizeSlugSegment(title, 'Study-Session');
  return `${cleanCat}/${cleanTitle}.md`;
}

export function generateStudySessionMarkdown(
  conversation: ExtractedConversation,
  options?: {
    titleOverride?: string;
    categoryOverride?: string;
    includeTimestamps?: boolean;
  }
): {
  title: string;
  category: string;
  tags: string[];
  filePath: string;
  markdown: string;
} {
  const title = (options?.titleOverride || conversation.title || 'Study Session').trim();
  const autoClassified = categorizeConversation(conversation);
  const category = sanitizeCategoryPath(
    options?.categoryOverride || autoClassified.category,
    autoClassified.category
  );
  const tags = autoClassified.tags;
  const filePath = buildStudyFilePath(category, title);
  const dateStr = getLocalDateKey(new Date(conversation.capturedAt));

  const questions = extractQuestionsFromConversation(conversation);
  const concepts = extractHeadingsAndConcepts(conversation);
  const takeaways = extractTakeaways(conversation);
  const approaches = extractTechnicalApproaches(conversation);
  const detailedNotes = buildDetailedNotesBody(conversation, Boolean(options?.includeTimestamps));
  const codeSection = collectCodeBlocks(conversation);
  const referencesSection = collectReferences(conversation);

  const userCount = conversation.messages.filter((m) => m.role === 'user').length;
  const assistantCount = conversation.messages.filter((m) => m.role === 'assistant').length;
  const overview = `Structured ${conversation.platform === 'chatgpt' ? 'study notes' : 'research notes'} captured from ${conversation.platform === 'chatgpt' ? 'ChatGPT' : 'Google Gemini'} covering **${title}** (${userCount} user prompt${userCount === 1 ? '' : 's'}, ${assistantCount} response${assistantCount === 1 ? '' : 's'}).${
    conversation.isPotentiallyIncomplete
      ? `\n\n> **Capture Notice:** ${conversation.incompleteReason || 'Some earlier messages in this long/virtualized conversation may not have been rendered in the DOM during capture.'}`
      : ''
  }`;

  const questionsBlock =
    questions.length > 0
      ? questions.map((q) => `- ${q}`).join('\n')
      : '- No explicit user questions extracted.';

  const conceptsBlock =
    concepts.length > 0
      ? concepts.map((c) => `- ${c}`).join('\n')
      : '- See Detailed Notes below for the full conceptual breakdown.';

  const takeawaysBlock =
    takeaways.length > 0
      ? takeaways.map((t) => `- ${t}`).join('\n')
      : '- Review the detailed explanations and code examples above for key points.';

  const tagsLine = tags.length > 0 ? tags.map((t) => `\`${t}\``).join(', ') : '`study-notes`';

  if (conversation.platform === 'chatgpt') {
    const approachesBlock =
      approaches.length > 0
        ? approaches.join('\n\n---\n\n')
        : '_No separate algorithmic breakdown was detected outside the detailed notes._';

    const md = `# ${title}

- Date: ${dateStr}
- Platform: ChatGPT
- Source Conversation: ${conversation.sourceUrl}
- Category: ${category}
- Tags: ${tagsLine}

## Overview

${overview}

## Questions Explored

${questionsBlock}

## Concepts Learned

${conceptsBlock}

## Detailed Notes

${detailedNotes}

## Algorithms / Technical Approaches

${approachesBlock}

## Code Examples

${codeSection}

## Important Takeaways

${takeawaysBlock}

## References

${referencesSection}
`;

    return {
      title,
      category,
      tags,
      filePath,
      markdown: sanitizeMarkdownText(md) + '\n'
    };
  }

  // Gemini format (Section 6)
  const keyFindingsBlock =
    approaches.length > 0
      ? approaches.join('\n\n---\n\n')
      : concepts.length > 0
        ? concepts.slice(0, 6).map((c) => `- ${c}`).join('\n')
        : '_Refer to Detailed Notes for complete findings from this Gemini session._';

  const md = `# ${title}

- Date: ${dateStr}
- Platform: Gemini
- Source Conversation: ${conversation.sourceUrl}
- Category: ${category}
- Tags: ${tagsLine}

## Overview

${overview}

## Questions Explored

${questionsBlock}

## Concepts and Explanations

${conceptsBlock}

## Detailed Notes

${detailedNotes}

## Code Examples

${codeSection}

## Key Findings

${keyFindingsBlock}

## Takeaways

${takeawaysBlock}

## References

${referencesSection}
`;

  return {
    title,
    category,
    tags,
    filePath,
    markdown: sanitizeMarkdownText(md) + '\n'
  };
}

export function generateDailyDigestMarkdown(
  dateKey: string,
  activities: ActivityRecord[]
): string {
  const leetcode = activities.filter((a) => a.platform === 'leetcode');
  const chatgpt = activities.filter((a) => a.platform === 'chatgpt');
  const gemini = activities.filter((a) => a.platform === 'gemini');

  const formatEntry = (a: ActivityRecord) => {
    const linkPart = a.htmlUrl ? ` ([GitHub](${a.htmlUrl}))` : ` (\`${a.filePath}\`)`;
    const meta =
      a.platform === 'leetcode'
        ? ` — ${a.metadata?.difficulty || 'Solved'} | ${a.metadata?.language || 'Code'}`
        : ` — \`${a.category}\``;
    return `- **${a.title}**${meta}${linkPart}`;
  };

  const lcSection =
    leetcode.length > 0
      ? leetcode.map(formatEntry).join('\n')
      : '- No LeetCode solutions captured on this date.';

  const cgSection =
    chatgpt.length > 0
      ? chatgpt.map(formatEntry).join('\n')
      : '- No ChatGPT study sessions saved on this date.';

  const gmSection =
    gemini.length > 0
      ? gemini.map(formatEntry).join('\n')
      : '- No Gemini research sessions saved on this date.';

  const outcomes: string[] = [];
  if (leetcode.length > 0) {
    const categories = Array.from(new Set(leetcode.map((l) => l.category)));
    outcomes.push(
      `Solved ${leetcode.length} LeetCode problem${leetcode.length === 1 ? '' : 's'} across ${categories.join(', ')}.`
    );
  }
  if (chatgpt.length > 0) {
    outcomes.push(
      `Documented ${chatgpt.length} ChatGPT study session${chatgpt.length === 1 ? '' : 's'}: ${chatgpt.map((c) => c.title).join(', ')}.`
    );
  }
  if (gemini.length > 0) {
    outcomes.push(
      `Captured ${gemini.length} Gemini research session${gemini.length === 1 ? '' : 's'}: ${gemini.map((g) => g.title).join(', ')}.`
    );
  }

  const links = activities
    .filter((a) => a.htmlUrl || a.sourceUrl)
    .map((a) => {
      const gh = a.htmlUrl ? `[GitHub File](${a.htmlUrl})` : `Pending (\`${a.filePath}\`)`;
      return `- ${a.title} (${a.platform}): ${gh} | [Original Source](${a.sourceUrl})`;
    });

  return `# Daily Learning Digest

- Date: ${dateKey}
- Total Captured Activities: ${activities.length}

## LeetCode

${lcSection}

## ChatGPT

${cgSection}

## Gemini

${gmSection}

## Key Learning Outcomes

${outcomes.length > 0 ? outcomes.map((o) => `- ${o}`).join('\n') : '- No activities recorded.'}

## Activity Links

${links.length > 0 ? links.join('\n') : '- No activity links available.'}
`;
}
