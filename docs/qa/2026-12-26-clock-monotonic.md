# P0: delayed time synchronization must not rewind the countdown

Base 2515347, core QA 6639fdf verified 576 Vitest and 128 desktop/mobile.
The server response timestamp is sampled before delivery; replacing the
existing elapsed anchor with a delayed stamp can move the displayed clock
backward. Keep the maximum of the prior monotonic estimate and each verified
server timestamp. A forward sample still advances after sleep, while the
original signed deadline and answer sheet remain immutable. No change to
server time/grace, attempts, schema, config or secrets. Timer has an accessible
name, without announcing every tick.

Acceptance: unit test delayed/invalid/forward samples; real localhost UI
with synthetic API holds an older response for 3.6 seconds, checks countdown
never increases, then sends a forward sample; one collection using original
attempt, deadline and exact latest answer, desktop/mobile. Full gate required.
A client estimate is not authoritative; a significant server clock rollback
may require manual correction. Backend remains final authority.
