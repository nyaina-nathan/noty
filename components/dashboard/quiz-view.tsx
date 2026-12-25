"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { requestJson } from "@/lib/api/client";
import { QUIZ_DIFFICULTY_DETAILS } from "@/lib/quiz-difficulties";
import type { Quiz } from "@/types/quiz.types";
import { describeFailure } from "./hooks";
import { ChevronLeftIcon } from "./icons";
import { ErrorBanner } from "./ui";

type Outcome = "knew" | "passed";

type QuizViewState = {
  key: string;
  quiz: Quiz | null;
  error: string | null;
};

export function QuizView({ quizId }: { quizId: string }) {
  const router = useRouter();
  const [version, setVersion] = useState(0);
  const [view, setView] = useState<QuizViewState | null>(null);
  const [current, setCurrent] = useState(0);
  const [outcomes, setOutcomes] = useState<Outcome[]>([]);
  const [revealed, setRevealed] = useState(false);
  const [finished, setFinished] = useState(false);
  const nextButtonRef = useRef<HTMLButtonElement>(null);

  const key = `${quizId}#${version}`;
  const loading = view?.key !== key;
  const quiz = view?.quiz ?? null;
  const loadError = view?.error ?? null;

  useEffect(() => {
    let cancelled = false;

    requestJson<Quiz>(`/api/quizzes/${quizId}`).then((result) => {
      if (cancelled) {
        return;
      }

      if (!result.ok) {
        if (result.status === 401) {
          router.replace("/login");
        }

        setView({ key, quiz: null, error: describeFailure(result) });
        return;
      }

      setView({ key, quiz: result.data, error: null });
    });

    return () => {
      cancelled = true;
    };
  }, [key, quizId, router]);

  useEffect(() => {
    if (revealed) {
      nextButtonRef.current?.focus();
    }
  }, [revealed]);

  function resetQuiz() {
    setCurrent(0);
    setOutcomes([]);
    setRevealed(false);
    setFinished(false);
  }

  if (loading) {
    return (
      <QuizFrame>
        <div className="rounded-2xl border border-line bg-surface px-6 py-10" aria-busy="true">
          <div className="h-3 w-24 rounded-full bg-mist" />
          <div className="mt-5 h-7 w-3/4 rounded-full bg-mist" />
          <div className="mt-8 flex gap-2">
            <div className="h-11 w-28 rounded-lg bg-mist" />
            <div className="h-11 w-28 rounded-lg bg-mist" />
          </div>
          <span className="sr-only">Loading quiz…</span>
        </div>
      </QuizFrame>
    );
  }

  if (!quiz) {
    return (
      <QuizFrame>
        <ErrorBanner
          message={loadError ?? "This quiz could not be loaded."}
          onRetry={() => setVersion((currentVersion) => currentVersion + 1)}
        />
      </QuizFrame>
    );
  }

  const noteHref = `/dashboard/notes/${quiz.note_id}`;
  const difficulty = QUIZ_DIFFICULTY_DETAILS[quiz.difficulty];
  const total = quiz.questions.length;

  if (finished) {
    const knownCount = outcomes.filter((outcome) => outcome === "knew").length;

    return (
      <QuizFrame noteHref={noteHref}>
        <div className="mb-6">
          <p className="eyebrow">Quiz complete</p>
          <h1 className="mt-2 font-display text-3xl font-semibold tracking-tight">
            You knew {knownCount} of {total}
          </h1>
          <p className="mt-2 text-sm leading-6 text-muted">
            Compare every question with its model answer below. Every answer is
            shown here so you can check what you passed and what you knew.
          </p>
        </div>

        <ol className="space-y-3">
          {quiz.questions.map((item, index) => {
            const outcome = outcomes[index] ?? "passed";
            const known = outcome === "knew";

            return (
              <li
                key={`${item.question}#${index}`}
                className="rounded-xl border border-line bg-surface px-4 py-4"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-mono text-[11px] text-muted">
                    Question {index + 1}
                  </span>
                  <span
                    className={`inline-flex items-center rounded-md px-2 py-0.5 font-mono text-[11px] font-medium ${
                      known
                        ? "bg-primary/10 text-primary-strong"
                        : "bg-warning/15 text-ink"
                    }`}
                  >
                    {known ? "Knew" : "Passed"}
                  </span>
                </div>

                <p className="mt-2 text-sm font-medium leading-6 text-ink">
                  {item.question}
                </p>

                <div className="mt-3 rounded-lg bg-mist/50 px-3.5 py-3">
                  <p className="text-sm leading-6 text-ink">{item.answer}</p>
                  <ul className="mt-2 list-disc space-y-1 pl-5 text-sm leading-6 text-muted">
                    {item.keyPoints.map((point) => (
                      <li key={point}>{point}</li>
                    ))}
                  </ul>
                </div>
              </li>
            );
          })}
        </ol>

        <div className="mt-6 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          <Link href={noteHref} className="btn btn-secondary">
            Back to note
          </Link>
          <button type="button" onClick={resetQuiz} className="btn btn-primary">
            Retake quiz
          </button>
        </div>
      </QuizFrame>
    );
  }

  const item = quiz.questions[current];

  if (!item) {
    return (
      <QuizFrame noteHref={noteHref}>
        <ErrorBanner message="This quiz has no questions." />
      </QuizFrame>
    );
  }

  function handleKnow() {
    const nextOutcomes: Outcome[] = [...outcomes, "knew"];
    setOutcomes(nextOutcomes);

    if (current >= total - 1) {
      setFinished(true);
      return;
    }

    setCurrent(current + 1);
    setRevealed(false);
  }

  function handlePass() {
    if (revealed) {
      return;
    }

    setOutcomes([...outcomes, "passed"]);
    setRevealed(true);
  }

  function handleNext() {
    if (current >= total - 1) {
      setFinished(true);
      return;
    }

    setCurrent(current + 1);
    setRevealed(false);
  }

  const progress = Math.round((current / total) * 100);

  return (
    <QuizFrame noteHref={noteHref}>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
        <p className="font-mono text-xs text-muted">
          Question {current + 1} of {total}
        </p>
        <span className="chip">{difficulty.label}</span>
      </div>

      <div
        role="progressbar"
        aria-label="Quiz progress"
        aria-valuemin={0}
        aria-valuemax={total}
        aria-valuenow={current}
        className="mb-5 h-1.5 overflow-hidden rounded-full bg-mist"
      >
        <div
          className="h-full rounded-full bg-primary-strong transition-[width] duration-300"
          style={{ width: `${progress}%` }}
        />
      </div>

      <div className="rounded-2xl border border-line bg-surface px-6 py-7 shadow-sm sm:px-8">
        <p className="eyebrow">Question {current + 1}</p>
        <h1 className="mt-3 font-display text-2xl font-semibold leading-snug tracking-tight">
          {item.question}
        </h1>

        {revealed ? (
          <section
            aria-label="Answer"
            className="mt-6 rounded-xl border border-primary/20 bg-primary/5 px-4 py-4"
          >
            <p className="text-xs font-semibold uppercase tracking-wide text-primary-strong">
              Answer
            </p>
            <p className="mt-2 text-sm leading-6 text-ink">{item.answer}</p>
            <p className="mt-4 text-xs font-semibold uppercase tracking-wide text-muted">
              Key points
            </p>
            <ul className="mt-1.5 list-disc space-y-1 pl-5 text-sm leading-6 text-ink">
              {item.keyPoints.map((point) => (
                <li key={point}>{point}</li>
              ))}
            </ul>
          </section>
        ) : (
          <p className="mt-4 text-sm leading-6 text-muted">
            Answer in your head first, then tell us whether you knew it.
          </p>
        )}

        <div className="mt-7 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          {revealed ? (
            <button
              ref={nextButtonRef}
              type="button"
              onClick={handleNext}
              className="btn btn-primary"
            >
              {current >= total - 1 ? "See results" : "Next question"}
            </button>
          ) : (
            <>
              <button
                type="button"
                onClick={handlePass}
                className="btn btn-secondary"
              >
                I pass
              </button>
              <button
                type="button"
                onClick={handleKnow}
                className="btn btn-primary"
              >
                I know
              </button>
            </>
          )}
        </div>
      </div>
    </QuizFrame>
  );
}

function QuizFrame({
  noteHref,
  children,
}: {
  noteHref?: string;
  children: ReactNode;
}) {
  return (
    <div className="mx-auto w-full max-w-3xl">
      {noteHref ? (
        <Link
          href={noteHref}
          className="mb-6 inline-flex items-center gap-1 text-sm text-muted transition-colors hover:text-ink"
        >
          <ChevronLeftIcon className="h-4 w-4" />
          Back to note
        </Link>
      ) : null}
      {children}
    </div>
  );
}
