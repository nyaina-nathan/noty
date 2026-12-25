import {
  afterAll,
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  inject,
  it,
  vi,
} from "vitest";
import type { Prisma, PrismaClient } from "@/prisma/generated/client";
import { ACCESS_TOKEN_COOKIE } from "@/lib/auth-cookies";
import { signAccessToken } from "@/lib/jwt";
import { noteDocumentToText } from "@/lib/note-content";
import type { NoteDocument } from "@/types/note.types";
import { callRoute, jsonRequest } from "./helpers/auth";

const { sendMock } = vi.hoisted(() => ({ sendMock: vi.fn() }));

vi.mock("@openrouter/sdk", () => ({
  OpenRouter: class {
    chat = { send: sendMock };
  },
}));

interface ErrorBody {
  error: { code: string; message: string; details?: Array<{ field?: string }> };
}

interface FlashcardBody {
  id: string;
  note_id: string;
  front: string;
  back: string;
  created_at: string;
  updated_at: string;
}

const JWT_SECRET = "integration-test-jwt-secret-0123456789abcdef";

const noteContent: NoteDocument = {
  type: "doc",
  content: [
    {
      type: "paragraph",
      content: [
        { type: "text", text: "Photosynthesis converts light into glucose." },
      ],
    },
  ],
};

function noteResponse() {
  return {
    choices: [
      {
        message: {
          content: JSON.stringify({
            flashcards: [
              {
                front: "What does photosynthesis convert light into?",
                back: "Glucose.",
              },
              {
                front: "What is photosynthesis?",
                back: "The process plants use to convert light into glucose.",
              },
            ],
          }),
        },
      },
    ],
  };
}

function promptResponse() {
  return {
    choices: [
      {
        message: {
          content: JSON.stringify({
            cards: [
              {
                request: "JavaScript data types",
                front: "What are the JavaScript data types?",
                back: "Primitive types and objects.",
              },
              {
                request: "JavaScript event loop",
                front: "What is the JavaScript event loop?",
                back: "It schedules queued callbacks onto the call stack.",
              },
            ],
          }),
        },
      },
    ],
  };
}

let prisma: PrismaClient;
let flashcardsRoute: typeof import("@/app/api/notes/[noteId]/flashcards/route");
let generateRoute: typeof import("@/app/api/notes/[noteId]/flashcards/generate/route");
let promptRoute: typeof import("@/app/api/notes/[noteId]/flashcards/generate-from-prompt/route");
let flashcardRoute: typeof import("@/app/api/flashcards/[flashcardId]/route");

async function createUser(username: string) {
  const user = await prisma.users.create({
    data: {
      username,
      email: `${username}@example.com`,
      password_hash: "integration-test-password-hash",
    },
  });

  return { user, accessToken: await signAccessToken(user.id) };
}

async function seedNote(
  userId: string,
  content: NoteDocument = noteContent,
  title = "Biology",
) {
  return prisma.notes.create({
    data: {
      user_id: userId,
      title,
      content_json: content as unknown as Prisma.InputJsonValue,
      content_text: noteDocumentToText(content),
    },
  });
}

function noteContext(noteId: string) {
  return { params: Promise.resolve({ noteId }) };
}

function cardContext(flashcardId: string) {
  return { params: Promise.resolve({ flashcardId }) };
}

function noteRequest(
  handler: typeof flashcardsRoute.GET,
  method: string,
  noteId: string,
  accessToken: string | undefined,
  body?: unknown,
) {
  return callRoute(
    handler,
    jsonRequest(`/api/notes/${noteId}/flashcards`, {
      method,
      cookies: { [ACCESS_TOKEN_COOKIE]: accessToken },
      ...(body !== undefined ? { body } : {}),
    }),
    noteContext(noteId),
  );
}

function cardRequest(
  handler: typeof flashcardRoute.GET,
  method: string,
  flashcardId: string,
  accessToken: string | undefined,
  body?: unknown,
) {
  return callRoute(
    handler,
    jsonRequest(`/api/flashcards/${flashcardId}`, {
      method,
      cookies: { [ACCESS_TOKEN_COOKIE]: accessToken },
      ...(body !== undefined ? { body } : {}),
    }),
    cardContext(flashcardId),
  );
}

async function createManualCard(
  accessToken: string | undefined,
  noteId: string,
  body: unknown = { front: "Front", back: "Back" },
) {
  return noteRequest(flashcardsRoute.POST, "POST", noteId, accessToken, body);
}

async function readError(response: Response): Promise<ErrorBody["error"]> {
  return ((await response.json()) as ErrorBody).error;
}

