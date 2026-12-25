"use client";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { requestJson } from "@/lib/api/client";
import {
  FLASHCARD_PROMPT_MAX_LENGTH,
  type Flashcard,
} from "@/types/flashcard.types";
import { describeFailure } from "./hooks";
import { ErrorBanner, Modal, labelClass, textareaClass } from "./ui";

type GenerationMode = "note" | "prompt";

type FlashcardGenerateDialogProps = {
  noteId: string;
  onClose: () => void;
  onGenerated: (flashcards: Flashcard[]) => void;
  /** Saves pending note edits before the note-based endpoint reads the note. */
  flushNote: () => Promise<boolean>;
};

export function FlashcardGenerateDialog({
  noteId,
  onClose,
  onGenerated,
  flushNote,
}: FlashcardGenerateDialogProps) {
  const router = useRouter();
  const [mode, setMode] = useState<GenerationMode>("note");
  const [prompt, setPrompt] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    if (busy) {
      return;
    }

    const trimmedPrompt = prompt.trim();

    if (mode === "prompt") {
      if (!trimmedPrompt) {
        setError("Describe what the flashcards should cover.");
        return;
      }

      if (trimmedPrompt.length > FLASHCARD_PROMPT_MAX_LENGTH) {
        setError(
          `Use ${FLASHCARD_PROMPT_MAX_LENGTH} characters or fewer for the prompt.`,
        );
        return;
      }
    }

    setBusy(true);
    setError(null);

    try {
      if (mode === "note") {
        const saved = await flushNote();

        if (!saved) {
          setError(
            "Save your latest note changes before generating flashcards.",
          );
          return;
        }
      }

      const result =
        mode === "note"
          ? await requestJson<{ flashcards: Flashcard[] }>(
              `/api/notes/${noteId}/flashcards/generate`,
              { method: "POST" },
            )
          : await requestJson<{ flashcards: Flashcard[] }>(
              `/api/notes/${noteId}/flashcards/generate-from-prompt`,
              { method: "POST", body: { prompt: trimmedPrompt } },
            );

      if (!result.ok) {
        if (result.status === 401) {
          router.replace("/login");
        }

        setError(result.details[0]?.message ?? describeFailure(result));
        return;
      }

      onGenerated(result.data.flashcards);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal
      title="Generate flashcards"
      description="Let AI create cards from this note or from a topic you describe."
      onClose={() => {
        if (!busy) {
          onClose();
        }
      }}
    >
      <form onSubmit={handleSubmit} noValidate>
        <fieldset disabled={busy}>
          <legend className={labelClass}>Source</legend>
          <div className="mt-2 grid gap-2.5">
            <label
              className={`flex cursor-pointer gap-3 rounded-xl border px-3.5 py-3 transition-colors ${
                mode === "note"
                  ? "border-primary bg-primary/5"
                  : "border-line hover:bg-mist/60"
              } ${busy ? "cursor-wait opacity-70" : ""}`}
            >
              <input
                type="radio"
                name="flashcard-generation-mode"
                value="note"
                checked={mode === "note"}
                onChange={() => {
                  setMode("note");
                  setError(null);
                }}
                className="mt-1 h-4 w-4 shrink-0 accent-primary-strong"
              />
              <span>
                <span className="block text-sm font-medium text-ink">
                  From this note
                </span>
                <span className="mt-0.5 block text-sm leading-6 text-muted">
                  Sends the note title and text. Unsaved changes are saved
                  first, then up to 20 cards are added.
                </span>
              </span>
            </label>

            <label
              className={`flex cursor-pointer gap-3 rounded-xl border px-3.5 py-3 transition-colors ${
                mode === "prompt"
                  ? "border-primary bg-primary/5"
                  : "border-line hover:bg-mist/60"
              } ${busy ? "cursor-wait opacity-70" : ""}`}
            >
              <input
                type="radio"
                name="flashcard-generation-mode"
                value="prompt"
                checked={mode === "prompt"}
                onChange={() => {
                  setMode("prompt");
                  setError(null);
                }}
                className="mt-1 h-4 w-4 shrink-0 accent-primary-strong"
              />
              <span>
                <span className="block text-sm font-medium text-ink">
                  From a prompt
                </span>
                <span className="mt-0.5 block text-sm leading-6 text-muted">
                  Creates one card per topic you ask for. The note&apos;s
                  content is not sent.
                </span>
              </span>
            </label>
          </div>
        </fieldset>

        {mode === "prompt" ? (
          <div className="mt-4">
            <div className="flex items-baseline justify-between gap-3">
              <label htmlFor="flashcard-generation-prompt" className={labelClass}>
                What should the cards cover?
              </label>
              <span
                id="flashcard-prompt-count"
                className="font-mono text-[11px] text-muted"
              >
                {prompt.length} / {FLASHCARD_PROMPT_MAX_LENGTH}
              </span>
            </div>
            <textarea
              id="flashcard-generation-prompt"
              name="prompt"
              value={prompt}
              onChange={(event) => {
                setPrompt(event.target.value);
                setError(null);
              }}
              disabled={busy}
              rows={5}
              maxLength={FLASHCARD_PROMPT_MAX_LENGTH}
              placeholder="e.g. Create me flashcards about: JavaScript data types, JavaScript event loop"
              aria-describedby="flashcard-prompt-count"
              className={textareaClass}
            />
            <p className="mt-1.5 text-xs leading-5 text-muted">
              One requested topic becomes one card, up to 20 cards.
            </p>
          </div>
        ) : (
          <p className="mt-4 text-xs leading-5 text-muted">
            The note is sent to OpenRouter to generate the cards. Each
            generation is a separate request and is not retried automatically.
          </p>
        )}

        {mode === "prompt" ? (
          <p className="mt-3 text-xs leading-5 text-muted">
            The prompt is sent to OpenRouter. Each generation is a separate
            request and is not retried automatically.
          </p>
        ) : null}

        {busy ? (
          <p
            role="status"
            aria-live="polite"
            className="mt-4 rounded-lg border border-primary/20 bg-primary/5 px-3 py-2.5 text-sm leading-6 text-ink"
          >
            Generating flashcards… This can take up to a minute.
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
            {busy ? "Generating…" : "Generate cards"}
          </button>
        </div>
      </form>
    </Modal>
  );
}
