# StudySync — Brave Browser Extension

**StudySync** is a local-first, privacy-focused Manifest V3 extension built specifically for **Brave Desktop** to track coding practice and technical study across **LeetCode**, **ChatGPT**, and **Google Gemini**, publishing structured code and Markdown notes to three separate GitHub repositories.

---

## Core Workflows

| Platform | Trigger | Behavior | Default Suggested Repo |
| --- | --- | --- | --- |
| **LeetCode** (`leetcode.com`) | Automatic on `Accepted` verdict | Extracts actual submitted code from submission details (never from the editor draft), generates `README.md` + `solution.<ext>`, pushes automatically to GitHub, and shows a toast/notification. | `leetcode-practice` |
| **ChatGPT** (`chatgpt.com`) | Manual **Save Session** button | Extracts the active open conversation in order, generates structured Markdown notes, opens an editable Preview tab, and pushes only after you click **Push to GitHub**. | `chatgpt-study` |
| **Google Gemini** (`gemini.google.com`) | Manual **Save Session** button | Independent adapter with the same extract → preview/edit → confirm → push workflow. | `gemini-study` |

---

## Technology Stack

- **Manifest V3** (Brave Desktop / Chromium-compatible APIs: `storage`, `alarms`, `notifications`)
- **React 18 + TypeScript + Vite + Tailwind CSS + Lucide React**
- **esbuild** for self-contained MV3 service worker and IIFE content scripts
- **IndexedDB** (`studysync_db`) for activity records, submission deduplication, upload retry queue, and daily digests
- **Chrome Storage API** (`chrome.storage.local`) for settings and isolated GitHub credentials
- **GitHub REST API** (`2022-11-28`) with Contents API & Git Data API atomic multi-file commits
- **Vitest + jsdom** for automated testing

---

## Project Structure

```text
src/
  background/          MV3 service worker, alarms, GitHub worker, sync manager
  content/
    adapters/
      leetcode/        Submission detector, DOM extractor, adapter
      chatgpt/         SPA observer, conversation extractor, Save Session button
      gemini/          SPA observer, conversation extractor, Save Session button
    shared/            Shadow DOM UI helpers, toast notifications, DOM-to-Markdown
  core/                Activity engine, categorizer, Markdown generator, deduplication, queue, daily digest
  github/              REST client, token auth, repo test/listing, commit messages, SHA-safe uploader
  storage/             IndexedDB wrapper and isolated settings/credentials store
  popup/               Extension popup UI
  onboarding/          8-step initial setup wizard
  preview/             Save Session editable Markdown preview & publish confirmation
  dashboard/           Full management dashboard (Overview, History, Repos, Platforms, Sync, Privacy)
  shared/              Types, constants, utilities, shared UI components
tests/                 Vitest unit & integration test suites
scripts/build.mjs      Production build script producing dist/
manifest.json          Manifest V3 configuration
```

---

## Running & Building the Project

### Prerequisites

- Node.js 20+ (tested on Node v22.14.0)
- npm 10+
- **Brave Browser** (Desktop)

### Install Dependencies

```bash
npm install
```

### Run Automated Tests

```bash
npm test
```

### Build the Brave Extension

```bash
npm run build
```

This runs `tsc --noEmit` followed by `scripts/build.mjs`, outputting a ready-to-load Brave extension into `dist/`.

---

## Installing in Brave Browser

1. Build the extension (`npm run build`).
2. Open Brave Desktop and navigate to:
   ```text
   brave://extensions
   ```
3. Enable **Developer mode** (toggle in the top-right corner).
4. Click **Load unpacked**.
5. Select the `dist/` folder inside this repository (`./dist`).
6. On first install, StudySync automatically opens the **Setup Wizard**. You can also pin StudySync from Brave's extensions puzzle icon.

---

## Configuring GitHub Authentication

StudySync uses a **GitHub Fine-grained Personal Access Token (PAT)** with zero mandatory backend servers.

1. Go to GitHub → **Settings** → **Developer settings** → **Personal access tokens** → **Fine-grained tokens** → **Generate new token**.
2. Under **Repository access**, select **Only select repositories** and choose your three study repositories (for example: `leetcode-practice`, `chatgpt-study`, `gemini-study`).
3. Under **Repository permissions**, grant ONLY:
   - **Contents**: `Read and write`
   - **Metadata**: `Read-only`
4. Copy the `github_pat_...` token and paste it into StudySync's **Onboarding Wizard** (or **Dashboard → Repository Settings**).
5. Select or enter each repository name + branch (`main`) and click **Test Connection** to verify write access before saving.

### Security Limitations of Local Extension Storage

- StudySync stores your token separately from activity data under `chrome.storage.local` and **never** exposes it to website DOMs or content scripts.
- However, browser extension local storage is stored inside your local Brave profile directory on disk and is not hardware-encrypted. Always scope your fine-grained PAT strictly to your study repositories and revoke it from GitHub if your machine is compromised.

---

## Testing Each Integration in Brave

### 1. LeetCode (`https://leetcode.com`)

1. Open any problem (e.g., `Two Sum`).
2. Click the StudySync extension icon to confirm it shows the current problem and `Watching`.
3. Submit a solution:
   - If it gets `Wrong Answer` or `Time Limit Exceeded`, StudySync **does not** save it.
   - When it receives `Accepted`, StudySync extracts the actual submitted code from the submission details panel, generates `README.md` + `solution.<ext>`, pushes both in a commit to your LeetCode repository, and displays `"Accepted solution saved to GitHub."`
   - If LeetCode hides or fails to render the submission code block, StudySync refuses to substitute unsubmitted editor code and opens a **Manual Recovery** prompt in the popup.

### 2. ChatGPT (`https://chatgpt.com`)

1. Open a conversation thread on ChatGPT.
2. Click the floating **Save Session** button (top-right) or click **Save Session (Backup Trigger)** in the StudySync popup.
3. Review the extracted turns, edit the title/category/Markdown in the Preview tab, and click **Push to GitHub**.
4. Confirm the repository, file path, commit SHA, and clickable GitHub URL shown upon completion.

### 3. Google Gemini (`https://gemini.google.com`)

1. Open a conversation on Google Gemini.
2. Click the floating **Save Session** button (or the popup backup button).
3. Review and edit the generated notes in the Preview tab, then click **Push to GitHub**.

---

## Daily Digest & Scheduled Retry

- **Daily Digest**: Runs via `chrome.alarms` at your configured local time and creates `Daily-Digests/YYYY-MM-DD.md` using **only** activities already captured on that date. It never fabricates activities and never auto-publishes open ChatGPT or Gemini chats.
- **Retry Queue**: Failed uploads (network outages, rate limits, etc.) remain in IndexedDB (`pending_queue`) and retry automatically every 15 minutes and when Brave restarts.
- **Brave Scheduler Caveat**: Chromium/Brave `chrome.alarms` cannot fire while Brave is completely closed. Missed retries execute automatically on next browser startup.

---

## Known Platform Extraction Limitations

- **DOM Dependency**: Because StudySync avoids undocumented private platform APIs, major UI/DOM redesigns on LeetCode, ChatGPT, or Gemini can break specific selectors. When that happens, StudySync fails gracefully and surfaces an explicit error or manual recovery option instead of uploading corrupted data.
- **Virtualized Long Conversations**: Very long ChatGPT or Gemini threads may virtualize off-screen turns out of the DOM. StudySync detects missing turn indices / empty turn containers and warns you in the Preview screen before publishing.
- **Brave Shields**: Brave Shields works normally with StudySync. If strict site isolation or script blockers interfere with page hydration on a site, ensure the site itself renders its conversation/submission DOM normally.