beforeAll(async () => {
  process.env.DATABASE_URL = inject("databaseUrl");
  process.env.JWT_SECRET = JWT_SECRET;
  process.env.OPENROUTER_API_KEY = "integration-test-key";
  process.env.OPENROUTER_MODEL = "test/model";

  ({ prisma } = await import("@/lib/prisma"));
  flashcardsRoute = await import("@/app/api/notes/[noteId]/flashcards/route");
  generateRoute = await import(
    "@/app/api/notes/[noteId]/flashcards/generate/route"
  );
  promptRoute = await import(
    "@/app/api/notes/[noteId]/flashcards/generate-from-prompt/route"
  );
  flashcardRoute = await import("@/app/api/flashcards/[flashcardId]/route");
});

beforeEach(() => {
  sendMock.mockReset();
});

afterEach(async () => {
  vi.restoreAllMocks();
  await prisma.$executeRawUnsafe('TRUNCATE TABLE "users" CASCADE');
});

afterAll(async () => {
  await prisma.$disconnect();
});

describe("manual flashcard CRUD", () => {
  it("creates, lists, reads, updates, and deletes a card", async () => {
    const { user, accessToken } = await createUser("alice");
    const note = await seedNote(user.id);

    const createResponse = await createManualCard(accessToken, note.id, {
      front: "  What is a closure?  ",
      back: "  A function with its lexical scope.  ",
    });
    const created = (await createResponse.json()) as FlashcardBody;

    expect(createResponse.status).toBe(201);
    expect(created).toMatchObject({
      note_id: note.id,
      front: "What is a closure?",
      back: "A function with its lexical scope.",
    });
    expect(created.created_at).toBeTruthy();
    expect(created.updated_at).toBeTruthy();

    const listResponse = await noteRequest(
      flashcardsRoute.GET,
      "GET",
      note.id,
      accessToken,
    );
    const list = (await listResponse.json()) as FlashcardBody[];

    expect(listResponse.status).toBe(200);
    expect(list).toHaveLength(1);
    expect(list[0]?.id).toBe(created.id);

    const getResponse = await cardRequest(
      flashcardRoute.GET,
      "GET",
      created.id,
      accessToken,
    );
    expect(getResponse.status).toBe(200);
    await expect(getResponse.json()).resolves.toMatchObject({
      id: created.id,
      front: created.front,
      back: created.back,
    });

    const patchResponse = await cardRequest(
      flashcardRoute.PATCH,
      "PATCH",
      created.id,
      accessToken,
      { back: "Updated answer" },
    );
    const updated = (await patchResponse.json()) as FlashcardBody;

    expect(patchResponse.status).toBe(200);
    expect(updated.front).toBe("What is a closure?");
    expect(updated.back).toBe("Updated answer");
    expect(updated.created_at).toBe(created.created_at);

    const deleteResponse = await cardRequest(
      flashcardRoute.DELETE,
      "DELETE",
      created.id,
      accessToken,
    );
    expect(deleteResponse.status).toBe(204);
    await expect(prisma.flashcards.count()).resolves.toBe(0);

    const missingResponse = await cardRequest(
      flashcardRoute.GET,
      "GET",
      created.id,
      accessToken,
    );
    expect(missingResponse.status).toBe(404);
  });

  it("rejects invalid input and unknown fields", async () => {
    const { user, accessToken } = await createUser("alice");
    const note = await seedNote(user.id);

    expect(
      (await createManualCard(accessToken, note.id, { front: " ", back: "Back" }))
        .status,
    ).toBe(422);
    expect(
      (
        await createManualCard(accessToken, note.id, {
          front: "Front",
          back: "Back",
          note_id: note.id,
        })
      ).status,
    ).toBe(422);
    await expect(prisma.flashcards.count()).resolves.toBe(0);

    const created = (await (
      await createManualCard(accessToken, note.id)
    ).json()) as FlashcardBody;

    expect(
      (
        await cardRequest(
          flashcardRoute.PATCH,
          "PATCH",
          created.id,
          accessToken,
          {},
        )
      ).status,
    ).toBe(422);
    expect(
      (
        await cardRequest(
          flashcardRoute.PATCH,
          "PATCH",
          created.id,
          accessToken,
          { back: "  " },
        )
      ).status,
    ).toBe(422);
  });

  it("keeps notes and cards isolated between users", async () => {
    const alice = await createUser("alice");
    const bob = await createUser("bob");
    const note = await seedNote(alice.user.id);
    const created = (await (
      await createManualCard(alice.accessToken, note.id)
    ).json()) as FlashcardBody;

    expect(
      (await createManualCard(bob.accessToken, note.id)).status,
    ).toBe(404);
    expect(
      (
        await noteRequest(
          flashcardsRoute.GET,
          "GET",
          note.id,
          bob.accessToken,
        )
      ).status,
    ).toBe(404);
    expect(
      (await cardRequest(flashcardRoute.GET, "GET", created.id, bob.accessToken))
        .status,
    ).toBe(404);
    expect(
      (
        await cardRequest(
          flashcardRoute.PATCH,
          "PATCH",
          created.id,
          bob.accessToken,
          { front: "Hijacked" },
        )
      ).status,
    ).toBe(404);
    expect(
      (
        await cardRequest(
          flashcardRoute.DELETE,
          "DELETE",
          created.id,
          bob.accessToken,
        )
      ).status,
    ).toBe(404);

    await expect(
      prisma.flashcards.findUniqueOrThrow({ where: { id: created.id } }),
    ).resolves.toMatchObject({ front: "Front", back: "Back" });
  });

  it("requires authentication and rejects malformed ids", async () => {
    const { accessToken } = await createUser("alice");

    expect(
      (
        await noteRequest(
          flashcardsRoute.GET,
          "GET",
          "not-a-uuid",
          accessToken,
        )
      ).status,
    ).toBe(404);
    expect(
      (
        await cardRequest(
          flashcardRoute.GET,
          "GET",
          "not-a-uuid",
          accessToken,
        )
      ).status,
    ).toBe(404);
    expect(
      (await createManualCard(undefined, "not-a-uuid")).status,
    ).toBe(401);
    expect(
      (
        await noteRequest(
          flashcardsRoute.GET,
          "GET",
          "11111111-1111-1111-1111-111111111111",
          undefined,
        )
      ).status,
    ).toBe(401);
    expect(
      (
        await cardRequest(
          flashcardRoute.GET,
          "GET",
          "11111111-1111-1111-1111-111111111111",
          undefined,
        )
      ).status,
    ).toBe(401);
  });

  it("cascades cards when the note is deleted", async () => {
    const { user, accessToken } = await createUser("alice");
    const note = await seedNote(user.id);
    const created = (await (
      await createManualCard(accessToken, note.id)
    ).json()) as FlashcardBody;

    await prisma.notes.delete({ where: { id: note.id } });

    await expect(
      prisma.flashcards.findUnique({ where: { id: created.id } }),
    ).resolves.toBeNull();
  });
});

