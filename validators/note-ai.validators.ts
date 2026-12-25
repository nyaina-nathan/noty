import { ApiError, type ErrorDetail } from "@/lib/api/errors";
import {
  isRecord,
  rejectUnknownFields,
  throwIfInvalid,
} from "@/lib/api/validation";
import {
  NOTE_AI_MODES,
  type NoteAiMode,
  type RegenerateNoteInput,
} from "@/types/note.types";

const NOTE_AI_FIELDS = ["mode"] as const;
const NOTE_AI_MODE_MESSAGES = `Must be one of: ${NOTE_AI_MODES.join(", ")}`;

export function validateRegenerateNoteInput(body: unknown): RegenerateNoteInput {
  const details: ErrorDetail[] = [];

  if (!isRecord(body)) {
    throw ApiError.validation([
      { message: "Request body must be a JSON object" },
    ]);
  }

  rejectUnknownFields(body, NOTE_AI_FIELDS, details);

  const rawMode = body.mode;
  let mode: NoteAiMode = "structure";

  if (typeof rawMode !== "string") {
    details.push({ field: "mode", message: "Must be a string" });
  } else if (!NOTE_AI_MODES.includes(rawMode as NoteAiMode)) {
    details.push({ field: "mode", message: NOTE_AI_MODE_MESSAGES });
  } else {
    mode = rawMode as NoteAiMode;
  }

  throwIfInvalid(details);

  return { mode };
}
