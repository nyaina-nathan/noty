"use client";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { requestJson } from "@/lib/api/client";
import {
  FLASHCARD_BACK_MAX_LENGTH,
  FLASHCARD_FRONT_MAX_LENGTH,
  type Flashcard,
} from "@/types/flashcard.types";
import { describeFailure } from "./hooks";
import {
  ErrorBanner,
  FieldError,
  Modal,
  labelClass,
  textareaClass,
} from "./ui";

type FlashcardFormDialogProps = {
  noteId: string;
  flashcard: Flashcard | null;
  onClose: () => void;
  onSaved: (flashcard: Flashcard) => void;
};

export function FlashcardFormDialog({
  noteId,
  flashcard,
  onClose,
  onSaved,
}: FlashcardFormDialogProps) {
  const router = useRouter();
  const [front, setFront] = useState(flashcard?.front ?? "");
  const [back, setBack] = useState(flashcard?.back ?? "");
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const editing = flashcard !== null;

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    if (submitting) {
      return;
    }

    const trimmedFront = front.trim();
    const trimmedBack = back.trim();
    const nextErrors: Record<string, string> = {};

    if (!trimmedFront) {
      nextErrors.front = "Enter the front of the card.";
    } else if (trimmedFront.length > FLASHCARD_FRONT_MAX_LENGTH) {
      nextErrors.front = `Use ${FLASHCARD_FRONT_MAX_LENGTH} characters or fewer.`;
    }

    if (!trimmedBack) {
      nextErrors.back = "Enter the back of the card.";
    } else if (trimmedBack.length > FLASHCARD_BACK_MAX_LENGTH) {
      nextErrors.back = `Use ${FLASHCARD_BACK_MAX_LENGTH} characters or fewer.`;
    }

    if (Object.keys(nextErrors).length > 0) {
      setFieldErrors(nextErrors);
      return;
    }

    setSubmitting(true);
    setFieldErrors({});
    setFormError(null);

    const body = { front: trimmedFront, back: trimmedBack };
    const result = flashcard
      ? await requestJson<Flashcard>(`/api/flashcards/${flashcard.id}`, {
          method: "PATCH",
          body,
        })
      : await requestJson<Flashcard>(`/api/notes/${noteId}/flashcards`, {
          method: "POST",
          body,
        });

    if (!result.ok) {
      if (result.status === 401) {
        router.replace("/login");
      }

      const serverFieldErrors: Record<string, string> = {};

      for (const detail of result.details) {
        if (
          (detail.field === "front" || detail.field === "back") &&
          !serverFieldErrors[detail.field]
        ) {
          serverFieldErrors[detail.field] = detail.message;
        }
      }

      if (Object.keys(serverFieldErrors).length > 0) {
        setFieldErrors(serverFieldErrors);
      } else {
        setFormError(describeFailure(result));
      }

      setSubmitting(false);
      return;
    }

    onSaved(result.data);
  }

  return (
    <Modal
      title={editing ? "Edit flashcard" : "Add flashcard"}
      description={
        editing
          ? "Update the prompt or answer on this card."
          : "Write a prompt for the front and the answer to recall on the back."
      }
      onClose={() => {
        if (!submitting) {
          onClose();
        }
      }}
    >
      <form onSubmit={handleSubmit} noValidate>
        {formError ? (
          <ErrorBanner message={formError} className="mb-4" />
        ) : null}

        <div>
          <div className="flex items-baseline justify-between gap-3">
            <label htmlFor="flashcard-front" className={labelClass}>
              Front
            </label>
            <span
              id="flashcard-front-count"
              className="font-mono text-[11px] text-muted"
            >
              {front.length} / {FLASHCARD_FRONT_MAX_LENGTH}
            </span>
          </div>
          <textarea
            id="flashcard-front"
            name="front"
            value={front}
            onChange={(event) => {
              setFront(event.target.value);
              setFieldErrors((current) => ({ ...current, front: "" }));
            }}
            rows={3}
            maxLength={FLASHCARD_FRONT_MAX_LENGTH}
            placeholder="e.g. What does the JavaScript event loop do?"
            aria-invalid={fieldErrors.front ? true : undefined}
            aria-describedby={
              fieldErrors.front
                ? "flashcard-front-error flashcard-front-count"
                : "flashcard-front-count"
            }
            className={textareaClass}
          />
          <FieldError id="flashcard-front-error">{fieldErrors.front}</FieldError>
        </div>

        <div className="mt-4">
          <div className="flex items-baseline justify-between gap-3">
            <label htmlFor="flashcard-back" className={labelClass}>
              Back
            </label>
            <span
              id="flashcard-back-count"
              className="font-mono text-[11px] text-muted"
            >
              {back.length} / {FLASHCARD_BACK_MAX_LENGTH}
            </span>
          </div>
          <textarea
            id="flashcard-back"
            name="back"
            value={back}
            onChange={(event) => {
              setBack(event.target.value);
              setFieldErrors((current) => ({ ...current, back: "" }));
            }}
            rows={6}
            maxLength={FLASHCARD_BACK_MAX_LENGTH}
            placeholder="Write the answer you want to recall."
            aria-invalid={fieldErrors.back ? true : undefined}
            aria-describedby={
              fieldErrors.back
                ? "flashcard-back-error flashcard-back-count"
                : "flashcard-back-count"
            }
            className={textareaClass}
          />
          <FieldError id="flashcard-back-error">{fieldErrors.back}</FieldError>
        </div>

        <div className="mt-6 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          <button
            type="button"
            onClick={onClose}
            disabled={submitting}
            className="btn btn-secondary disabled:cursor-wait disabled:opacity-60"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={submitting}
            className="btn btn-primary disabled:cursor-wait disabled:opacity-60"
          >
            {submitting
              ? "Saving…"
              : editing
                ? "Save changes"
                : "Add flashcard"}
          </button>
        </div>
      </form>
    </Modal>
  );
}
