import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ApiError } from "@/lib/api/errors";
import { NoteOutputError } from "@/lib/ai/note-regeneration";
import type { NoteDetail } from "@/types/note.types";

const { getNoteMock, generateMock } = vi.hoisted(() => ({
  getNoteMock: vi.fn(),
  generateMock: vi.fn(),
}));

vi.mock("@/services/note.services", () => ({
  getNote: getNoteMock,
}));

vi.mock("@/lib/ai/openrouter", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/ai/openrouter")>();

  return { ...actual, generateStructuredNote: generateMock };
});

import { regenerateNoteContent } from "@/services/note-ai.services";

function noteWithText(text: string): NoteDetail {
  return {
    id: "11111111-1111-1111-1111-111111111111",
    project_id: null,
    title: "Shopping",
    description: null,
    created_at: null,
    updated_at: null,
    content: {
      type: "doc",
      content: [
        {
          type: "paragraph",
          content: [{ type: "text", text }],
        },
      ],
    },
  };
}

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
  generateMock.mockReset();
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe("regenerateNoteContent", () => {
  it("generates from the saved note without returning any other fields", async () => {
    const note = noteWithText("milk and eggs");
    const content = {
      type: "doc" as const,
      content: [
        {
          type: "paragraph",
          content: [{ type: "text", text: "Milk and eggs" }],
        },
      ],
    };

    getNoteMock.mockResolvedValue(note);
    generateMock.mockResolvedValue(content);

    await expect(
      regenerateNoteContent("token", note.id, { mode: "reword" }),
    ).resolves.toEqual({ content });
    expect(getNoteMock).toHaveBeenCalledWith("token", note.id);
    expect(generateMock).toHaveBeenCalledWith({
      title: "Shopping",
      source: "milk and eggs",
      mode: "reword",
    });
  });

  it("rejects an empty note before calling the provider", async () => {
    const note = noteWithText("");
    getNoteMock.mockResolvedValue(note);

    const error = await captureApiError(() =>
      regenerateNoteContent("token", note.id, { mode: "structure" }),
    );

    expect(error.status).toBe(422);
    expect(error.details?.[0]?.field).toBe("content");
    expect(generateMock).not.toHaveBeenCalled();
  });

  it("rejects an overly long note before calling the provider", async () => {
    const note = noteWithText("a".repeat(20_001));
    getNoteMock.mockResolvedValue(note);

    const error = await captureApiError(() =>
      regenerateNoteContent("token", note.id, { mode: "structure" }),
    );

    expect(error.status).toBe(422);
    expect(error.details?.[0]?.message).toMatch(/too long/i);
    expect(generateMock).not.toHaveBeenCalled();
  });

  it("rejects an unknown mode before calling the provider", async () => {
    const note = noteWithText("hello");
    getNoteMock.mockResolvedValue(note);

    const error = await captureApiError(() =>
      regenerateNoteContent("token", note.id, { mode: "summarize" }),
    );

    expect(error.status).toBe(422);
    expect(error.details?.[0]?.field).toBe("mode");
    expect(generateMock).not.toHaveBeenCalled();
  });

  it("hides provider failures behind an unavailable error", async () => {
    const note = noteWithText("hello");
    getNoteMock.mockResolvedValue(note);
    generateMock.mockRejectedValue(new Error("provider details that must not leak"));

    const error = await captureApiError(() =>
      regenerateNoteContent("token", note.id, { mode: "structure" }),
    );

    expect(error.code).toBe("AI_UNAVAILABLE");
    expect(error.status).toBe(503);
    expect(error.message).not.toContain("provider details");
  });

  it("treats unusable model output as unavailable", async () => {
    const note = noteWithText("hello");
    getNoteMock.mockResolvedValue(note);
    generateMock.mockRejectedValue(new NoteOutputError("bad shape"));

    const error = await captureApiError(() =>
      regenerateNoteContent("token", note.id, { mode: "structure" }),
    );

    expect(error.code).toBe("AI_UNAVAILABLE");
    expect(error.status).toBe(503);
  });
});
