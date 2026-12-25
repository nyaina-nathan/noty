import { describe, expect, it } from "vitest";
import { ApiError } from "@/lib/api/errors";
import {
  FLASHCARD_BACK_MAX_LENGTH,
  FLASHCARD_FRONT_MAX_LENGTH,
  FLASHCARD_PROMPT_MAX_LENGTH,
} from "@/types/flashcard.types";
import {
  validateCreateFlashcardInput,
  validateFlashcardId,
  validateGenerateFlashcardsFromPromptInput,
  validateUpdateFlashcardInput,
} from "@/validators/flashcard.validators";

describe("validateCreateFlashcardInput", () => {
  it("accepts and trims front and back text", () => {
    expect(
      validateCreateFlashcardInput({
        front: "  What is a closure?  ",
        back: "  A function with its lexical scope.  ",
      }),
    ).toEqual({
      front: "What is a closure?",
      back: "A function with its lexical scope.",
    });
  });

  it("accepts the maximum lengths", () => {
    expect(
      validateCreateFlashcardInput({
        front: "a".repeat(FLASHCARD_FRONT_MAX_LENGTH),
        back: "b".repeat(FLASHCARD_BACK_MAX_LENGTH),
      }),
    ).toEqual({
      front: "a".repeat(FLASHCARD_FRONT_MAX_LENGTH),
      back: "b".repeat(FLASHCARD_BACK_MAX_LENGTH),
    });
  });

  it.each([
    { front: "   ", back: "Answer" },
    { front: "Front", back: "   " },
    { front: "a".repeat(FLASHCARD_FRONT_MAX_LENGTH + 1), back: "Answer" },
    { front: "Front", back: "b".repeat(FLASHCARD_BACK_MAX_LENGTH + 1) },
    { front: 1, back: "Answer" },
    { front: "Front", back: null },
    { front: "Front" },
  ])("rejects invalid card text %j", (body) => {
    expect(() => validateCreateFlashcardInput(body)).toThrow(ApiError);
  });

  it("rejects unknown fields and non-object bodies", () => {
    expect(() =>
      validateCreateFlashcardInput({
        front: "Front",
        back: "Back",
        note_id: "ignored",
      }),
    ).toThrow(ApiError);
    expect(() => validateCreateFlashcardInput([])).toThrow(ApiError);
  });
});

describe("validateUpdateFlashcardInput", () => {
  it("accepts either field or both", () => {
    expect(validateUpdateFlashcardInput({ front: " New " })).toEqual({
      front: "New",
    });
    expect(validateUpdateFlashcardInput({ back: " New " })).toEqual({
      back: "New",
    });
    expect(
      validateUpdateFlashcardInput({ front: "Front", back: "Back" }),
    ).toEqual({ front: "Front", back: "Back" });
  });

  it("rejects an empty update, unknown fields, and blank text", () => {
    expect(() => validateUpdateFlashcardInput({})).toThrow(ApiError);
    expect(() =>
      validateUpdateFlashcardInput({ front: "Front", note_id: "ignored" }),
    ).toThrow(ApiError);
    expect(() => validateUpdateFlashcardInput({ back: "  " })).toThrow(
      ApiError,
    );
  });
});

describe("validateGenerateFlashcardsFromPromptInput", () => {
  it("accepts and trims a prompt up to the maximum length", () => {
    expect(
      validateGenerateFlashcardsFromPromptInput({
        prompt: "  Create cards about: datatypes, event loop  ",
      }),
    ).toEqual({ prompt: "Create cards about: datatypes, event loop" });
    expect(
      validateGenerateFlashcardsFromPromptInput({
        prompt: "a".repeat(FLASHCARD_PROMPT_MAX_LENGTH),
      }),
    ).toEqual({ prompt: "a".repeat(FLASHCARD_PROMPT_MAX_LENGTH) });
  });

  it("rejects missing, blank, too-long, and unknown input", () => {
    expect(() => validateGenerateFlashcardsFromPromptInput({})).toThrow(
      ApiError,
    );
    expect(() =>
      validateGenerateFlashcardsFromPromptInput({ prompt: "   " }),
    ).toThrow(ApiError);
    expect(() =>
      validateGenerateFlashcardsFromPromptInput({
        prompt: "a".repeat(FLASHCARD_PROMPT_MAX_LENGTH + 1),
      }),
    ).toThrow(ApiError);
    expect(() =>
      validateGenerateFlashcardsFromPromptInput({
        prompt: "Topics",
        note_id: "ignored",
      }),
    ).toThrow(ApiError);
  });
});

describe("validateFlashcardId", () => {
  it("accepts a UUID and maps a malformed id to not found", () => {
    const id = "33333333-3333-3333-3333-333333333333";

    expect(validateFlashcardId(id)).toBe(id);
    expect(() => validateFlashcardId("not-a-uuid")).toThrowError(
      expect.objectContaining({ status: 404, code: "NOT_FOUND" }),
    );
  });
});