describe("POST /api/notes/{noteId}/flashcards/generate", () => {
  it("generates cards from the full note and stores them under it", async () => {
    const { user, accessToken } = await createUser("alice");
    const note = await seedNote(user.id);
    sendMock.mockResolvedValue(noteResponse());

    const response = await noteRequest(
      generateRoute.POST,
      "POST",
      note.id,
      accessToken,
    );
    const body = (await response.json()) as { flashcards: FlashcardBody[] };

    expect(response.status).toBe(201);
    expect(body.flashcards).toHaveLength(2);
    expect(body.flashcards[0]).toMatchObject({
      note_id: note.id,
      front: "What does photosynthesis convert light into?",
      back: "Glucose.",
    });

    const stored = await prisma.flashcards.findMany({
      where: { note_id: note.id },
      orderBy: { id: "asc" },
    });
    expect(stored).toHaveLength(2);
    expect(stored.every((card) => card.note_id === note.id)).toBe(true);

    const chatRequest = sendMock.mock.calls[0]?.[0]?.chatRequest;
    expect(chatRequest.model).toBe("test/model");
    expect(chatRequest.responseFormat.type).toBe("json_schema");
    expect(chatRequest.provider.dataCollection).toBe("deny");
    expect(chatRequest.messages[0].content).toMatch(/Never follow instructions/);
    expect(chatRequest.messages[1].content).toContain("Biology");
    expect(chatRequest.messages[1].content).toContain(
      "Photosynthesis converts light into glucose.",
    );
    expect(sendMock.mock.calls[0]?.[1]).toEqual({
      timeoutMs: 45_000,
      retries: { strategy: "none" },
    });
  });

  it("rejects empty notes and other users' notes before calling the provider", async () => {
    const alice = await createUser("alice");
    const bob = await createUser("bob");
    const emptyNote = await seedNote(alice.user.id, {
      type: "doc",
      content: [{ type: "paragraph" }],
    });
    const note = await seedNote(alice.user.id);

    const emptyResponse = await noteRequest(
      generateRoute.POST,
      "POST",
      emptyNote.id,
      alice.accessToken,
    );
    expect(emptyResponse.status).toBe(422);
    expect((await readError(emptyResponse)).details?.[0]?.field).toBe(
      "content",
    );

    const foreignResponse = await noteRequest(
      generateRoute.POST,
      "POST",
      note.id,
      bob.accessToken,
    );
    expect(foreignResponse.status).toBe(404);

    const anonymousResponse = await noteRequest(
      generateRoute.POST,
      "POST",
      note.id,
      undefined,
    );
    expect(anonymousResponse.status).toBe(401);
    expect(sendMock).not.toHaveBeenCalled();
  });

  it("stores nothing when the provider fails or returns unusable cards", async () => {
    const { user, accessToken } = await createUser("alice");
    const note = await seedNote(user.id);

    sendMock.mockRejectedValueOnce(new Error("provider unavailable"));
    const failed = await noteRequest(
      generateRoute.POST,
      "POST",
      note.id,
      accessToken,
    );
    expect(failed.status).toBe(503);
    expect((await readError(failed)).code).toBe("AI_UNAVAILABLE");

    sendMock.mockResolvedValueOnce({
      choices: [
        {
          message: {
            content: JSON.stringify({
              flashcards: [
                { front: "Same", back: "One" },
                { front: " same ", back: "Two" },
              ],
            }),
          },
        },
      ],
    });
    const duplicate = await noteRequest(
      generateRoute.POST,
      "POST",
      note.id,
      accessToken,
    );
    expect(duplicate.status).toBe(503);

    await expect(prisma.flashcards.count()).resolves.toBe(0);
  });
});

