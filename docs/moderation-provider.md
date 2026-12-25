# Krikbuzz Live — Moderation Provider Configuration

`ModerationService` supports three interchangeable providers via the `ModerationProvider` interface:

| `AI_PROVIDER` | Environment Key      | Default Model          |
| ------------- | -------------------- | ---------------------- |
| `gemini`      | `GEMINI_API_KEY`     | `gemini-2.0-flash`     |
| `groq`        | `GROQ_API_KEY`       | `llama-3.1-8b-instant` |
| `openrouter`  | `OPENROUTER_API_KEY` | `openai/gpt-4o-mini`   |

Override the model for the active provider with `MODERATION_MODEL`. Timeout defaults to `MODERATION_TIMEOUT_MS=5000`.

Every model output is parsed as JSON and strictly validated with Zod (`moderationResultSchema`) before any decision is accepted. Invalid responses trigger `ModerationUnavailableError` (HTTP `503`).
