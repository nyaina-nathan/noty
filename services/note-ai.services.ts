import { ApiError } from "@/lib/api/errors";
import {
  NOTE_AI_MAX_SOURCE_CHARS,
  NoteOutputError,
} from "@/lib/ai/note-regeneration";
import { noteDocumentToAiSource } from "@/lib/ai/note-serialization";
import {
  NoteGenerationError,
  generateStructuredNote,
} from "@/lib/ai/openrouter";
import { getNote } from "@/services/note.services";
import type {
  RegeneratedNoteContent,
  RegenerateNoteInput,
} from "@/types/note.types";
import { validateRegenerateNoteInput } from "@/validators/note-ai.validators";

const EMPTY_NOTE_MESSAGE = "Write something in the note before regenerating it";
const TOO_LONG_MESSAGE = `This note is too long to regenerate. Use ${NOTE_AI_MAX_SOURCE_CHARS.toLocaleString("en-US")} characters or fewer.`;
const UNAVAILABLE_MESSAGE =
  "AI regeneration is temporarily unavailable. Please try again later.";

/**
 * Generates a proposed rewrite from the saved note without writing it. Saving
 * remains the job of PATCH /notes/{noteId}, so a slow generation cannot
 * overwrite edits made while it was running.
 */
export async function regenerateNoteContent(
  accessToken: string | undefined,
  noteId: string,
  body: unknown,
): Promise<RegeneratedNoteContent> {
  const note = await getNote(accessToken, noteId);
  const input: RegenerateNoteInput = validateRegenerateNoteInput(body);
  const source = noteDocumentToAiSource(note.content).trim();

  if (source.length === 0) {
    throw ApiError.validation([
      { field: "content", message: EMPTY_NOTE_MESSAGE },
    ]);
  }

  if (source.length > NOTE_AI_MAX_SOURCE_CHARS) {
    throw ApiError.validation([
      { field: "content", message: TOO_LONG_MESSAGE },
    ]);
  }

  try {
    const content = await generateStructuredNote({
      title: note.title,
      source,
      mode: input.mode,
    });

    return { content };
  } catch (error) {
    if (
      error instanceof NoteGenerationError ||
      error instanceof NoteOutputError
    ) {
      console.error(
        "[note-ai] regeneration failed:",
        error instanceof NoteGenerationError ? error.reason : error.name,
      );
    }

    throw new ApiError("AI_UNAVAILABLE", UNAVAILABLE_MESSAGE);
  }
}
