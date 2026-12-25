"use client";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { requestJson } from "@/lib/api/client";
import { QUIZ_DIFFICULTY_DETAILS } from "@/lib/quiz-difficulties";
import {
  QUIZ_DEFAULT_QUESTIONS,
  QUIZ_DIFFICULTIES,
  QUIZ_MAX_QUESTIONS,
  QUIZ_MIN_QUESTIONS,
  type Quiz,
  type QuizDifficulty,
} from "@/types/quiz.types";
import { describeFailure } from "./hooks";
import { ErrorBanner, Modal, labelClass, selectClass } from "./ui";

const QUESTION_COUNTS = Array.from(
  { length: QUIZ_MAX_QUESTIONS - QUIZ_MIN_QUESTIONS + 1 },
  (_, index) => QUIZ_MIN_QUESTIONS + index,
);

type QuizCreateDialogProps = {
  noteId: string;
  onClose: () => void;
  onCreated: (quiz: Quiz) => void;
};

export function QuizCreateDialog({
  noteId,
  onClose,
  onCreated,
}: QuizCreateDialogProps) {
  const router = useRouter();
  const [questionCount, setQuestionCount] = useState(QUIZ_DEFAULT_QUESTIONS);
  const [difficulty, setDifficulty] = useState<QuizDifficulty>("medium");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    if (busy) {
      return;
    }

    setBusy(true);
    setError(null);

    try {
      const result = await requestJson<Quiz>(`/api/notes/${noteId}/quizzes`, {
        method: "POST",
        body: { questionCount, difficulty },
      });

      if (!result.ok) {
        if (result.status === 401) {
          router.replace("/login");
        }

        setError(result.details[0]?.message ?? describeFailure(result));
        return;
      }

      onCreated(result.data);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal
      title="Create a quiz"
      description="The AI reads this note, finds its core ideas, and writes open-ended questions with model answers."
      onClose={() => {
        if (!busy) {
          onClose();
        }
      }}
    >
      <form onSubmit={handleSubmit}>
        <label htmlFor="quiz-question-count" className={labelClass}>
          Number of questions
        </label>
        <select
          id="quiz-question-count"
          value={questionCount}
          onChange={(event) => setQuestionCount(Number(event.target.value))}
          disabled={busy}
          className={selectClass}
        >
          {QUESTION_COUNTS.map((count) => (
            <option key={count} value={count}>
              {count} {count === 1 ? "question" : "questions"}
            </option>
          ))}
        </select>

        <fieldset className="mt-5">
          <legend className={labelClass}>Difficulty</legend>
          <div className="mt-2 space-y-2.5">
            {QUIZ_DIFFICULTIES.map((value) => {
              const details = QUIZ_DIFFICULTY_DETAILS[value];
              const selected = difficulty === value;

              return (
                <label
                  key={value}
                  className={`flex cursor-pointer gap-3 rounded-xl border px-3.5 py-3 transition-colors ${
                    selected
                      ? "border-primary bg-primary/5"
                      : "border-line hover:bg-mist/60"
                  } ${busy ? "cursor-wait opacity-70" : ""}`}
                >
                  <input
                    type="radio"
                    name="quiz-difficulty"
                    value={value}
                    checked={selected}
                    disabled={busy}
                    onChange={() => setDifficulty(value)}
                    className="mt-1 h-4 w-4 shrink-0 accent-primary-strong"
                  />
                  <span>
                    <span className="block text-sm font-medium text-ink">
                      {details.label}
                    </span>
                    <span className="mt-0.5 block text-sm leading-6 text-muted">
                      {details.description}
                    </span>
                  </span>
                </label>
              );
            })}
          </div>
        </fieldset>

        <p className="mt-4 text-xs leading-5 text-muted">
          Your saved note is sent to OpenRouter to generate the quiz. It can
          miss details or infer something differently, so compare its answers
          with the note.
        </p>

        {busy ? (
          <p
            role="status"
            aria-live="polite"
            className="mt-4 rounded-lg border border-primary/20 bg-primary/5 px-3 py-2.5 text-sm leading-6 text-ink"
          >
            Generating quiz… This can take up to a minute.
          </p>
        ) : null}

        {error ? <ErrorBanner message={error} className="mt-4" /> : null}

        <div className="mt-6 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          <button
            type="button"
            onClick={onClose}
            disabled={busy}
            className="btn btn-secondary disabled:cursor-wait disabled:opacity-60"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={busy}
            className="btn btn-primary disabled:cursor-wait disabled:opacity-60"
          >
            {busy ? "Generating…" : "Create quiz"}
          </button>
        </div>
      </form>
    </Modal>
  );
}
