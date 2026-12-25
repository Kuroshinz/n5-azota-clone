# P0: Settings account identity protection

The Settings screen is pinned to its displayed account; profile, password and
recovery writes and private recovery-state queries refuse a switched cookie
before accessing the other account. The recovery read uses verified transaction
authority. Recovery file download first checks the current account and code
availability; on mismatch the UI clears the displayed code. This does not
promise instant cross-tab logout or validate that an older displayed code
remains the latest one if it is replaced by another tab.
No database/schema/configuration change. Existing API clients without the actor
header retain compatibility. Local synthetic two-account regressions cover
desktop/mobile. Gate pending; do not promote until complete.
