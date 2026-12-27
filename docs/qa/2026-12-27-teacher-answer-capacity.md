# P0 — align publication with existing answer capacity

The submission API already limits answers to 5,000 questions and 16,384
UTF-16 characters per string. Prevent new/modified question sets exceeding
the existing count, and detect short-answer questions with no reachable
accepted answer. Viable aliases and trimmed answers still work; do not
truncate teacher input or modify existing papers/grades. Historical paper
metadata changes remain permitted without replacing its questions.

Unit tests cover boundaries, aliases, historic reads and the shared count.
Actual desktop/mobile teacher review + API rejection, metadata-only edit
of synthetic historic paper, correction/publish, exact student grade.
No production schema or data change.
