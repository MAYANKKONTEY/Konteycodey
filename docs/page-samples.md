# Page samples: help add support for a platform

konteyCodey reads a platform's pages only in ways that were checked against the real site. It never guesses at page structure. To build or fix support for a platform (NextWave first), a developer needs real copies of its pages. A **page sample** is a cleaned copy of one page that you save yourself and share privately.

## What a sample contains

| Kept | Removed or hidden |
|---|---|
| The page's HTML structure: tags, class names, ids, `data-*` attributes | Scripts, styles, stylesheets, frames, videos, canvases |
| Question text, headings, buttons, labels | Images (the `<img>` stays, its source is removed) |
| Code shown in the editor's visible lines | Anything typed into inputs and text areas; hidden form fields |
| Option values (for example language ids) | Meta tags (they can hold tokens), HTML comments, inline event handlers |
| Link and form addresses, with secret-looking values hidden | E-mail addresses → `[email]`, Indian phone numbers → `[phone]` |
| A header note: platform, what was on screen, what was removed, what could not be copied | Login tokens, session ids, long opaque values → `[token]` / `[data]`; any word you list → `[hidden]` |

The cleaning happens in your browser. konteyCodey sends the sample nowhere: it is saved to your Downloads folder and you decide whether to share it.

konteyCodey **refuses to copy exam and assessment pages**.

## Save samples (NextWave)

You need konteyCodey 0.2.0 or later ([Install](../README.md#install-2-minutes-no-coding)).

1. Open the NextWave page and wait until it has fully loaded.
2. Click the konteyCodey icon in the toolbar. On NextWave the box **Help add NextWave support: save a page sample** is already open.
3. Under **What is on screen?** pick what the page shows.
4. Under **Words to hide** type your name, your roll number and anything else personal that appears on the page, separated by commas. (E-mails, phone numbers and tokens are hidden without listing them.)
5. Click **Save cleaned sample**. The file `konteycodey-sample-nextwave-….html` goes to your Downloads folder.

The samples that help most, one of each:

| # | What is on screen | When to save |
|---|---|---|
| 1 | Question page, before submitting | A coding question is open, with your code in the editor |
| 2 | After an accepted (passed) submission | Straight after submitting a solution that passed, with the result visible |
| 3 | After a failed submission | Straight after a submission that failed (wrong answer, error or time limit) |
| 4 | Submission details or history | The page or panel that lists your past submissions, if NextWave has one |
| 5 | List of questions (course or topic) | The page you pick questions from |

For a quiz or MCQ question, a SQL question and a frontend (HTML/CSS/JS) question, one sample each of 1 and 2 helps too.

## Check each file before you share it

1. Open the file in your browser (double-click it). It looks plain because styles and images are removed. That is expected.
2. Press **Ctrl+F** (**Cmd+F** on a Mac) and search for your first name, surname, roll number, college name and e-mail. Each should show as `[hidden]` or `[email]`, or not appear at all.
3. If something personal is still there, save the sample again with that word added to **Words to hide**, and delete the old file.

## Share samples privately

Never attach samples to a public GitHub issue or pull request, even after checking them.

- **To the konteyCodey maintainer:** create a **private** GitHub repository (for example `konteycodey-samples`), upload the files (**Add file → Upload files**), and invite the maintainer as a collaborator (**Settings → Collaborators**). Then open a [Platform support issue](https://github.com/MAYANKKONTEY/Konteycodey/issues/new?template=platform_support.yml) that says samples are ready, without attaching them.
- **If you are the maintainer working with Claude Code:** the private repository above can be added to the Claude Code session, or the files can go in a Google Drive folder if Google Drive is connected to the session.

When support is built from your samples, it is tested against those saved pages first and then on the live site. Only then is it called working.

## For developers

- The cleaner is `src/core/page-sample.ts` (text and URL rules, unit-tested in `tests/unit/page-sample.test.ts`) and `src/content/page-sample.ts` (the DOM walk over an inert copy of the page, tested end to end in `tests/e2e/extension.spec.ts`).
- The copy is made in a document with no browsing context, so nothing in it loads or runs while it is cleaned.
- Not copied, and listed in the file's header: open shadow roots and frames. If the code editor lives in a frame, the header shows the frame's (cleaned) address.
- What has been verified so far for NextWave: [platforms/nextwave.md](platforms/nextwave.md).
- Store samples as test fixtures only after a second check for personal data, under `tests/fixtures/<platform>/`, and only when the person who saved them agrees.
