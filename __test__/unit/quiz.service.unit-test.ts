import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ApiError } from "@/lib/api/errors";
import { QuizOutputError } from "@/lib/ai/quiz-generation";
import type { NoteDetail } from "@/types/note.types";

const mocks = vi.hoisted(() => {
  const prisma = {
    quizzes: {
      create: vi.fn(),
      findMany: vi.fn(),
      findFirst: vi.fn(),
    },
  };

  return {
    prisma,
    getNote: vi.fn(),
    generateQuiz: vi.fn(),
    getAuthenticatedUserId: vi.fn(),
  };
});

vi.mock("@/lib/prisma", () => ({ prisma: mocks.prisma }));
vi.mock("@/services/note.services", () => ({ getNote: mocks.getNote }));
vi.mock("@/services/auth.services", () => ({
  getAuthenticatedUserId: mocks.getAuthenticatedUserId,
}));
vi.mock("@/lib/ai/openrouter", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/ai/openrouter")>();

  return { ...actual, generateQuiz: mocks.generateQuiz };
});

import {
  createQuiz,
  getQuiz,
  listQuizzesForNote,
} from "@/services/quiz.services";

const USER_ID = "11111111-1111-1111-1111-111111111111";
const NOTE_ID = "22222222-2222-2222-2222-222222222222";
const QUIZ_ID = "33333333-3333-3333-3333-333333333333";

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

const questions = [
  {
    question: "What does photosynthesis convert light into?",
    answer: "Chemical energy.",
    keyPoints: ["Uses light", "Stores energy"],
  },
];

const storedQuiz = {
  id: QUIZ_ID,
  note_id: NOTE_ID,
  question_count: 1,
  difficulty: "easy",
  questions,
  created_at: now,
};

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
  mocks.generateQuiz.mockReset();
  mocks.getAuthenticatedUserId.mockReset();
  mocks.prisma.quizzes.create.mockReset();
  mocks.prisma.quizzes.findMany.mockReset();
  mocks.prisma.quizzes.findFirst.mockReset();
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe("createQuiz", () => {
  it("generates questions from the note and stores the quiz", async () => {
    mocks.getNote.mockResolvedValue(noteWithText("Plants use light."));
    mocks.generateQuiz.mockResolvedValue({
      coreIdeas: ["Plants use light"],
      questions,
    });
    mocks.prisma.quizzes.create.mockResolvedValue(storedQuiz);

    await expect(
      createQuiz("token", NOTE_ID, {
        questionCount: 1,
        difficulty: "easy",
      }),
    ).resolves.toEqual(storedQuiz);

    expect(mocks.generateQuiz).toHaveBeenCalledWith({
      title: "Biology",
      source: "Plants use light.",
      questionCount: 1,
      difficulty: "easy",
    });
    expect(mocks.prisma.quizzes.create).toHaveBeenCalledWith({
      data: {
        note_id: NOTE_ID,
        question_count: 1,
        difficulty: "easy",
        questions,
      },
      select: expect.any(Object),
    });
  });

  it("rejects an empty note before calling the provider", async () => {
    mocks.getNote.mockResolvedValue(noteWithText(""));

    const error = await captureApiError(() =>
      createQuiz("token", NOTE_ID, { questionCount: 1, difficulty: "easy" }),
    );

    expect(error.status).toBe(422);
    expect(error.details?.[0]?.field).toBe("content");
    expect(mocks.generateQuiz).not.toHaveBeenCalled();
  });

  it("rejects an overly long note before calling the provider", async () => {
    mocks.getNote.mockResolvedValue(noteWithText("a".repeat(20_001)));

    const error = await captureApiError(() =>
      createQuiz("token", NOTE_ID, { questionCount: 1, difficulty: "easy" }),
    );

    expect(error.status).toBe(422);
    expect(error.details?.[0]?.message).toMatch(/too long/i);
    expect(mocks.generateQuiz).not.toHaveBeenCalled();
  });

  it("rejects invalid input before calling the provider", async () => {
    mocks.getNote.mockResolvedValue(noteWithText("Plants use light."));

    const error = await captureApiError(() =>
      createQuiz("token", NOTE_ID, { questionCount: 99, difficulty: "easy" }),
    );

    expect(error.status).toBe(422);
    expect(error.details?.[0]?.field).toBe("questionCount");
    expect(mocks.generateQuiz).not.toHaveBeenCalled();
  });

  it("hides provider failures and stores nothing", async () => {
    mocks.getNote.mockResolvedValue(noteWithText("Plants use light."));
    mocks.generateQuiz.mockRejectedValue(new Error("provider details"));

    const error = await captureApiError(() =>
      createQuiz("token", NOTE_ID, { questionCount: 1, difficulty: "easy" }),
    );

    expect(error.code).toBe("AI_UNAVAILABLE");
    expect(error.status).toBe(503);
    expect(error.message).not.toContain("provider details");
    expect(mocks.prisma.quizzes.create).not.toHaveBeenCalled();
  });

  it("treats unusable model output as unavailable and stores nothing", async () => {
    mocks.getNote.mockResolvedValue(noteWithText("Plants use light."));
    mocks.generateQuiz.mockRejectedValue(new QuizOutputError("bad shape"));

    const error = await captureApiError(() =>
      createQuiz("token", NOTE_ID, { questionCount: 1, difficulty: "easy" }),
    );

    expect(error.code).toBe("AI_UNAVAILABLE");
    expect(mocks.prisma.quizzes.create).not.toHaveBeenCalled();
  });
});

describe("listQuizzesForNote", () => {
  it("returns summaries for quizzes owned through the note", async () => {
    mocks.getNote.mockResolvedValue(noteWithText("Plants use light."));
    mocks.prisma.quizzes.findMany.mockResolvedValue([
      {
        id: QUIZ_ID,
        note_id: NOTE_ID,
        question_count: 1,
        difficulty: "easy",
        created_at: now,
      },
    ]);

    await expect(listQuizzesForNote("token", NOTE_ID)).resolves.toEqual([
      {
        id: QUIZ_ID,
        note_id: NOTE_ID,
        question_count: 1,
        difficulty: "easy",
        created_at: now,
      },
    ]);
    expect(mocks.prisma.quizzes.findMany).toHaveBeenCalledWith({
      where: { note_id: NOTE_ID },
      select: expect.any(Object),
      orderBy: { created_at: "desc" },
    });
  });
});

describe("getQuiz", () => {
  it("scopes the quiz lookup to the authenticated user", async () => {
    mocks.getAuthenticatedUserId.mockResolvedValue(USER_ID);
    mocks.prisma.quizzes.findFirst.mockResolvedValue(storedQuiz);

    await expect(getQuiz("token", QUIZ_ID)).resolves.toEqual(storedQuiz);
    expect(mocks.prisma.quizzes.findFirst).toHaveBeenCalledWith({
      where: { id: QUIZ_ID, notes: { user_id: USER_ID } },
      select: expect.any(Object),
    });
  });

  it("returns not found when the quiz is missing or owned by someone else", async () => {
    mocks.getAuthenticatedUserId.mockResolvedValue(USER_ID);
    mocks.prisma.quizzes.findFirst.mockResolvedValue(null);

    const error = await captureApiError(() => getQuiz("token", QUIZ_ID));
    expect(error.status).toBe(404);
  });

  it("returns not found for a malformed id", async () => {
    mocks.getAuthenticatedUserId.mockResolvedValue(USER_ID);

    const error = await captureApiError(() => getQuiz("token", "not-a-uuid"));
    expect(error.status).toBe(404);
    expect(mocks.prisma.quizzes.findFirst).not.toHaveBeenCalled();
  });
});
