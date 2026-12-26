# P0: Preserve the exam session while another tab changes account
Base main aba8ef4, previous 556 Vitest / 94 browser flows, Vercel success. The
classroom QA remains separate and activation requires permission; PR #1 remains
the older import PR and is not part of this batch.

- Bind the lobby, PIN verification, unlocked fetch and in-exam resynchronization
  to the actor displayed by the current tab (explicit guest included).
- A confirmed identity mismatch on return to the tab shows a warning, without
  changing answers, candidate, lease, timer, or question order. The original
  account can return, after which the warning clears. Submission still relies on
  server-bound attempt validation. Proctoring rules remain in force.
- Stop copying official paper payloads to the legacy shared browser cache; do not
  purge historic cache/drafts blindly. No schema, secrets or production data touched.
- Exact desktop and mobile local QA: private paper fetch after cookie switch,
  PIN refusal, live warning, edit while original lease is retained, correct
  account recovery and a single grade. Gate pending.
