import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ApiError } from "@/lib/api/errors";
import { FlashcardOutputError } from "@/lib/ai/flashcard-generation";
import { FlashcardGenerationError } from "@/lib/ai/openrouter";
import type { NoteDetail } from "@/types/note.types";

const mocks = vi.hoisted(() => {
  const prisma = {
    flashcards: {
      create: vi.fn(),
      findMany: vi.fn(),
      findFirst: vi.fn(),
      updateMany: vi.fn(),
      deleteMany: vi.fn(),
    },
    $transaction: vi.fn(),
  };

  return {
    prisma,
    getNote: vi.fn(),
    getAuthenticatedUserId: vi.fn(),
    requestNoteFlashcards: vi.fn(),
    requestPromptFlashcards: vi.fn(),
  };
});

vi.mock("@/lib/prisma", () => ({ prisma: mocks.prisma }));
vi.mock("@/services/note.services", () => ({ getNote: mocks.getNote }));
vi.mock("@/services/auth.services", () => ({
  getAuthenticatedUserId: mocks.getAuthenticatedUserId,
}));
vi.mock("@/lib/ai/openrouter", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/ai/openrouter")>();

  return {
    ...actual,
    generateFlashcardsFromNote: mocks.requestNoteFlashcards,
    generateFlashcardsFromPrompt: mocks.requestPromptFlashcards,
  };
});

import {
  createFlashcard,
  deleteFlashcard,
  generateFlashcardsFromNote,
  generateFlashcardsFromPrompt,
  getFlashcard,
  listFlashcardsForNote,
  updateFlashcard,
} from "@/services/flashcard.services";

const USER_ID = "11111111-1111-1111-1111-111111111111";
const NOTE_ID = "22222222-2222-2222-2222-222222222222";
const CARD_ID = "33333333-3333-3333-3333-333333333333";

const now = new Date("2026-01-01T10:00:00.000Z");

function noteWithText(text: string): NoteDetail {
  return {
    id: NOTE_ID,
    project_id: null,
    title: "Biology",
    description: null,
    created_at: null,
    updated_at: null,
    content: {
      type: "doc",
      content: [{ type: "paragraph", content: [{ type: "text", text }] }],
    },
  };
}

const storedCard = {
  id: CARD_ID,
  note_id: NOTE_ID,
  front: "What is a closure?",
  back: "A function with its lexical scope.",
  created_at: now,
  updated_at: now,
};

const generatedCards = [
  { front: "Front one", back: "Back one" },
  { front: "Front two", back: "Back two" },
];

async function captureApiError(run: () => Promise<unknown>): Promise<ApiError> {
  try {
    await run();
  } catch (error) {
    expect(error).toBeInstanceOf(ApiError);
    return error as ApiError;
  }

  throw new Error("Expected the service to throw");
}

