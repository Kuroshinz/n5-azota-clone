# P0 — bounded initial paper, PIN and lease waits

Extend the 12-second wait boundary to initial paper, PIN admission, unlocked
paper and signed attempt lease. A withheld response must release the busy
state and retain recovery/export, not start rendering questions without a
verified lease. A detached start must not continue after navigation. Use the
settings from the exact paper returned after PIN admission rather than the
older locked metadata when shuffling. The server still decides all access,
timing and version checks.

Desktop/mobile localhost: hold initial paper, retry, change teacher shuffle
setting while learner is on the old locked screen, hold first lease request,
retry with PIN, check fresh signed attempt and reversed option order (fixed
random seed), exact original key and one grade. No production data or schema,
credentials or settings changes.
