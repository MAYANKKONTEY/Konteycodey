# NextWave (learning.ccbp.in): verified page structure

Inspected on a live **coding-practice question page** (C++, "Convert Array To Linked List"), 10 Dec 2026, before and after an accepted submission. This file records structure only. No page copy, names or personal data are stored here (see [page-samples.md](../page-samples.md)).

## URL

| Page | Pattern | Status |
|---|---|---|
| Coding question | `https://learning.ccbp.in/question/{uuid}` | ✅ verified, used by `src/platforms/nextwave` |
| Description / Editorial / Submissions tabs | same URL (tabs are client-side) | ✅ verified |
| Course / unit page (question list) | `https://learning.ccbp.in/course?c_id=…&t_id=…&s_id=…` | ✅ seen; not a question page |
| Quiz/MCQ, SQL, frontend questions | not inspected | ⏳ need samples |

Question cards on the course page have **no link and no question id** in the DOM (the open button is a JS click handler), so questions can only be identified once opened. Opening one goes straight to `/question/{uuid}` (checked on a second question).

`document.title` is generic (`Revolutionizing the Job Market | NxtWave`), so the tab title cannot give the question name. That is why `suggestTitleFromTab('nextwave', …)` returns nothing.

## Stable hooks

Class names are hashed styled-components names (`BaseText-dZTLdJ`, …) and change between builds. **Use only `id` and `data-testid`.**

| What | Selector | Notes |
|---|---|---|
| Run button | `#runCode` / `[data-testid="runCode"]` | |
| Submit button | `#submitCode` / `[data-testid="submitCode"]` | |
| Next unit | `#nextCourseUnit` | |
| Language | `[data-testid="languageDropDown"]` (inside `#drop-down-language-selector-wrapper`) | react-select, text e.g. `C++`; no `<select>` |
| Editor | Ace editor (`window.ace`), the only `.ace_editor` that is not read-only | Examples in the description are read-only Ace editors too |
| Save / reset / restore code | `[data-testid="codeSaveButton"]`, `codeResetButton`, `restoreLastSubmissionButton` | |
| Tabs | `#DESCRIPTION`, `#EDITORIAL`, `#SUBMISSION` (`data-testid` Description / Editorial / Submissions) | `data-active="true"` on the open tab |
| Question header | `[data-testid="codingQuestionInfoContainer"]` | Text leaves in order: title, status (`Solved` / `In Progress`), difficulty, `Topics`, `Companies`, `Hints`. Read by `src/platforms/nextwave/dom.ts`. Not rendered on the Submissions tab |
| Question header wrapper | `#coding-question-title-wrapper-id` | Holds title, difficulty, "Solved" badge on Description; result card on Submissions |
| Test results panel | `#coding-question-test-cases-container` | Run shows "Compiled Successfully", per-case Your Output / Expected |
| Submit result | `[data-testid="card"]` → text `N / N Testcases Passed` | Toast also shows "Hurray! N/N Testcases Passed." |
| Result details | `#submission-details-container` | Status ("Accepted"), date, passed count, runtime, memory, language |
| Runtime / memory | `[data-testid="submission-runtime"]`, `[data-testid="submission-memory-consumed"]` | e.g. `38.55 ms`, `0.60 MB` |
| Percentile | `[data-testid="submission-runtime-details"]` | "Beats 16% of submissions in C++" |
| Submission history rows | `tr[data-testid="dataRow"]` | Columns: Date, Runtime, Memory, Language, Status, Actions. Status text seen: `Right Answer` |

### Course page

| What | Selector |
|---|---|
| Question cards | `[data-testid="codingCardsContainer"]` → `[data-testid="card-container"]` |
| Card title | `[data-testid="coding-question-info-card"]` |
| Difficulty / status | `[data-testid="coding-list-difficulty-badge"]`, `[data-testid="coding-list-status-badge"]` (e.g. `Not Attempted`) |
| Score, testcases | `[data-testid="coding-list-metric"]` (`Score –/15`, `Testcases Passed –/–`) |
| Open button | `[data-testid="coding-list-open-control"] button` |
| Sidebar units | `div[id={unit uuid}]` with text such as `Coding Practice · 10 mins` |

## Next steps for a DOM adapter

1. ✅ Title is read from the question header (the tab title is generic). Difficulty is read too but not yet shown on the card.
2. Watch `#submitCode` clicks plus `[data-testid="card"]` to record accepted runs. A **failed** submission has not been seen yet: need sample #3 from page-samples.md.
3. Map `Right Answer` → `accepted`; collect the other status strings from failed samples before mapping them.