beforeEach(() => {
  vi.spyOn(console, "error").mockImplementation(() => undefined);
  mocks.getNote.mockReset();
  mocks.getAuthenticatedUserId.mockReset();
  mocks.requestNoteFlashcards.mockReset();
  mocks.requestPromptFlashcards.mockReset();
  mocks.prisma.flashcards.create.mockReset();
  mocks.prisma.flashcards.findMany.mockReset();
  mocks.prisma.flashcards.findFirst.mockReset();
  mocks.prisma.flashcards.updateMany.mockReset();
  mocks.prisma.flashcards.deleteMany.mockReset();
  mocks.prisma.$transaction.mockReset();
  mocks.prisma.$transaction.mockImplementation(
    async (operations: Array<Promise<unknown>>) => Promise.all(operations),
  );
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe("manual flashcard CRUD", () => {
  it("lists cards for an owned note", async () => {
    mocks.getNote.mockResolvedValue(noteWithText("Plants use light."));
    mocks.prisma.flashcards.findMany.mockResolvedValue([storedCard]);

    await expect(listFlashcardsForNote("token", NOTE_ID)).resolves.toEqual([
      storedCard,
    ]);
    expect(mocks.prisma.flashcards.findMany).toHaveBeenCalledWith({
      where: { note_id: NOTE_ID },
      select: expect.any(Object),
      orderBy: [{ created_at: "desc" }, { id: "asc" }],
    });
  });

  it("creates a card under the note", async () => {
    mocks.getNote.mockResolvedValue(noteWithText("Plants use light."));
    mocks.prisma.flashcards.create.mockResolvedValue(storedCard);

    await expect(
      createFlashcard("token", NOTE_ID, {
        front: "  What is a closure? ",
        back: " A function with its lexical scope. ",
      }),
    ).resolves.toEqual(storedCard);
    expect(mocks.prisma.flashcards.create).toHaveBeenCalledWith({
      data: {
        note_id: NOTE_ID,
        front: "What is a closure?",
        back: "A function with its lexical scope.",
      },
      select: expect.any(Object),
    });
  });

  it("rejects invalid card input before writing", async () => {
    mocks.getNote.mockResolvedValue(noteWithText("Plants use light."));

    const error = await captureApiError(() =>
      createFlashcard("token", NOTE_ID, { front: "Front", back: "  " }),
    );

    expect(error.status).toBe(422);
    expect(mocks.prisma.flashcards.create).not.toHaveBeenCalled();
  });

  it("scopes card reads through the owning note", async () => {
    mocks.getAuthenticatedUserId.mockResolvedValue(USER_ID);
    mocks.prisma.flashcards.findFirst.mockResolvedValue(storedCard);

    await expect(getFlashcard("token", CARD_ID)).resolves.toEqual(storedCard);
    expect(mocks.prisma.flashcards.findFirst).toHaveBeenCalledWith({
      where: { id: CARD_ID, notes: { user_id: USER_ID } },
      select: expect.any(Object),
    });
  });

  it("returns not found for missing cards and malformed ids", async () => {
    mocks.getAuthenticatedUserId.mockResolvedValue(USER_ID);
    mocks.prisma.flashcards.findFirst.mockResolvedValue(null);

    expect((await captureApiError(() => getFlashcard("token", CARD_ID))).status).toBe(
      404,
    );
    expect(
      (await captureApiError(() => getFlashcard("token", "not-a-uuid"))).status,
    ).toBe(404);
  });

  it("updates only the provided field and refreshes updated_at", async () => {
    mocks.getAuthenticatedUserId.mockResolvedValue(USER_ID);
    mocks.prisma.flashcards.updateMany.mockResolvedValue({ count: 1 });
    mocks.prisma.flashcards.findFirst.mockResolvedValue({
      ...storedCard,
      back: "Updated answer",
    });

    await expect(
      updateFlashcard("token", CARD_ID, { back: " Updated answer " }),
    ).resolves.toMatchObject({ back: "Updated answer" });
    expect(mocks.prisma.flashcards.updateMany).toHaveBeenCalledWith({
      where: { id: CARD_ID, notes: { user_id: USER_ID } },
      data: { back: "Updated answer", updated_at: expect.any(Date) },
    });
  });

  it("returns not found when updating a card the user does not own", async () => {
    mocks.getAuthenticatedUserId.mockResolvedValue(USER_ID);
    mocks.prisma.flashcards.updateMany.mockResolvedValue({ count: 0 });

    const error = await captureApiError(() =>
      updateFlashcard("token", CARD_ID, { front: "Front" }),
    );

    expect(error.status).toBe(404);
    expect(mocks.prisma.flashcards.findFirst).not.toHaveBeenCalled();
  });

  it("deletes an owned card and reports missing cards", async () => {
    mocks.getAuthenticatedUserId.mockResolvedValue(USER_ID);
    mocks.prisma.flashcards.deleteMany.mockResolvedValueOnce({ count: 1 });

    await expect(deleteFlashcard("token", CARD_ID)).resolves.toBeUndefined();

    mocks.prisma.flashcards.deleteMany.mockResolvedValueOnce({ count: 0 });
    expect(
      (await captureApiError(() => deleteFlashcard("token", CARD_ID))).status,
    ).toBe(404);
  });
});

describe("AI flashcard generation", () => {
  it("generates from the full note and saves all cards in the note", async () => {
    mocks.getNote.mockResolvedValue(noteWithText("Plants use light."));
    mocks.requestNoteFlashcards.mockResolvedValue(generatedCards);
    mocks.prisma.flashcards.create
      .mockResolvedValueOnce({ ...storedCard, id: "a", front: "Front one", back: "Back one" })
      .mockResolvedValueOnce({ ...storedCard, id: "b", front: "Front two", back: "Back two" });

    const result = await generateFlashcardsFromNote("token", NOTE_ID);

    expect(result).toHaveLength(2);
    expect(mocks.requestNoteFlashcards).toHaveBeenCalledWith({
      title: "Biology",
      source: "Plants use light.",
    });
    expect(mocks.prisma.flashcards.create).toHaveBeenNthCalledWith(1, {
      data: { note_id: NOTE_ID, front: "Front one", back: "Back one" },
      select: expect.any(Object),
    });
    expect(mocks.prisma.$transaction).toHaveBeenCalledTimes(1);
  });

  it("rejects empty and oversized notes before calling the provider", async () => {
    mocks.getNote.mockResolvedValue(noteWithText(""));
    expect(
      (await captureApiError(() => generateFlashcardsFromNote("token", NOTE_ID)))
        .status,
    ).toBe(422);

    mocks.getNote.mockResolvedValue(noteWithText("a".repeat(20_001)));
    expect(
      (await captureApiError(() => generateFlashcardsFromNote("token", NOTE_ID)))
        .status,
    ).toBe(422);
    expect(mocks.requestNoteFlashcards).not.toHaveBeenCalled();
  });

  it("hides provider and output failures without writing cards", async () => {
    mocks.getNote.mockResolvedValue(noteWithText("Plants use light."));

    mocks.requestNoteFlashcards.mockRejectedValue(
      new FlashcardGenerationError("provider_error"),
    );
    expect(
      (await captureApiError(() => generateFlashcardsFromNote("token", NOTE_ID)))
        .code,
    ).toBe("AI_UNAVAILABLE");

    mocks.requestNoteFlashcards.mockRejectedValue(
      new FlashcardOutputError("bad shape"),
    );
    expect(
      (await captureApiError(() => generateFlashcardsFromNote("token", NOTE_ID)))
        .status,
    ).toBe(503);
    expect(mocks.prisma.$transaction).not.toHaveBeenCalled();
  });

  it("generates from a prompt under the note without sending note content", async () => {
    mocks.getNote.mockResolvedValue(noteWithText("Unrelated note body."));
    mocks.requestPromptFlashcards.mockResolvedValue(generatedCards);
    mocks.prisma.flashcards.create
      .mockResolvedValueOnce(storedCard)
      .mockResolvedValueOnce({ ...storedCard, id: "b" });

    await expect(
      generateFlashcardsFromPrompt("token", NOTE_ID, {
        prompt: "  JavaScript data types  ",
      }),
    ).resolves.toHaveLength(2);

    expect(mocks.requestPromptFlashcards).toHaveBeenCalledWith({
      prompt: "JavaScript data types",
    });
    expect(mocks.requestNoteFlashcards).not.toHaveBeenCalled();
  });

  it("validates the prompt before calling the provider", async () => {
    mocks.getNote.mockResolvedValue(noteWithText("Unrelated note body."));

    const error = await captureApiError(() =>
      generateFlashcardsFromPrompt("token", NOTE_ID, { prompt: "   " }),
    );

    expect(error.status).toBe(422);
    expect(error.details?.[0]?.field).toBe("prompt");
    expect(mocks.requestPromptFlashcards).not.toHaveBeenCalled();
  });
});
