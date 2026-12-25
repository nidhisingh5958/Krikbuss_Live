'use client';

import { AlertCircle, Loader2, Send, Sparkles } from 'lucide-react';
import Link from 'next/link';
import { useState, type FormEvent } from 'react';
import { askMatchApi } from '@/services/ai';
import { ApiClientError } from '@/services/api-client';
import { useAuthStore } from '@/store/auth.store';

const SUGGESTED_QUESTIONS = [
  'Who is batting right now?',
  'What is the current run rate?',
  'How many runs were scored in the last over?',
  'Who scored the most runs?',
  'How many boundaries have been hit?',
];

export function AskMatchPanel({ matchId, cycleId }: { matchId: string; cycleId?: string }) {
  const user = useAuthStore((s) => s.user);
  const [question, setQuestion] = useState('');
  const [answer, setAnswer] = useState<string | null>(null);
  const [lastAsked, setLastAsked] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(false);

  const submitQuestion = async (rawQuestion: string) => {
    const trimmed = rawQuestion.trim();
    if (trimmed.length < 2 || isLoading) return;

    setIsLoading(true);
    setError(null);
    setLastAsked(trimmed);
    setAnswer(null);

    try {
      const res = await askMatchApi(matchId, trimmed, cycleId);
      setAnswer(res.answer);
      setQuestion('');
    } catch (err) {
      if (err instanceof ApiClientError) {
        setError(err.message);
      } else {
        setError('Unable to reach the Ask the Match service right now.');
      }
    } finally {
      setIsLoading(false);
    }
  };

  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    void submitQuestion(question);
  };

  return (
    <div className="rounded-lg border border-border-subtle bg-surface">
      <div className="flex items-center justify-between border-b border-border-subtle px-5 py-3.5">
        <div className="flex items-center gap-2">
          <Sparkles className="h-4 w-4 text-pitch" strokeWidth={1.75} />
          <h2 className="text-sm font-semibold text-text-primary">Ask the Match</h2>
        </div>
        <span className="font-mono text-[10px] uppercase tracking-wider text-text-muted">
          Grounded AI
        </span>
      </div>

      <div className="space-y-4 p-5">
        {!user ? (
          <p className="rounded-md border border-border-subtle bg-canvas px-3.5 py-3 text-xs text-text-secondary">
            <Link href="/login" className="font-medium text-pitch hover:underline">
              Sign in
            </Link>{' '}
            to ask live questions grounded in recorded match data.
          </p>
        ) : (
          <>
            <form onSubmit={handleSubmit} className="flex items-center gap-2">
              <label htmlFor={`ask-match-input-${matchId}`} className="sr-only">
                Ask a question about this match
              </label>
              <input
                id={`ask-match-input-${matchId}`}
                type="text"
                value={question}
                onChange={(e) => setQuestion(e.target.value)}
                placeholder="Ask about score, run rate, last over..."
                maxLength={300}
                disabled={isLoading}
                className="min-w-0 flex-1 rounded-md border border-border-subtle bg-canvas px-3 py-2 text-xs text-text-primary placeholder:text-text-muted focus:border-pitch focus:outline-none disabled:opacity-60"
              />
              <button
                type="submit"
                disabled={isLoading || question.trim().length < 2}
                aria-label="Send question"
                className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-md border border-pitch/50 bg-pitch-soft/60 text-pitch transition-colors hover:bg-pitch/25 disabled:cursor-not-allowed disabled:opacity-40"
              >
                {isLoading ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" strokeWidth={2} />
                ) : (
                  <Send className="h-3.5 w-3.5" strokeWidth={1.75} />
                )}
              </button>
            </form>

            <div className="flex flex-wrap gap-1.5" aria-label="Suggested match questions">
              {SUGGESTED_QUESTIONS.map((suggestion) => (
                <button
                  key={suggestion}
                  type="button"
                  disabled={isLoading}
                  onClick={() => void submitQuestion(suggestion)}
                  className="rounded-md border border-border-subtle bg-canvas px-2 py-1 text-[11px] text-text-secondary transition-colors hover:border-border-strong hover:text-text-primary disabled:opacity-50"
                >
                  {suggestion}
                </button>
              ))}
            </div>
          </>
        )}

        {isLoading ? (
          <div className="flex items-center gap-2 rounded-md border border-border-subtle bg-canvas px-3.5 py-3 text-xs text-text-secondary">
            <Loader2 className="h-3.5 w-3.5 animate-spin text-pitch" strokeWidth={2} />
            Checking recorded match facts...
          </div>
        ) : null}

        {error ? (
          <div
            role="alert"
            className="flex items-start gap-2 rounded-md border border-red-500/40 bg-red-950/30 px-3.5 py-3 text-xs text-red-200"
          >
            <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" strokeWidth={1.75} />
            <span>{error}</span>
          </div>
        ) : null}

        {answer ? (
          <div className="rounded-md border border-pitch/30 bg-pitch-soft/15 px-3.5 py-3 text-xs">
            {lastAsked ? (
              <p className="font-mono text-[10px] text-text-muted">Q: {lastAsked}</p>
            ) : null}
            <p className="mt-1.5 leading-relaxed text-text-primary">{answer}</p>
          </div>
        ) : null}
      </div>
    </div>
  );
}
