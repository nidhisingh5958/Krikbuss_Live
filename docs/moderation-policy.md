# Krikbuzz Live — Moderation Policy

## Allowed

- Normal cricket banter, jokes, excitement, and frustration
- Criticism of players, teams, umpiring decisions, and tactics
- Strong sporting opinions and friendly team rivalry

## Rejected

- Targeted harassment and personal attacks
- Hate speech directed at protected groups
- Credible threats or self-harm encouragement
- Sexual harassment or severe abuse
- Disruptive spam, repetitive character floods, or multi-URL spam

## Failure Policy (Fail-Closed)

Unmoderated messages are **never** auto-approved or broadcast. If the configured AI moderation provider times out, fails, returns invalid JSON, or has no API key configured, the API returns HTTP `503 MODERATION_UNAVAILABLE` and preserves the user's draft in the frontend for retry.