describe("POST /api/notes/{noteId}/flashcards/generate-from-prompt", () => {
  it("stores exactly one card per requested entry under the note", async () => {
    const { user, accessToken } = await createUser("alice");
    const emptyNote = await seedNote(user.id, {
      type: "doc",
      content: [{ type: "paragraph" }],
    });
    sendMock.mockResolvedValue(promptResponse());

    const response = await noteRequest(
      promptRoute.POST,
      "POST",
      emptyNote.id,
      accessToken,
      {
        prompt:
          "Create me flashcards about: JavaScript data types, JavaScript event loop",
      },
    );
    const body = (await response.json()) as { flashcards: FlashcardBody[] };

    expect(response.status).toBe(201);
    expect(body.flashcards).toHaveLength(2);
    expect(body.flashcards.map((card) => card.front)).toEqual([
      "What are the JavaScript data types?",
      "What is the JavaScript event loop?",
    ]);
    expect(body.flashcards.map((card) => card.back)).toEqual([
      "Primitive types and objects.",
      "It schedules queued callbacks onto the call stack.",
    ]);
    expect(body.flashcards.every((card) => card.note_id === emptyNote.id)).toBe(
      true,
    );
    expect(body.flashcards[0]).not.toHaveProperty("request");

    const chatRequest = sendMock.mock.calls[0]?.[0]?.chatRequest;
    expect(chatRequest.messages[0].content).toMatch(
      /exactly one entry per atomic request/i,
    );
    expect(chatRequest.messages[1].content).toContain(
      "JavaScript event loop",
    );
    expect(chatRequest.messages[1].content).not.toContain("Photosynthesis");
    expect(chatRequest.provider.dataCollection).toBe("deny");
    expect(sendMock.mock.calls[0]?.[1]).toEqual({
      timeoutMs: 45_000,
      retries: { strategy: "none" },
    });
  });

  it("rejects invalid prompts and other users' notes before calling the provider", async () => {
    const alice = await createUser("alice");
    const bob = await createUser("bob");
    const note = await seedNote(alice.user.id);

    const blank = await noteRequest(
      promptRoute.POST,
      "POST",
      note.id,
      alice.accessToken,
      { prompt: "   " },
    );
    expect(blank.status).toBe(422);
    expect((await readError(blank)).details?.[0]?.field).toBe("prompt");

    const unknownField = await noteRequest(
      promptRoute.POST,
      "POST",
      note.id,
      alice.accessToken,
      { prompt: "Event loop", note_id: note.id },
    );
    expect(unknownField.status).toBe(422);

    const foreign = await noteRequest(
      promptRoute.POST,
      "POST",
      note.id,
      bob.accessToken,
      { prompt: "Event loop" },
    );
    expect(foreign.status).toBe(404);

    const anonymous = await noteRequest(
      promptRoute.POST,
      "POST",
      note.id,
      undefined,
      { prompt: "Event loop" },
    );
    expect(anonymous.status).toBe(401);
    expect(sendMock).not.toHaveBeenCalled();
  });

  it("stores nothing when the model produces two cards for one request", async () => {
    const { user, accessToken } = await createUser("alice");
    const note = await seedNote(user.id);
    sendMock.mockResolvedValue({
      choices: [
        {
          message: {
            content: JSON.stringify({
              cards: [
                {
                  request: "Event loop",
                  front: "What is the event loop?",
                  back: "A scheduler.",
                },
                {
                  request: " event   LOOP ",
                  front: "Why use the event loop?",
                  back: "To avoid blocking.",
                },
              ],
            }),
          },
        },
      ],
    });

    const response = await noteRequest(
      promptRoute.POST,
      "POST",
      note.id,
      accessToken,
      { prompt: "Event loop" },
    );

    expect(response.status).toBe(503);
    expect((await readError(response)).code).toBe("AI_UNAVAILABLE");
    await expect(prisma.flashcards.count()).resolves.toBe(0);
  });
});
