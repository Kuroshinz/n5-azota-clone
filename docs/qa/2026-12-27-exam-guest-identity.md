# P0 — validate guest identity before starting an exam

The existing API refuses guest labels longer than 512 UTF-16 characters,
but entry used to permit them through a full exam and then freeze an
un-submittable answer sheet. Share the unchanged boundary, reject oversized
name or optional class/phone before asking for a lease, preserve input
verbatim so the learner can correct it. The accepted candidate is trimmed as
before. Keep valid long labels contained in active/result headers.

Unit tests cover empty/whitespace and Vietnamese/emoji boundary lengths.
Localhost desktop/mobile checks no lease or draft for either oversized
label, then exact 512-character guest name and phone, one valid grade, and
horizontal fit. No new DB fields, production writes or server policy changes.
