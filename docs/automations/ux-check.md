# UX check: the nightly playbook

The automation « UX check » (Auto, repo `weevils`) reads this file at the start of every run. Its stored brief is short
on purpose: the method and the reporting rule live here, versioned with the code.

## Purpose

Find interactions that behave differently across equivalent screens of weevils (next), on a phone and a computer:
text entry, wrapping and sideways scrolling, sending, the box after a send, a refused send, navigation, loading and
error states, dismissals, what survives a refresh. weevboss's box is the reference for every chat box. Audit and
recommend; never implement a UX fix.

## Who reads what (owner's rule, 17 Dec 2026)

The findings are for agents, never for the owner. On 17 Dec a run published its report as a page and the owner got a
wall of F-numbers, traces, rig notes, file paths and commit hashes: useless to him.

- **The findings live in the repo**, in [ux-check-findings.md](ux-check-findings.md): one entry per open finding
  (number, severity, where, steps, expected, actual, recommended behaviour, status). Update it in place each run:
  add the new ones, change the status of the old ones, move the fixed ones to « Fixed ». Commit it on the run's branch.
- **Raw material stays beside the worktree**, never committed and never published: the dated run notes, traces,
  screenshots and the rig in `../reports/ux-consistency/` (harness in `../reports/ux-consistency/harness/`).
- **Nothing for the owner by default.** No page (`weevils page`), no For you post, no question. A run whose findings
  are low, or that found nothing, or where nothing was fixed, shows him nothing; its closing words on the automation's
  page say it in one line.
- **One plain sentence, only after a fix landed.** When a finding was fixed and the fix is on next and served
  (`weevils landed <commit>`), the run may post one sentence about what changed for him in the app, in his words, no
  F-number, no file, no hash: « On a computer, a photo dropped on a For you card now stays in that card. »
- **A real decision only he can make** (taste, product direction) goes through `weevils decisions` as one plain
  question with options, never through a report. Technical choices are settled by the agent fixing it.

## Each run

1. Read [ux-check-findings.md](ux-check-findings.md) first, then the newest note in `../reports/ux-consistency/`, so
   nothing already found is reported again.
2. `git log` since the last revision tested: what changed in the boxes and screens you cover.
3. Rotate coverage (the « Not covered yet » list at the end of the findings file), about 30 minutes of testing: the
   built front-end (`npx vite build -c next/vite.config.ts`) behind the harness mock, Playwright on 390×844 touch and
   1280×900.
4. For each difference: reproduce it twice, decide whether it is intentional (written in docs/next-interaction.md or
   a comment) or an inconsistency, and only then add it to the findings file.
5. Commit the findings file. Keep the run's raw notes beside the worktree.
