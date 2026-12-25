"use client";

import {
  forwardRef,
  useCallback,
  useEffect,
  useImperativeHandle,
  useRef,
  useState,
} from "react";
import { useRouter } from "next/navigation";
import { EditorContent, useEditor } from "@tiptap/react";
import Placeholder from "@tiptap/extension-placeholder";
import StarterKit from "@tiptap/starter-kit";
import { FontSize, TextStyle } from "@tiptap/extension-text-style";
import { requestJson } from "@/lib/api/client";
import { noteDocumentsEqual } from "@/lib/note-content";
import type {
  NoteAiMode,
  NoteDetail,
  NoteDocument,
  RegeneratedNoteContent,
} from "@/types/note.types";
import { AiModeDialog } from "./ai-mode-dialog";
import { AiNotePreviewDialog } from "./ai-note-preview-dialog";
import { describeFailure } from "./hooks";
import { SparklesIcon } from "./icons";
import { NoteEditorToolbar } from "./note-editor-toolbar";
import { ErrorBanner } from "./ui";

const AUTOSAVE_DELAY = 800;

type SaveStatus = "idle" | "saving" | "dirty" | "saved" | "error";

type AiProposal = {
  content: NoteDocument;
  originalContent: NoteDocument;
  mode: NoteAiMode;
  changedWhileGenerating: boolean;
};

type NoteEditorProps = {
  note: NoteDetail;
  onSaved: (note: NoteDetail) => void;
};

export type NoteEditorHandle = {
  /** Flushes pending edits and resolves once they have been saved. */
  saveNow: () => Promise<boolean>;
};

