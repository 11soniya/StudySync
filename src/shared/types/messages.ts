import type {
  ActivityRecord,
  DailyDigestRecord,
  ExtractedConversation,
  GitHubAuthCredentials,
  GitHubRepoSummary,
  LeetCodePageStatus,
  LeetCodeSubmission,
  PlatformId,
  PopupStateSnapshot,
  QueueItem,
  RepoConfig,
  RepoConnectionTestResult,
  SessionDraft,
  StudySyncSettings
} from './index';

export type ExtensionMessage =
  // Safe status queries callable by content scripts (NEVER returns token!)
  | {
      type: 'GET_PLATFORM_STATE';
      platform: PlatformId;
    }
  // LeetCode automatic capture
  | {
      type: 'LEETCODE_SUBMISSION_ACCEPTED';
      submission: LeetCodeSubmission;
    }
  | {
      type: 'LEETCODE_EXTRACTION_FAILED';
      reason: string;
      problemTitle: string;
      problemNumber: string;
      problemSlug: string;
      problemUrl: string;
      difficulty: LeetCodeSubmission['difficulty'];
      language?: string;
      submissionId?: string;
    }
  | {
      type: 'LEETCODE_MANUAL_RECOVERY_SUBMIT';
      submission: LeetCodeSubmission;
    }
  // ChatGPT / Gemini manual Save Session
  | {
      type: 'OPEN_SESSION_PREVIEW';
      extracted: ExtractedConversation;
    }
  | {
      type: 'TRIGGER_POPUP_SAVE_SESSION';
    }
  | {
      type: 'GET_LEETCODE_PAGE_STATUS';
    }
  // Trusted extension UI -> Background
  | {
      type: 'GET_POPUP_SNAPSHOT';
    }
  | {
      type: 'GET_SETTINGS';
    }
  | {
      type: 'SAVE_SETTINGS';
      settings: StudySyncSettings;
    }
  | {
      type: 'GET_AUTH_INFO';
    }
  | {
      type: 'CONNECT_GITHUB';
      token: string;
    }
  | {
      type: 'DISCONNECT_GITHUB';
    }
  | {
      type: 'LIST_GITHUB_REPOS';
    }
  | {
      type: 'TEST_REPO_CONNECTION';
      repo: RepoConfig;
    }
  | {
      type: 'PUBLISH_SESSION_DRAFT';
      draft: SessionDraft;
    }
  | {
      type: 'SYNC_NOW';
    }
  | {
      type: 'RETRY_FAILED_UPLOADS';
    }
  | {
      type: 'RETRY_SINGLE_ACTIVITY';
      activityId: string;
    }
  | {
      type: 'GENERATE_DAILY_DIGEST_NOW';
      dateKey?: string;
    }
  | {
      type: 'TOGGLE_PAUSE';
      paused: boolean;
    }
  | {
      type: 'GET_DASHBOARD_DATA';
    }
  | {
      type: 'CLEAR_PENDING_QUEUE';
    }
  | {
      type: 'DELETE_ALL_ACTIVITIES';
    };

export type PlatformStateResponse = {
  enabled: boolean;
  autoPublish?: boolean;
  paused: boolean;
  githubConnected: boolean;
};

export type PublishSessionResponse =
  | {
      ok: true;
      activity: ActivityRecord;
      repoFullName: string;
      filePath: string;
      commitSha: string;
      htmlUrl: string;
      uploadedAt: string;
    }
  | {
      ok: false;
      error: string;
      queued?: boolean;
    };

export type DashboardDataSnapshot = {
  auth: Omit<GitHubAuthCredentials, 'token'> & { hasToken: boolean };
  settings: StudySyncSettings;
  activities: ActivityRecord[];
  queue: QueueItem[];
  digests: DailyDigestRecord[];
};

export type { LeetCodePageStatus, PopupStateSnapshot, GitHubRepoSummary, RepoConnectionTestResult };
