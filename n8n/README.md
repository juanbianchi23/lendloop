# n8n workflows

Import these files into n8n. They contain no secrets.

1. `error-handler.json` — logs failed executions
2. `request-notification.json` — verifies Convex webhooks and logs a mock notification
3. `overdue-reminders.json` — daily signed fetch, mock reminder, signed write-back

After import, set **LendLoop Error Handler** as the error workflow on the other two, then activate all three.

See the root README for environment variables and Docker Compose.
