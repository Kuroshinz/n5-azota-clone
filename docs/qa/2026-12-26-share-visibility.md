# Teacher sharing — private exam status
- Share modal distinguishes private/public visibility, explains private code/link/QR is not usable by students yet, and retains preparation of clipboard/QR without changing publication. Card includes short contextual warning; while share confirmation is pending, show status instead of silent disabled controls.
- Desktop/mobile fixture verifies private warning, then deliberately publishes only synthetic exam through existing API and verifies warning disappears after list reload. Existing switched actor, stale version, clipboard/QR privacy and full QA regression remain.
- QA-only until gate success; no schema, DB production or secret/config changes. Public status does not override schedule/PIN restrictions.

Gate 51911613197 (6dfb848): SUCCESS — TypeScript, 491 + 81 Vitest, production build, 118 Chromium localhost desktop/mobile flows. Private/public visibility and sharing confirmed on synthetic fixtures. Runtime source/scripts/tests/public match QA.
