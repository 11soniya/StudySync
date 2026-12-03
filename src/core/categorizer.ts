import { sanitizeCategoryPath } from '../shared/utils';
import type { ExtractedConversation, LeetCodeSubmission } from '../shared/types';

const LEETCODE_TAG_FOLDER_MAP: Array<[RegExp, string]> = [
  [/dynamic programming|memoization/i, 'Dynamic-Programming'],
  [/binary search/i, 'Binary-Search'],
  [/linked list/i, 'Linked-Lists'],
  [/tree|bst|binary tree|segment tree|binary indexed tree/i, 'Trees'],
  [/trie/i, 'Tries'],
  [/graph|breadth-first|depth-first|topological|union find|shortest path/i, 'Graphs'],
  [/sliding window/i, 'Sliding-Window'],
  [/two pointers/i, 'Two-Pointers'],
  [/backtracking/i, 'Backtracking'],
  [/heap|priority queue/i, 'Heaps'],
  [/stack|monotonic stack/i, 'Stack'],
  [/hash table|hash map/i, 'Hash-Tables'],
  [/greedy/i, 'Greedy'],
  [/intervals/i, 'Intervals'],
  [/bit manipulation/i, 'Bit-Manipulation'],
  [/string/i, 'Strings'],
  [/array|matrix/i, 'Arrays'],
  [/math|geometry|number theory/i, 'Math-Geometry'],
  [/design/i, 'Design']
];

