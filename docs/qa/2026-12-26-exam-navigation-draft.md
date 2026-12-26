# Exam navigation context and uncertain submission durability

Base: true/false answer deltas QA. Preserve navigation context at the event
boundary just like the answer sheet. Multiple flag toggles, layout changes
and question navigation immediately update refs then persist; pagehide also
uses the refs. Restoring a draft initializes all refs together. Once a
submission may have reached the server, the recovery marker cannot be
downgraded by a stale keyboard or pagehide callback. New answer edits are
refused while that marker is active. The official attempt can still retry
or recover its receipt; no backend, schema, configuration, or policy changes.

Acceptance: fake localhost desktop/mobile same-task flags+layout+answer,
immediate question navigation, reload exact context, interrupted submission
and keyboard navigation preserve pending proof and immutable answer sheet;
retry exactly once and score 10. Full TypeScript, unit/Postgres, production
build and existing localhost regression required before main.
