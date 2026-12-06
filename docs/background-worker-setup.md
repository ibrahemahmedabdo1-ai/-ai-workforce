# Background worker setup (free-tier compatible)

The worker code is protected by `WORKFORCE_CRON_SECRET`. It processes at most one queued AI task per invocation and performs shift checks/report snapshots for the selected company's own records. It never sends OTPs, sends customer messages, moves money, or executes approval requests.

## Required configuration

1. Deploy the branch to a Vercel Preview URL (do not promote it to Production yet).
2. In that Vercel project's Environment Variables, add `WORKFORCE_CRON_SECRET` for Preview. Use a newly generated random value of at least 32 characters. Do not commit it or paste it into chat.
3. In GitHub repository Settings → Secrets and variables → Actions, add:
   - `WORKFORCE_CRON_URL`: the exact Preview URL followed by `/api/worker`.
   - `WORKFORCE_CRON_SECRET`: the same random value configured in Vercel.
4. Run the `AI Workforce background worker` workflow manually from this branch to verify the Preview endpoint. Check the workflow response for `monitoring` and `worker`.
5. The 15-minute schedule is defined in the workflow, but GitHub scheduled workflows run from the repository's default branch. It will not become an active recurring schedule until this workflow is merged into the default branch. Do not merge or promote without explicit approval.

## What the worker does

- Claims at most one due queued task atomically; duplicate workers cannot claim the same task.
- Saves an analysis-only run and moves the task to review. Transient model failures return the task to the queue.
- Checks configured shifts in each shift's timezone.
- Creates one late check-in / missing checkout notification per employee and local date.
- Creates start/end report snapshots from recorded task and run data. These are system-generated summaries, not statements authored by the AI employee.
- Every notification and report is scoped by company ID.

## Free-tier limitations

GitHub Actions scheduled jobs can be delayed, and the 15-minute schedule consumes Actions minutes. The app is not continuously running between invocations. A worker cycle is not proof that every AI employee is continuously active.
