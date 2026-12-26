# Classroom pending submission receipt after deadline (QA only)

Class baseline 4b9a37b, both gates passed (512 ordinary, 81 core PostgreSQL,
36 classroom PostgreSQL, 122 core and 6 classroom browser flows).
Synchronize verified main 61be9e2 review navigation and pending receipt
marker, with its browser gate. No classroom production activation.

An unknown submission result froze the sheet but the retry button became
disabled after the local timer expired or assignment status changed. Permit
only the existing pending immutable sheet to retry. Server transaction
already returns an existing official grade before evaluating the deadline,
cancellation or revoke; if no grade exists it refuses the expired attempt.
Preserve both answer copies and prevent fresh late submissions. Test both
response-loss cases (committed vs not sent), actual elapsed deadline and
retained answers/official grade on disposable desktop/mobile; run both
complete classroom and core gates. No schema, secrets or DB configuration changes.

Gate 51942817582 failed in the new fixture: it removed the intercepted route
while the pending button was already rendered but route.fetch/abort had not
finished ("Route is already handled"). Wait for the actual requestfailed
event and ongoing route handlers before unroute. No production integration;
rerun both gates on the corrected test tree.