export function categorizeLeetCodeProblem(submission: Pick<LeetCodeSubmission, 'problemTitle' | 'topicTags' | 'code'>): string {
  // 1. Prefer LeetCode's own topic tags if extracted
  if (submission.topicTags && submission.topicTags.length > 0) {
    // Prioritize higher-specificity algorithmic folders over generic "Array"/"Hash Table"
    for (const [pattern, folder] of LEETCODE_TAG_FOLDER_MAP) {
      if (submission.topicTags.some((tag) => pattern.test(tag))) {
        return folder;
      }
    }
  }

  // 2. Fallback to title + submitted code heuristics
  const combined = `${submission.problemTitle}\n${submission.code}`;
  if (/\b(dp|memo|tabulation)\b/i.test(combined)) return 'Dynamic-Programming';
  if (/\bTreeNode\b|left.*right/i.test(combined)) return 'Trees';
  if (/\bListNode\b|->next|\.next\b/i.test(combined)) return 'Linked-Lists';
  if (/mid\s*=.*(left|low).*(right|high)/i.test(combined) || /binary\s+search/i.test(combined)) {
    return 'Binary-Search';
  }
  if (/\b(bfs|dfs|adj|adjacency|visited|numIslands|topological)\b/i.test(combined)) {
    return 'Graphs';
  }
  if (/\b(unordered_map|HashMap|dict|new Map|Counter)\b/.test(combined) && /two sum/i.test(combined)) {
    return 'Arrays';
  }
  if (/\b(stack|monotonic)\b/i.test(combined)) return 'Stack';
  if (/array|subarray|stock|nums\[/i.test(combined)) return 'Arrays';

  return 'General';
}

const STUDY_CATEGORY_RULES: Array<{
  category: string;
  keywords: RegExp[];
  weight?: number;
}> = [
  {
    category: 'DSA/Dynamic-Programming',
    keywords: [/\bdynamic programming\b/i, /\bmemoization\b/i, /\bknapsack\b/i, /\btabulation\b/i],
    weight: 3
  },
  {
    category: 'DSA/Trees',
    keywords: [/\bbinary tree\b/i, /\bbst\b/i, /\btrie\b/i, /\binorder\b/i, /\bpreorder\b/i, /\bpostorder\b/i, /\bavl\b/i],
    weight: 3
  },
  {
    category: 'DSA/Graphs',
    keywords: [/\bdijkstra\b/i, /\bbfs\b/i, /\bdfs\b/i, /\btopological sort\b/i, /\bunion find\b/i, /\bgraph traversal\b/i],
    weight: 3
  },
  {
    category: 'DSA/Linked-Lists',
    keywords: [/\blinked list\b/i, /\bfloyd('s)? cycle\b/i, /\bdoubly linked\b/i],
    weight: 3
  },
  {
    category: 'DSA/Arrays',
    keywords: [/\bsliding window\b/i, /\btwo pointers\b/i, /\bprefix sum\b/i, /\bbinary search\b/i, /\bkadane\b/i],
    weight: 2
  },
  {
    category: 'AI-ML',
    keywords: [
      /\btransformer\b/i,
      /\battention mechanism\b/i,
      /\bneural network\b/i,
      /\bmachine learning\b/i,
      /\bdeep learning\b/i,
      /\bllm\b/i,
      /\bai agent/i,
      /\brag\b/i,
      /\bfine-?tuning\b/i,
      /\bgradient descent\b/i,
      /\bpytorch\b/i,
      /\btensorflow\b/i
    ],
    weight: 3
  },
  {
    category: 'Computer-Science/Operating-Systems',
    keywords: [/\boperating system\b/i, /\bdeadlock\b/i, /\bmutex\b/i, /\bsemaphore\b/i, /\bvirtual memory\b/i, /\bpaging\b/i, /\bprocess scheduling\b/i],
    weight: 3
  },
  {
    category: 'Computer-Science/DBMS',
    keywords: [/\bdbms\b/i, /\bsql\b/i, /\bacid\b/i, /\bb-?tree\b/i, /\bnormalization\b/i, /\btransaction isolation\b/i, /\bpostgres/i],
    weight: 3
  },
  {
    category: 'Computer-Science/Computer-Networks',
    keywords: [/\btcp\/ip\b/i, /\bhttp\b/i, /\bhttps\b/i, /\bdns\b/i, /\btls\b/i, /\bosi model\b/i, /\bwebsocket\b/i],
    weight: 2
  },
  {
    category: 'Computer-Science/OOPS',
    keywords: [/\bobject[- ]oriented\b/i, /\bpolymorphism\b/i, /\binheritance\b/i, /\bencapsulation\b/i, /\bsolid principles\b/i, /\bdesign pattern\b/i],
    weight: 2
  },
  {
    category: 'Computer-Science/System-Design',
    keywords: [/\bsystem design\b/i, /\bload balancer\b/i, /\bconsistent hashing\b/i, /\bsharding\b/i, /\bcap theorem\b/i, /\bkafka\b/i, /\bredis\b/i],
    weight: 2
  },
  {
    category: 'Web-Development/NextJS',
    keywords: [/\bnext\.?js\b/i, /\bapp router\b/i, /\bserver component\b/i],
    weight: 3
  },
  {
    category: 'Web-Development/React',
    keywords: [/\breact\b/i, /\buseeffect\b/i, /\busememo\b/i, /\bjsx\b/i, /\bvirtual dom\b/i],
    weight: 2
  },
  {
    category: 'Web-Development/NodeJS',
    keywords: [/\bnode\.?js\b/i, /\bexpress\b/i, /\bevent loop\b/i, /\bnpm\b/i],
    weight: 2
  },
  {
    category: 'Web-Development/TypeScript',
    keywords: [/\btypescript\b/i, /\bgenerics\b/i, /\bdiscriminated union\b/i],
    weight: 2
  },
  {
    category: 'Web-Development/JavaScript',
    keywords: [/\bjavascript\b/i, /\bclosure\b/i, /\bprototype\b/i, /\basync\/await\b/i, /\bpromise\b/i],
    weight: 2
  },
  {
    category: 'Academic-Subjects',
    keywords: [/\btheorem\b/i, /\bproof\b/i, /\bcalculus\b/i, /\blinear algebra\b/i, /\bprobability\b/i, /\bcompiler\b/i, /\bautomata\b/i],
    weight: 2
  }
];

export function categorizeConversation(
  conversation: Pick<ExtractedConversation, 'title' | 'messages' | 'platform'>,
  fallbackCategory?: string
): { category: string; tags: string[] } {
  const sampleText = [
    conversation.title,
    ...conversation.messages.slice(0, 12).map((m) => m.content.slice(0, 1200))
  ].join('\n');

  let bestCategory = fallbackCategory || (conversation.platform === 'gemini' ? 'Research' : 'Computer-Science');
  let bestScore = 0;
  const matchedTags = new Set<string>();

  for (const rule of STUDY_CATEGORY_RULES) {
    let score = 0;
    for (const rx of rule.keywords) {
      if (rx.test(sampleText)) {
        score += rule.weight || 1;
        const cleanTag = rx.source
          .replace(/\\b/g, '')
          .replace(/\\s\+/g, ' ')
          .replace(/[\^$\\()[\]?.*]/g, '')
          .trim();
        if (cleanTag && cleanTag.length <= 24) {
          matchedTags.add(cleanTag.toLowerCase());
        }
      }
    }
    if (score > bestScore) {
      bestScore = score;
      bestCategory = rule.category;
    }
  }

  // Add code block languages as tags
  for (const msg of conversation.messages) {
    for (const cb of msg.codeBlocks) {
      if (cb.language && cb.language !== 'text') {
        matchedTags.add(cb.language.toLowerCase());
      }
    }
  }

  return {
    category: sanitizeCategoryPath(bestCategory, 'Research'),
    tags: Array.from(matchedTags).slice(0, 8)
  };
}
