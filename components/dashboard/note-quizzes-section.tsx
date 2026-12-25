"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { requestJson } from "@/lib/api/client";
import { QUIZ_DIFFICULTY_DETAILS } from "@/lib/quiz-difficulties";
import type { QuizSummary } from "@/types/quiz.types";
import { describeFailure } from "./hooks";
import { ChevronRightIcon, SparklesIcon } from "./icons";
import { EmptyState, ErrorBanner, ListSkeleton, formatDate } from "./ui";

type NoteQuizzesSectionProps = {
  noteId: string;
  refreshKey: number;
};

export function NoteQuizzesSection({
  noteId,
  refreshKey,
}: NoteQuizzesSectionProps) {
  const router = useRouter();
  const [version, setVersion] = useState(0);
  const [state, setState] = useState<{
    key: string;
    quizzes: QuizSummary[];
    error: string | null;
  } | null>(null);

  const key = `${noteId}#${refreshKey}#${version}`;

  useEffect(() => {
    let cancelled = false;

    requestJson<QuizSummary[]>(`/api/notes/${noteId}/quizzes`).then(
      (result) => {
        if (cancelled) {
          return;
        }

        if (!result.ok) {
          if (result.status === 401) {
            router.replace("/login");
          }

          setState((previous) => ({
            key,
            quizzes: previous?.quizzes ?? [],
            error: describeFailure(result),
          }));
          return;
        }

        setState({ key, quizzes: result.data, error: null });
      },
    );

    return () => {
      cancelled = true;
    };
  }, [key, noteId, router]);

  const loading = state?.key !== key;
  const quizzes = state?.quizzes ?? [];
  const error = state?.error ?? null;

  return (
    <section className="mt-8" aria-labelledby="note-quizzes-heading">
      <div className="mb-3 flex items-center justify-between gap-3">
        <div>
          <p className="eyebrow">Practice</p>
          <h2
            id="note-quizzes-heading"
            className="mt-1 font-display text-xl font-semibold tracking-tight"
          >
            Quizzes
          </h2>
        </div>
      </div>

      {error ? (
        <ErrorBanner
          message={error}
          onRetry={() => setVersion((current) => current + 1)}
        />
      ) : loading ? (
        <div className="rounded-xl border border-line bg-surface">
          <ListSkeleton rows={2} />
        </div>
      ) : quizzes.length === 0 ? (
        <EmptyState
          icon={<SparklesIcon className="h-5 w-5" />}
          title="No quizzes yet"
          description="Create a quiz to test yourself on this note with open-ended questions."
        />
      ) : (
        <ul className="divide-y divide-line overflow-hidden rounded-xl border border-line bg-surface">
          {quizzes.map((quiz) => (
            <li key={quiz.id}>
              <Link
                href={`/dashboard/notes/${noteId}/quizzes/${quiz.id}`}
                className="flex items-center gap-3 px-4 py-3.5 transition-colors hover:bg-mist/60"
              >
                <span className="min-w-0 flex-1">
                  <span className="block text-sm font-medium text-ink">
                    {quiz.question_count}{" "}
                    {quiz.question_count === 1 ? "question" : "questions"} ·{" "}
                    {QUIZ_DIFFICULTY_DETAILS[quiz.difficulty].label}
                  </span>
                  <span className="mt-0.5 block font-mono text-[11px] text-muted">
                    Created {formatDate(quiz.created_at)}
                  </span>
                </span>
                <ChevronRightIcon className="h-4 w-4 shrink-0 text-muted" />
              </Link>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
