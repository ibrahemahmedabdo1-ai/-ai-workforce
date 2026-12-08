# Repeated workforce execution (free-tier compatible)

The Vercel Hobby cron remains a once-daily fallback. This repository workflow requests a worker batch every 15 minutes through GitHub Actions, avoiding a higher-frequency Vercel Cron schedule.

## One-time owner setup

1. In Vercel, open the `ai-workforce-free` project and copy the existing `CRON_SECRET` value without sharing it in chat.
2. In GitHub, open repository Settings → Secrets and variables → Actions → New repository secret.
3. Create `WORKFORCE_CRON_SECRET` and paste the same value.
4. Merge this workflow to the repository's default branch. Scheduled GitHub workflows only run from the default branch.
5. Use Actions → Workforce scheduled worker → Run workflow once to verify the secret and endpoint.

The workflow is deliberately limited to up to four queued tasks per 15-minute invocation, stopping early when the queue is empty. Stale tasks left `in_progress` for over 20 minutes are returned to the queue and their unfinished runs are marked failed., with no parallel runs. GitHub scheduled events can be delayed and are not a guaranteed real-time/24-hour SLA. This is recurring batch processing, not a permanently running process; the queue resumes on the next scheduled invocation after a temporary outage. The worker still performs analysis-only work; it does not send OTPs, send messages, or perform financial/external actions.

If the repository secret is absent, the workflow fails visibly rather than silently pretending the worker ran.
