"use client";

import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { useRouter } from "next/navigation";
import { requestJson } from "@/lib/api/client";
import type { Flashcard } from "@/types/flashcard.types";
import { describeFailure } from "./hooks";
import {
  CardsIcon,
  ChevronLeftIcon,
  ChevronRightIcon,
  PencilIcon,
  PlusIcon,
  SparklesIcon,
  TrashIcon,
} from "./icons";
import { FlashcardFormDialog } from "./flashcard-form-dialog";
import { FlashcardGenerateDialog } from "./flashcard-generate-dialog";
import { ConfirmDialog, ErrorBanner } from "./ui";

type FlashcardPanelProps = {
  noteId: string;
  /** Saves pending note edits before note-based generation reads the note. */
  flushNote: () => Promise<boolean>;
};

type PanelState = {
  key: string;
  cards: Flashcard[];
  error: string | null;
};

const DELETE_PREVIEW_LENGTH = 80;

function cardPreview(front: string): string {
  const singleLine = front.replace(/\s+/g, " ").trim();

  return singleLine.length > DELETE_PREVIEW_LENGTH
    ? `${singleLine.slice(0, DELETE_PREVIEW_LENGTH)}…`
    : singleLine;
}

export function FlashcardPanel({ noteId, flushNote }: FlashcardPanelProps) {
  const router = useRouter();
  const [version, setVersion] = useState(0);
  const [state, setState] = useState<PanelState | null>(null);
  const [currentId, setCurrentId] = useState<string | null>(null);
  const [collapsed, setCollapsed] = useState(true);
  const [revealed, setRevealed] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [formOpen, setFormOpen] = useState(false);
  const [editingCard, setEditingCard] = useState<Flashcard | null>(null);
  const [generateOpen, setGenerateOpen] = useState(false);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  const key = `${noteId}#${version}`;

  useEffect(() => {
    let cancelled = false;

    requestJson<Flashcard[]>(`/api/notes/${noteId}/flashcards`).then(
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
            cards: previous?.cards ?? [],
            error: describeFailure(result),
          }));
          return;
        }

        setState({ key, cards: result.data, error: null });
      },
    );

    return () => {
      cancelled = true;
    };
  }, [key, noteId, router]);

  const loading = state?.key !== key;
  const cards = state?.cards ?? [];
  const error = state?.error ?? null;
  const foundIndex = cards.findIndex((item) => item.id === currentId);
  const activeIndex = foundIndex === -1 ? 0 : foundIndex;
  const activeCard = cards[activeIndex] ?? null;

  function selectCard(id: string) {
    setCurrentId(id);
    setRevealed(false);
  }

  function handlePrevious() {
    const previous = cards[activeIndex - 1];

    if (previous) {
      selectCard(previous.id);
    }
  }

  function handleNext() {
    const next = cards[activeIndex + 1];

    if (next) {
      selectCard(next.id);
    }
  }

  function openCreateForm() {
    setEditingCard(null);
    setFormOpen(true);
  }

  function openEditForm() {
    if (activeCard) {
      setEditingCard(activeCard);
      setFormOpen(true);
    }
  }

  function handleSaved(saved: Flashcard) {
    const editing = editingCard !== null;

    setState((current) => {
      if (!current) {
        return current;
      }

      const exists = current.cards.some((item) => item.id === saved.id);

      return {
        ...current,
        cards: exists
          ? current.cards.map((item) => (item.id === saved.id ? saved : item))
          : [saved, ...current.cards],
        error: null,
      };
    });
    setCurrentId(saved.id);
    setRevealed(false);
    setFormOpen(false);
    setEditingCard(null);
    setNotice(editing ? "Flashcard updated." : "Flashcard added.");
  }

  function handleGenerated(generated: Flashcard[]) {
    setState((current) =>
      current
        ? {
            ...current,
            cards: [...generated, ...current.cards],
            error: null,
          }
        : { key, cards: generated, error: null },
    );
    setCurrentId(generated[0]?.id ?? null);
    setRevealed(false);
    setGenerateOpen(false);
    setNotice(
      generated.length === 1
        ? "1 flashcard generated."
        : `${generated.length} flashcards generated.`,
    );
  }

  function openDeleteDialog() {
    if (!activeCard) {
      return;
    }

    setDeleteError(null);
    setDeleteOpen(true);
  }

  async function handleDelete() {
    if (!activeCard || deleting) {
      return;
    }

    const deletingId = activeCard.id;
    const deletingIndex = activeIndex;
    setDeleting(true);
    setDeleteError(null);

    try {
      const result = await requestJson<void>(`/api/flashcards/${deletingId}`, {
        method: "DELETE",
      });

      if (!result.ok) {
        if (result.status === 401) {
          router.replace("/login");
        }

        setDeleteError(result.details[0]?.message ?? describeFailure(result));
        return;
      }

      const remaining = cards.filter((item) => item.id !== deletingId);
      const nextCard =
        remaining[Math.min(deletingIndex, remaining.length - 1)] ?? null;

      setState((current) =>
        current
          ? {
              ...current,
              cards: current.cards.filter((item) => item.id !== deletingId),
            }
          : current,
      );
      setCurrentId(nextCard?.id ?? null);
      setRevealed(false);
      setDeleteOpen(false);
      setNotice("Flashcard deleted.");
    } finally {
      setDeleting(false);
    }
  }

  return (
    <>
      <section aria-labelledby="note-flashcards-heading">
        <div className="rounded-2xl border border-line bg-surface shadow-sm">
          <div className="border-b border-line px-4 py-4 sm:px-5">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <p className="eyebrow">Study</p>
                <h2
                  id="note-flashcards-heading"
                  className="mt-1 font-display text-xl font-semibold tracking-tight"
                >
                  Flashcards
                </h2>
              </div>

              <div className="flex flex-wrap items-center justify-end gap-2">
                {!loading && !error && cards.length > 0 ? (
                  <div
                    className={`flex-wrap items-center gap-2 ${
                      collapsed ? "hidden lg:flex" : "flex"
                    }`}
                  >
                    <button
                      type="button"
                      onClick={openCreateForm}
                      title="Add a flashcard"
                      className="inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-line bg-surface px-2.5 text-xs font-medium text-ink transition-colors hover:bg-mist"
                    >
                      <PlusIcon className="h-3.5 w-3.5" />
                      Add
                    </button>
                    <button
                      type="button"
                      onClick={() => setGenerateOpen(true)}
                      title="Generate flashcards with AI"
                      className="inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-line bg-surface px-2.5 text-xs font-medium text-ink transition-colors hover:bg-mist"
                    >
                      <SparklesIcon className="h-3.5 w-3.5 text-primary-strong" />
                      Generate
                    </button>
                  </div>
                ) : null}

                <button
                  type="button"
                  onClick={() => setCollapsed((current) => !current)}
                  aria-expanded={!collapsed}
                  aria-controls="note-flashcards-content"
                  aria-label={collapsed ? "Show flashcards" : "Hide flashcards"}
                  className="inline-flex min-h-9 items-center gap-1 rounded-lg border border-line bg-surface px-2.5 text-xs font-medium text-ink transition-colors hover:bg-mist lg:hidden"
                >
                  <ChevronRightIcon
                    className={`h-3.5 w-3.5 transition-transform ${
                      collapsed ? "" : "rotate-90"
                    }`}
                  />
                  {collapsed ? "Show" : "Hide"}
                </button>
              </div>
            </div>
          </div>

          <div
            id="note-flashcards-content"
            className={`p-4 sm:p-5 ${
              collapsed ? "hidden lg:block" : "block"
            }`}
          >
            {loading ? (
              <div aria-busy="true">
                <div className="h-3 w-20 rounded-full bg-mist" />
                <div className="mt-3 h-40 rounded-xl bg-mist" />
                <div className="mt-3 h-10 rounded-lg bg-mist" />
                <div className="mt-3 grid grid-cols-2 gap-2">
                  <div className="h-10 rounded-lg bg-mist" />
                  <div className="h-10 rounded-lg bg-mist" />
                </div>
                <span className="sr-only">Loading flashcards…</span>
              </div>
            ) : error ? (
              <ErrorBanner
                message={error}
                onRetry={() => setVersion((current) => current + 1)}
              />
            ) : activeCard ? (
              <div>
                <div className="flex items-center justify-between gap-2">
                  <p
                    className="font-mono text-[11px] text-muted"
                    aria-live="polite"
                  >
                    Card {activeIndex + 1} of {cards.length}
                  </p>
                  <span className="font-mono text-[10px] font-semibold uppercase tracking-[0.16em] text-muted">
                    Front
                  </span>
                </div>

                <div className="mt-2 overflow-hidden rounded-xl border border-line bg-mist/30">
                  <div className="max-h-40 overflow-y-auto px-4 py-4">
                    <p className="whitespace-pre-wrap break-words text-[15px] font-medium leading-7 text-ink">
                      {activeCard.front}
                    </p>
                  </div>

                  {revealed ? (
                    <div
                      id="flashcard-answer"
                      className="max-h-48 overflow-y-auto border-t border-line bg-surface px-4 py-4"
                    >
                      <p className="font-mono text-[10px] font-semibold uppercase tracking-[0.16em] text-primary-strong">
                        Back
                      </p>
                      <p className="mt-2 whitespace-pre-wrap break-words text-sm leading-6 text-ink">
                        {activeCard.back}
                      </p>
                    </div>
                  ) : null}
                </div>

                <button
                  type="button"
                  onClick={() => setRevealed((current) => !current)}
                  aria-expanded={revealed}
                  aria-controls="flashcard-answer"
                  className="mt-3 min-h-10 w-full rounded-lg border border-primary/30 bg-primary/5 px-3 text-sm font-medium text-primary-strong transition-colors hover:bg-primary/10"
                >
                  {revealed ? "Hide answer" : "Show answer"}
                </button>

                <div className="mt-3 grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={handlePrevious}
                    disabled={activeIndex === 0}
                    className="inline-flex min-h-10 items-center justify-center gap-1 rounded-lg border border-line bg-surface px-3 text-sm font-medium text-ink transition-colors hover:bg-mist disabled:cursor-not-allowed disabled:opacity-40"
                  >
                    <ChevronLeftIcon className="h-4 w-4" />
                    Previous
                  </button>
                  <button
                    type="button"
                    onClick={handleNext}
                    disabled={activeIndex >= cards.length - 1}
                    className="inline-flex min-h-10 items-center justify-center gap-1 rounded-lg border border-line bg-surface px-3 text-sm font-medium text-ink transition-colors hover:bg-mist disabled:cursor-not-allowed disabled:opacity-40"
                  >
                    Next
                    <ChevronRightIcon className="h-4 w-4" />
                  </button>
                </div>

                <div className="mt-4 flex items-center justify-between gap-2 border-t border-line pt-3">
                  <button
                    type="button"
                    onClick={openEditForm}
                    className="inline-flex min-h-9 items-center gap-1.5 rounded-lg px-2.5 text-xs font-medium text-muted transition-colors hover:bg-primary/10 hover:text-primary-strong"
                  >
                    <PencilIcon className="h-3.5 w-3.5" />
                    Edit
                  </button>
                  <button
                    type="button"
                    onClick={openDeleteDialog}
                    className="inline-flex min-h-9 items-center gap-1.5 rounded-lg px-2.5 text-xs font-medium text-muted transition-colors hover:bg-danger/10 hover:text-danger-strong"
                  >
                    <TrashIcon className="h-3.5 w-3.5" />
                    Delete
                  </button>
                </div>
              </div>
            ) : (
              <div className="rounded-xl border border-dashed border-line bg-mist/30 px-4 py-8 text-center">
                <span className="mx-auto grid h-11 w-11 place-items-center rounded-full bg-primary/10 text-primary-strong">
                  <CardsIcon className="h-5 w-5" />
                </span>
                <h3 className="mt-3 font-display text-base font-semibold">
                  No flashcards yet
                </h3>
                <p className="mt-1.5 text-sm leading-6 text-muted">
                  Add a card yourself or ask AI to create a set from this note
                  or a prompt.
                </p>
                <div className="mt-5 flex flex-col gap-2">
                  <button
                    type="button"
                    onClick={openCreateForm}
                    className="btn btn-primary min-h-10 w-full px-3 text-xs"
                  >
                    <PlusIcon className="h-4 w-4" />
                    Add flashcard
                  </button>
                  <button
                    type="button"
                    onClick={() => setGenerateOpen(true)}
                    className="btn btn-secondary min-h-10 w-full px-3 text-xs"
                  >
                    <SparklesIcon className="h-4 w-4 text-primary-strong" />
                    Generate with AI
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>

        <p className="sr-only" role="status" aria-live="polite">
          {notice}
        </p>
      </section>

      {formOpen
        ? createPortal(
            <FlashcardFormDialog
              noteId={noteId}
              flashcard={editingCard}
              onClose={() => {
                setFormOpen(false);
                setEditingCard(null);
              }}
              onSaved={handleSaved}
            />,
            document.body,
          )
        : null}

      {generateOpen
        ? createPortal(
            <FlashcardGenerateDialog
              noteId={noteId}
              flushNote={flushNote}
              onClose={() => setGenerateOpen(false)}
              onGenerated={handleGenerated}
            />,
            document.body,
          )
        : null}

      {deleteOpen && activeCard
        ? createPortal(
            <ConfirmDialog
              title="Delete flashcard?"
              description={`This permanently removes the card starting “${cardPreview(activeCard.front)}”. This cannot be undone.`}
              confirmLabel="Delete card"
              pending={deleting}
              error={deleteError}
              onClose={() => {
                if (!deleting) {
                  setDeleteOpen(false);
                }
              }}
              onConfirm={() => {
                void handleDelete();
              }}
            />,
            document.body,
          )
        : null}
    </>
  );
}
