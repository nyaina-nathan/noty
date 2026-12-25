import { ApiError, type ErrorDetail } from "@/lib/api/errors";
import {
  isUuid,
  readString,
  rejectUnknownFields,
  requireObject,
  throwIfInvalid,
} from "@/lib/api/validation";
import {
  FLASHCARD_BACK_MAX_LENGTH,
  FLASHCARD_FRONT_MAX_LENGTH,
  FLASHCARD_PROMPT_MAX_LENGTH,
  type CreateFlashcardInput,
  type GenerateFlashcardsFromPromptInput,
  type UpdateFlashcardInput,
} from "@/types/flashcard.types";

const FLASHCARD_FIELDS = ["front", "back"] as const;
const PROMPT_FIELDS = ["prompt"] as const;

function validateCardText(
  value: string,
  field: "front" | "back",
  maxLength: number,
  details: ErrorDetail[],
): string {
  const text = value.trim();

  if (text.length === 0) {
    details.push({ field, message: "Must not be empty" });
  } else if (text.length > maxLength) {
    details.push({
      field,
      message: `Must be at most ${maxLength} characters`,
    });
  }

  return text;
}

export function validateCreateFlashcardInput(body: unknown): CreateFlashcardInput {
  const input = requireObject(body);
  const details: ErrorDetail[] = [];

  rejectUnknownFields(input, FLASHCARD_FIELDS, details);

  const rawFront = readString(input, "front", details, true);
  const rawBack = readString(input, "back", details, true);
  const front =
    rawFront === undefined
      ? ""
      : validateCardText(rawFront, "front", FLASHCARD_FRONT_MAX_LENGTH, details);
  const back =
    rawBack === undefined
      ? ""
      : validateCardText(rawBack, "back", FLASHCARD_BACK_MAX_LENGTH, details);

  throwIfInvalid(details);

  return { front, back };
}

export function validateUpdateFlashcardInput(body: unknown): UpdateFlashcardInput {
  const input = requireObject(body);
  const details: ErrorDetail[] = [];

  rejectUnknownFields(input, FLASHCARD_FIELDS, details);

  const providedFields = FLASHCARD_FIELDS.filter((field) =>
    Object.hasOwn(input, field),
  );

  if (providedFields.length === 0) {
    details.push({ message: "At least one field is required" });
  }

  const result: UpdateFlashcardInput = {};

  if (Object.hasOwn(input, "front")) {
    const rawFront = readString(input, "front", details, false);

    if (rawFront !== undefined) {
      result.front = validateCardText(
        rawFront,
        "front",
        FLASHCARD_FRONT_MAX_LENGTH,
        details,
      );
    }
  }

  if (Object.hasOwn(input, "back")) {
    const rawBack = readString(input, "back", details, false);

    if (rawBack !== undefined) {
      result.back = validateCardText(
        rawBack,
        "back",
        FLASHCARD_BACK_MAX_LENGTH,
        details,
      );
    }
  }

  throwIfInvalid(details);

  return result;
}

export function validateGenerateFlashcardsFromPromptInput(
  body: unknown,
): GenerateFlashcardsFromPromptInput {
  const input = requireObject(body);
  const details: ErrorDetail[] = [];

  rejectUnknownFields(input, PROMPT_FIELDS, details);

  const rawPrompt = readString(input, "prompt", details, true);
  let prompt = "";

  if (rawPrompt !== undefined) {
    prompt = rawPrompt.trim();

    if (prompt.length === 0) {
      details.push({ field: "prompt", message: "Must not be empty" });
    } else if (prompt.length > FLASHCARD_PROMPT_MAX_LENGTH) {
      details.push({
        field: "prompt",
        message: `Must be at most ${FLASHCARD_PROMPT_MAX_LENGTH} characters`,
      });
    }
  }

  throwIfInvalid(details);

  return { prompt };
}

export function validateFlashcardId(flashcardId: string): string {
  if (!isUuid(flashcardId)) {
    throw ApiError.notFound("Flashcard not found");
  }

  return flashcardId;
}
