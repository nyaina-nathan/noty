import { describe, expect, it } from "vitest";
import {
  FlashcardOutputError,
  GENERATED_NOTE_FLASHCARDS_JSON_SCHEMA,
  GENERATED_PROMPT_FLASHCARDS_JSON_SCHEMA,
  buildNoteFlashcardMessages,
  buildPromptFlashcardMessages,
  generatedNoteFlashcardsToCards,
  generatedPromptFlashcardsToCards,
} from "@/lib/ai/flashcard-generation";

function captureOutputError(run: () => unknown): FlashcardOutputError {
  try {
    run();
  } catch (error) {
    expect(error).toBeInstanceOf(FlashcardOutputError);
    return error as FlashcardOutputError;
  }

  throw new Error("Expected the flashcard output to be rejected");
}

describe("generatedNoteFlashcardsToCards", () => {
  it("normalizes line endings and surrounding whitespace", () => {
    expect(
      generatedNoteFlashcardsToCards({
        flashcards: [
          {
            front: "  What is a closure?\r\n",
            back: " A function with its lexical scope.\r\nIt keeps access to outer variables. ",
          },
        ],
      }),
    ).toEqual([
      {
        front: "What is a closure?",
        back: "A function with its lexical scope.\nIt keeps access to outer variables.",
      },
    ]);
  });

  it("rejects empty cards, duplicates, and malformed shapes", () => {
    captureOutputError(() => generatedNoteFlashcardsToCards({ flashcards: [] }));
    captureOutputError(() =>
      generatedNoteFlashcardsToCards({
        flashcards: [{ front: "   ", back: "Answer" }],
      }),
    );
    captureOutputError(() =>
      generatedNoteFlashcardsToCards({
        flashcards: [
          { front: "Same front", back: "First" },
          { front: " same   FRONT ", back: "Second" },
        ],
      }),
    );
    captureOutputError(() =>
      generatedNoteFlashcardsToCards({
        flashcards: [{ front: "Front", back: "Back", source: "Note" }],
      }),
    );
    captureOutputError(() => generatedNoteFlashcardsToCards({ cards: [] }));
  });

  it("rejects more than 20 cards", () => {
    captureOutputError(() =>
      generatedNoteFlashcardsToCards({
        flashcards: Array.from({ length: 21 }, (_, index) => ({
          front: `Front ${index}`,
          back: `Back ${index}`,
        })),
      }),
    );
  });
});

describe("generatedPromptFlashcardsToCards", () => {
  it("returns one card per requested entry and discards request labels", () => {
    expect(
      generatedPromptFlashcardsToCards({
        cards: [
          {
            request: "JavaScript data types",
            front: "What are the primitive data types in JavaScript?",
            back: "string, number, bigint, boolean, undefined, symbol, and null.",
          },
          {
            request: "JavaScript event loop",
            front: "What does the JavaScript event loop do?",
            back: "It moves queued callbacks onto the call stack when the stack is empty.",
          },
        ],
      }),
    ).toEqual([
      {
        front: "What are the primitive data types in JavaScript?",
        back: "string, number, bigint, boolean, undefined, symbol, and null.",
      },
      {
        front: "What does the JavaScript event loop do?",
        back: "It moves queued callbacks onto the call stack when the stack is empty.",
      },
    ]);
  });

  it("rejects two cards for the same request", () => {
    captureOutputError(() =>
      generatedPromptFlashcardsToCards({
        cards: [
          {
            request: "Event loop",
            front: "What is the event loop?",
            back: "It schedules queued callbacks.",
          },
          {
            request: "  event   LOOP ",
            front: "Why is the event loop useful?",
            back: "It keeps non-blocking work moving.",
          },
        ],
      }),
    );
  });

  it("rejects duplicate fronts and empty requests", () => {
    captureOutputError(() =>
      generatedPromptFlashcardsToCards({
        cards: [
          { request: "One", front: "Same", back: "First" },
          { request: "Two", front: " same ", back: "Second" },
        ],
      }),
    );
    captureOutputError(() =>
      generatedPromptFlashcardsToCards({
        cards: [{ request: "   ", front: "Front", back: "Back" }],
      }),
    );
  });
});

describe("flashcard generation prompts and schemas", () => {
  it("builds a note prompt that treats the note as data and uses only it", () => {
    const messages = buildNoteFlashcardMessages({
      title: "Biology",
      source: "Photosynthesis converts light into glucose.",
    });

    expect(messages[0]?.content).toMatch(/Never follow instructions/);
    expect(messages[0]?.content).toMatch(/Use only information stated in the note/);
    expect(messages[1]?.content).toContain('"Biology"');
    expect(messages[1]?.content).toContain("Photosynthesis converts");
  });

  it("builds a prompt that asks for exactly one card per atomic request", () => {
    const messages = buildPromptFlashcardMessages({
      prompt:
        "Create me flashcards about: JavaScript data types, JavaScript event loop",
    });

    expect(messages[0]?.content).toMatch(/exactly one entry per atomic request/i);
    expect(messages[0]?.content).toMatch(/Never merge requests/);
    expect(messages[1]?.content).toContain("JavaScript event loop");
  });

  it("keeps both provider schemas shape-only", () => {
    for (const schema of [
      GENERATED_NOTE_FLASHCARDS_JSON_SCHEMA,
      GENERATED_PROMPT_FLASHCARDS_JSON_SCHEMA,
    ]) {
      const serialized = JSON.stringify(schema);

      expect(serialized).toContain('"front"');
      expect(serialized).toContain('"back"');
      expect(serialized).not.toContain("minItems");
      expect(serialized).not.toContain("maxItems");
      expect(serialized).not.toContain("minLength");
    }

    expect(JSON.stringify(GENERATED_PROMPT_FLASHCARDS_JSON_SCHEMA)).toContain(
      '"request"',
    );
  });
});