export const NoteEditor = forwardRef<NoteEditorHandle, NoteEditorProps>(
  function NoteEditor({ note, onSaved }, ref) {
  const router = useRouter();
  const [status, setStatus] = useState<SaveStatus>("idle");
  const [saveError, setSaveError] = useState<string | null>(null);
  const [revision, setRevision] = useState(0);
  const [aiBusy, setAiBusy] = useState(false);
  const [aiError, setAiError] = useState<string | null>(null);
  const [aiProposal, setAiProposal] = useState<AiProposal | null>(null);
  const [aiModeOpen, setAiModeOpen] = useState(false);

  const draftRef = useRef<NoteDocument>(note.content);
  const savedRef = useRef<NoteDocument>(note.content);
  const inFlightRef = useRef(false);
  const queuedRef = useRef(false);
  const waitersRef = useRef<Array<(succeeded: boolean) => void>>([]);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const dirtyRef = useRef(false);
  const aiBusyRef = useRef(false);
  const onSavedRef = useRef(onSaved);

  useEffect(() => {
    onSavedRef.current = onSaved;
  }, [onSaved]);

  const updateDirty = useCallback((dirty: boolean) => {
    dirtyRef.current = dirty;
  }, []);

  const editor = useEditor({
    extensions: [
      StarterKit.configure({
        heading: { levels: [1, 2, 3] },
        link: { openOnClick: false },
      }),
      TextStyle,
      FontSize,
      Placeholder.configure({ placeholder: "Start writing…" }),
    ],
    content: note.content,
    immediatelyRender: false,
    editorProps: {
      attributes: {
        class: "note-prose min-h-[18rem] focus:outline-none",
        "aria-label": "Note content",
      },
    },
    onCreate: ({ editor }) => {
      const document = editor.getJSON() as NoteDocument;

      draftRef.current = document;
      savedRef.current = document;
      setStatus("saved");
      updateDirty(false);
    },
    onUpdate: ({ editor }) => {
      draftRef.current = editor.getJSON() as NoteDocument;
      setStatus("dirty");
      updateDirty(true);
      setRevision((current) => current + 1);
    },
  });

  /**
   * Saves the latest draft, one request at a time. Concurrent callers join the
   * queue and resolve only after all edits present when they called have been
   * written, so a caller that waits for this can safely act on `savedRef`.
   */
  const saveNow = useCallback(
    async (options?: { keepalive?: boolean }): Promise<boolean> => {
      if (inFlightRef.current) {
        queuedRef.current = true;
        return new Promise<boolean>((resolve) => {
          waitersRef.current.push(resolve);
        });
      }

      inFlightRef.current = true;
      let succeeded = true;

      try {
        while (true) {
          const content = draftRef.current;

          if (noteDocumentsEqual(content, savedRef.current)) {
            setStatus("saved");
            updateDirty(false);
            break;
          }

          queuedRef.current = false;
          setStatus("saving");
          setSaveError(null);

          const result = await requestJson<NoteDetail>(`/api/notes/${note.id}`, {
            method: "PATCH",
            body: { content },
            keepalive: options?.keepalive,
          });

          if (!result.ok) {
            if (result.status === 401) {
              router.replace("/login");
            }

            setStatus("error");
            setSaveError(describeFailure(result));
            updateDirty(true);
            succeeded = false;
            break;
          }

          savedRef.current = result.data.content;
          onSavedRef.current(result.data);

          if (noteDocumentsEqual(draftRef.current, savedRef.current)) {
            setStatus("saved");
            updateDirty(false);
            queuedRef.current = false;
            break;
          }

          if (queuedRef.current || waitersRef.current.length > 0) {
            continue;
          }

          setStatus("dirty");
          updateDirty(true);
          break;
        }
      } finally {
        inFlightRef.current = false;
        queuedRef.current = false;

        const waiters = waitersRef.current;
        waitersRef.current = [];

        for (const resolve of waiters) {
          resolve(succeeded);
        }
      }

      return succeeded;
    },
    [note.id, router, updateDirty],
  );

  useImperativeHandle(
    ref,
    () => ({
      saveNow: () => saveNow(),
    }),
    [saveNow],
  );

  useEffect(() => {
    if (revision === 0) {
      return;
    }

    if (timerRef.current) {
      clearTimeout(timerRef.current);
    }

    timerRef.current = setTimeout(() => {
      void saveNow();
    }, AUTOSAVE_DELAY);

    return () => {
      if (timerRef.current) {
        clearTimeout(timerRef.current);
        timerRef.current = null;
      }
    };
  }, [revision, saveNow]);

  useEffect(() => {
    return () => {
      if (!dirtyRef.current) {
        return;
      }

      void requestJson<NoteDetail>(`/api/notes/${note.id}`, {
        method: "PATCH",
        body: { content: draftRef.current },
        keepalive: true,
        allowRefresh: false,
      });
    };
  }, [note.id]);

  const dirty = status === "dirty" || status === "saving" || status === "error";

  useEffect(() => {
    if (!dirty) {
      return;
    }

    function handleBeforeUnload(event: BeforeUnloadEvent) {
      event.preventDefault();
      event.returnValue = "";
    }

    window.addEventListener("beforeunload", handleBeforeUnload);

    return () => {
      window.removeEventListener("beforeunload", handleBeforeUnload);
    };
  }, [dirty]);

  useEffect(() => {
    function handleSaveShortcut(event: KeyboardEvent) {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "s") {
        event.preventDefault();
        void saveNow();
      }
    }

    window.addEventListener("keydown", handleSaveShortcut);

    return () => {
      window.removeEventListener("keydown", handleSaveShortcut);
    };
  }, [saveNow]);

  const handleAiRegenerate = useCallback(
    async (mode: NoteAiMode) => {
      if (aiBusyRef.current) {
        return;
      }

      aiBusyRef.current = true;
      setAiBusy(true);
      setAiError(null);

      try {
        const saved = await saveNow();

        if (!saved) {
          setAiError(
            "Save your latest changes before regenerating this note with AI.",
          );
          return;
        }

        // The endpoint reads the saved note. Keep that exact version so we can
        // show the source alongside the proposal and detect edits made while
        // the request was in flight.
        const base = savedRef.current;
        const result = await requestJson<RegeneratedNoteContent>(
          `/api/notes/${note.id}/ai-regenerate`,
          { method: "POST", body: { mode } },
        );

        if (!result.ok) {
          if (result.status === 401) {
            router.replace("/login");
          }

          setAiError(result.details[0]?.message ?? describeFailure(result));
          return;
        }

        setAiProposal({
          content: result.data.content,
          originalContent: base,
          mode,
          changedWhileGenerating: !noteDocumentsEqual(draftRef.current, base),
        });
      } finally {
        aiBusyRef.current = false;
        setAiBusy(false);
      }
    },
    [note.id, router, saveNow],
  );

  function handleAcceptProposal() {
    if (!aiProposal || !editor) {
      return;
    }

    editor.commands.setContent(aiProposal.content, { emitUpdate: true });
    setAiProposal(null);
  }

  return (
    <div>
      <div className="overflow-hidden rounded-xl border border-line bg-surface">
        {editor ? <NoteEditorToolbar editor={editor} /> : null}

        <div className="note-editor px-5 py-4 sm:px-6">
          {editor ? (
            <EditorContent editor={editor} />
          ) : (
            <div className="min-h-[18rem]" aria-hidden="true" />
          )}
        </div>

        {aiError ? <ErrorBanner message={aiError} className="mx-4 mb-3" /> : null}

        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-line bg-mist/40 px-4 py-2">
          <p
            className="flex items-center gap-2 text-[11px] text-muted"
            aria-live="polite"
          >
            <span
              aria-hidden="true"
              className={`h-1.5 w-1.5 rounded-full ${
                status === "error"
                  ? "bg-danger"
                  : status === "saving" || status === "dirty"
                    ? "bg-warning"
                    : "bg-success"
              }`}
            />
            {status === "saving"
              ? "Saving…"
              : status === "dirty"
                ? "Unsaved changes"
                : status === "error"
                  ? "Couldn't save"
                  : "Saved"}
          </p>

          <div className="flex flex-wrap items-center gap-3">
            {saveError ? (
              <p className="text-[11px] text-danger-strong" role="alert">
                {saveError}
              </p>
            ) : null}

            {status === "error" ? (
              <button
                type="button"
                onClick={() => void saveNow()}
                className="text-[11px] font-medium text-primary-strong underline-offset-2 hover:underline"
              >
                Retry
              </button>
            ) : null}

            <button
              type="button"
              onClick={() => setAiModeOpen(true)}
              disabled={aiBusy}
              title="Sends this note's saved text to OpenRouter"
              className="inline-flex min-h-8 items-center gap-1.5 rounded-lg border border-line bg-surface px-2.5 text-[11px] font-medium text-ink transition-colors hover:bg-mist disabled:cursor-wait disabled:opacity-60"
            >
              <SparklesIcon className="h-3.5 w-3.5 text-primary-strong" />
              {aiBusy ? "Structuring…" : "Regenerate with AI"}
            </button>

            <p className="hidden font-mono text-[10px] text-muted/70 sm:block">
              Ctrl/⌘S to save
            </p>
          </div>
        </div>
      </div>

      {aiModeOpen ? (
        <AiModeDialog
          onClose={() => setAiModeOpen(false)}
          onGenerate={(mode) => {
            setAiModeOpen(false);
            void handleAiRegenerate(mode);
          }}
        />
      ) : null}

      {aiProposal ? (
        <AiNotePreviewDialog
          content={aiProposal.content}
          originalContent={aiProposal.originalContent}
          mode={aiProposal.mode}
          changedWhileGenerating={aiProposal.changedWhileGenerating}
          onClose={() => setAiProposal(null)}
          onAccept={handleAcceptProposal}
        />
      ) : null}
    </div>
  );
  },
);
