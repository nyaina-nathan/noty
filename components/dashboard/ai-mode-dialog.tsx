"use client";

import { useState, type FormEvent } from "react";
import { NOTE_AI_MODE_DETAILS } from "@/lib/note-ai-modes";
import { NOTE_AI_MODES, type NoteAiMode } from "@/types/note.types";
import { Modal } from "./ui";

type AiModeDialogProps = {
  onClose: () => void;
  onGenerate: (mode: NoteAiMode) => void;
};

export function AiModeDialog({ onClose, onGenerate }: AiModeDialogProps) {
  const [mode, setMode] = useState<NoteAiMode>("structure");

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    onGenerate(mode);
  }

  return (
    <Modal
      title="Regenerate with AI"
      description="Choose how much the AI should change. You will review the result before anything is saved."
      onClose={onClose}
    >
      <form onSubmit={handleSubmit}>
        <fieldset>
          <legend className="sr-only">Regeneration style</legend>
          <div className="space-y-2.5">
            {NOTE_AI_MODES.map((value) => {
              const details = NOTE_AI_MODE_DETAILS[value];
              const selected = mode === value;

              return (
                <label
                  key={value}
                  className={`flex cursor-pointer gap-3 rounded-xl border px-3.5 py-3 transition-colors ${
                    selected
                      ? "border-primary bg-primary/5"
                      : "border-line hover:bg-mist/60"
                  }`}
                >
                  <input
                    type="radio"
                    name="ai-mode"
                    value={value}
                    checked={selected}
                    onChange={() => setMode(value)}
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
          Your latest edits are saved first. This sends the note’s text to
          OpenRouter. AI can miss details or infer something differently, so
          review the result before using it.
        </p>

        <div className="mt-6 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          <button type="button" onClick={onClose} className="btn btn-secondary">
            Cancel
          </button>
          <button type="submit" className="btn btn-primary">
            Generate
          </button>
        </div>
      </form>
    </Modal>
  );
}
