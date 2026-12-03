export type PlatformId = 'leetcode' | 'chatgpt' | 'gemini';

export type ActivityStatus = 'pending' | 'synced' | 'failed' | 'draft';

export interface RepoConfig {
  owner: string;
  name: string;
  branch: string;
}

export interface GitHubAuthCredentials {
  token: string;
  username: string;
  avatarUrl?: string;
  name?: string;
  validatedAt: string;
  tokenStatus: 'valid' | 'invalid' | 'missing';
}

export interface PlatformSettings {
  leetcode: {
    enabled: boolean;
    autoPublish: boolean;
  };
  chatgpt: {
    enabled: boolean;
    defaultCategory: string;
    includeTimestamps: boolean;
  };
  gemini: {
    enabled: boolean;
    defaultCategory: string;
    includeTimestamps: boolean;
  };
}

export interface SyncSettings {
  paused: boolean;
  dailyDigestEnabled: boolean;
  dailyDigestTime: string; // HH:MM in 24h local time
  dailyDigestRepo: PlatformId;
  autoRetry: boolean;
  lastSyncAt?: string;
  lastDigestDate?: string;
}

export interface PrivacySettings {
  excludedConversationPatterns: string[];
}

export interface StudySyncSettings {
  onboardingCompleted: boolean;
  repos: {
    leetcode: RepoConfig;
    chatgpt: RepoConfig;
    gemini: RepoConfig;
  };
  platforms: PlatformSettings;
  sync: SyncSettings;
  privacy: PrivacySettings;
}

export interface GitHubRepoSummary {
  id: number;
  name: string;
  fullName: string;
  owner: string;
  defaultBranch: string;
  private: boolean;
  permissions?: {
    admin?: boolean;
    push?: boolean;
    pull?: boolean;
  };
  htmlUrl: string;
}

export interface RepoConnectionTestResult {
  ok: boolean;
  owner: string;
  repo: string;
  branch: string;
  canWrite: boolean;
  isEmptyRepo?: boolean;
  error?: string;
}

export interface LeetCodeSubmission {
  platform: 'leetcode';
  problemTitle: string;
  problemNumber: string;
  problemSlug: string;
  problemUrl: string;
  difficulty: 'Easy' | 'Medium' | 'Hard' | 'Unknown';
  topicTags: string[];
  language: string;
  fileExtension: string;
  code: string;
  submissionId?: string;
  submissionTimestamp: string;
  runtime?: string;
  memory?: string;
  status: 'Accepted';
  problemDescription?: string;
}

export interface ConversationMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  codeBlocks: Array<{
    language: string;
    code: string;
  }>;
  links: Array<{
    text: string;
    url: string;
  }>;
  formulas: string[];
  timestamp?: string;
}

export interface ExtractedConversation {
  platform: 'chatgpt' | 'gemini';
  title: string;
  sourceUrl: string;
  capturedAt: string;
  messages: ConversationMessage[];
  isPotentiallyIncomplete: boolean;
  incompleteReason?: string;
  totalTurnElementsDetected?: number;
}

export interface SessionDraft {
  draftId: string;
  platform: 'chatgpt' | 'gemini';
  title: string;
  category: string;
  tags: string[];
  filePath: string;
  markdown: string;
  extracted: ExtractedConversation;
  createdAt: string;
}

export interface FileUploadSpec {
  path: string;
  content: string;
  encoding?: 'utf-8';
}

export interface ActivityRecord {
  id: string;
  platform: PlatformId;
  title: string;
  category: string;
  repoOwner: string;
  repoName: string;
  branch: string;
  filePath: string;
  codeFilePath?: string;
  commitMessage: string;
  commitSha?: string;
  htmlUrl?: string;
  status: ActivityStatus;
  createdAt: string;
  updatedAt: string;
  syncedAt?: string;
  submissionId?: string;
  contentHash: string;
  sourceUrl: string;
  lastError?: string;
  retryCount: number;
  metadata?: {
    difficulty?: string;
    language?: string;
    runtime?: string;
    memory?: string;
    problemNumber?: string;
    tags?: string[];
  };
}

export interface QueueItem {
  id: string;
  activityId: string;
  platform: PlatformId;
  repoOwner: string;
  repoName: string;
  branch: string;
  files: FileUploadSpec[];
  commitMessage: string;
  status: 'pending' | 'processing' | 'failed';
  retryCount: number;
  nextRetryAt: string;
  lastError?: string;
  createdAt: string;
}

export interface DailyDigestRecord {
  dateKey: string; // YYYY-MM-DD
  repoOwner: string;
  repoName: string;
  branch: string;
  filePath: string;
  htmlUrl?: string;
  commitSha?: string;
  activityIds: string[];
  contentHash: string;
  generatedAt: string;
}

export interface LeetCodePageStatus {
  onProblemPage: boolean;
  problemTitle?: string;
  problemNumber?: string;
  problemSlug?: string;
  difficulty?: string;
  detectorState: 'idle' | 'watching' | 'judging' | 'accepted' | 'extraction_failed' | 'disabled' | 'paused';
  lastExtractionError?: string;
  recentAccepted?: Array<{
    title: string;
    submissionId?: string;
    timestamp: string;
    status: ActivityStatus;
    htmlUrl?: string;
  }>;
}

export interface PopupStateSnapshot {
  auth: {
    connected: boolean;
    username?: string;
    tokenStatus: 'valid' | 'invalid' | 'missing';
  };
  settings: StudySyncSettings;
  todayCount: number;
  pendingCount: number;
  failedCount: number;
  lastSyncAt?: string;
  recentLeetCode: ActivityRecord[];
}
