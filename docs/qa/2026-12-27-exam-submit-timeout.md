# P0 — bounded submission acknowledgement and recovery wait

If the network accepts a request but never returns its response, the old UI
could remain busy indefinitely. Use a 12-second client-side acknowledgement
deadline for submission and proof lookup, including the JSON body. Timeout is
not proof of failure and does not cancel any DB commit. Keep the monotonic
pending marker, exact signed attempt and answers, then offer existing retry,
export and recovery actions. Do not navigate after the exam session unmounts;
retain the pending proof for recovery on return. No background resend or
server time/grace changes.

Unit tests cover headers, body, success/error and timer cleanup. Desktop/mobile
localhost checks actual commit with a withheld response, stalled recovery,
then verified official receipt; and a resolved late acknowledgement after
voluntary route exit without surprise navigation. No production access,
schema, config or secret changes.

Prior runs 52032850787 and 52033049125 failed the route-exit fixture: guest home correctly redirects to login (different localhost origin). Use a synthetic authenticated learner for the route-exit scenario, preserving same-origin storage and client route transition; the withheld submit/recovery scenario remains guest.
