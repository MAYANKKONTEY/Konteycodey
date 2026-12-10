# NextWave (learning.ccbp.in): verified page structure

Inspected on a live **coding-practice question page** (C++, "Convert Array To Linked List"), 10 Dec 2026, before and after an accepted submission. This file records structure only. No page copy, names or personal data are stored here (see [page-samples.md](../page-samples.md)).

## URL

| Page | Pattern | Status |
|---|---|---|
| Coding question | `https://learning.ccbp.in/question/{uuid}` | ✅ verified, used by `src/platforms/nextwave` |
| Description / Editorial / Submissions tabs | same URL (tabs are client-side) | ✅ verified |
| Question list, quiz/MCQ, SQL, frontend questions | not inspected | ⏳ need samples |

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
| Question header wrapper | `#coding-question-title-wrapper-id` | Holds title, difficulty, "Solved" badge on Description; result card on Submissions |
| Test results panel | `#coding-question-test-cases-container` | Run shows "Compiled Successfully", per-case Your Output / Expected |
| Submit result | `[data-testid="card"]` → text `N / N Testcases Passed` | Toast also shows "Hurray! N/N Testcases Passed." |
| Result details | `#submission-details-container` | Status ("Accepted"), date, passed count, runtime, memory, language |
| Runtime / memory | `[data-testid="submission-runtime"]`, `[data-testid="submission-memory-consumed"]` | e.g. `38.55 ms`, `0.60 MB` |
| Percentile | `[data-testid="submission-runtime-details"]` | "Beats 16% of submissions in C++" |
| Submission history rows | `tr[data-testid="dataRow"]` | Columns: Date, Runtime, Memory, Language, Status, Actions. Status text seen: `Right Answer` |

## Next steps for a DOM adapter

1. Read title / difficulty from `#coding-question-title-wrapper-id` on the Description tab (needs a "before submit" sample to confirm the inner order).
2. Watch `#submitCode` clicks plus `[data-testid="card"]` to record accepted runs. A **failed** submission has not been seen yet: need sample #3 from page-samples.md.
3. Map `Right Answer` → `accepted`; collect the other status strings from failed samples before mapping them.
