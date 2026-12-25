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
  error: { code: string; message: string };
}

interface QuizBody {
  id: string;
  note_id: string;
  question_count: number;
  difficulty: string;
  questions: Array<{
    question: string;
    answer: string;
    keyPoints: string[];
  }>;
}

const JWT_SECRET = "integration-test-jwt-secret-0123456789abcdef";
const NOTE_ID = "11111111-1111-1111-1111-111111111111";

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

function generatedResponse(count: number) {
  return {
    choices: [
      {
        message: {
          content: JSON.stringify({
            coreIdeas: ["Photosynthesis converts light into glucose"],
            questions: Array.from({ length: count }, (_, index) => ({
              question: `Question ${index + 1} about photosynthesis?`,
              answer: "Light is converted into glucose.",
              keyPoints: ["Uses light", "Produces glucose"],
            })),
          }),
        },
      },
    ],
  };
}

let prisma: PrismaClient;
let quizzesRoute: typeof import("@/app/api/notes/[noteId]/quizzes/route");
let quizRoute: typeof import("@/app/api/quizzes/[quizId]/route");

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

async function seedNote(userId: string, content: NoteDocument = noteContent) {
  return prisma.notes.create({
    data: {
      user_id: userId,
      title: "Biology",
      content_json: content as unknown as Prisma.InputJsonValue,
      content_text: noteDocumentToText(content),
    },
  });
}

function createRequest(
  accessToken: string | undefined,
  noteId: string,
  body: unknown = { questionCount: 2, difficulty: "medium" },
) {
  return callRoute(
    quizzesRoute.POST,
    jsonRequest(`/api/notes/${noteId}/quizzes`, {
      method: "POST",
      cookies: { [ACCESS_TOKEN_COOKIE]: accessToken },
      body,
    }),
    { params: Promise.resolve({ noteId }) },
  );
}

function listRequest(accessToken: string | undefined, noteId: string) {
  return callRoute(
    quizzesRoute.GET,
    jsonRequest(`/api/notes/${noteId}/quizzes`, {
      method: "GET",
      cookies: { [ACCESS_TOKEN_COOKIE]: accessToken },
    }),
    { params: Promise.resolve({ noteId }) },
  );
}

function getRequest(accessToken: string | undefined, quizId: string) {
  return callRoute(
    quizRoute.GET,
    jsonRequest(`/api/quizzes/${quizId}`, {
      method: "GET",
      cookies: { [ACCESS_TOKEN_COOKIE]: accessToken },
    }),
    { params: Promise.resolve({ quizId }) },
  );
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
  quizzesRoute = await import("@/app/api/notes/[noteId]/quizzes/route");
  quizRoute = await import("@/app/api/quizzes/[quizId]/route");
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

describe("POST /api/notes/{noteId}/quizzes", () => {
  it("rejects a request without authentication before calling the provider", async () => {
    const { user } = await createUser("alice");
    const note = await seedNote(user.id);

    const response = await createRequest(undefined, note.id);

    expect(response.status).toBe(401);
    expect(sendMock).not.toHaveBeenCalled();
  });

  it("generates a quiz, stores it, and returns it", async () => {
    const { user, accessToken } = await createUser("alice");
    const note = await seedNote(user.id);
    sendMock.mockResolvedValue(generatedResponse(2));

    const response = await createRequest(accessToken, note.id);
    const body = (await response.json()) as QuizBody;

    expect(response.status).toBe(201);
    expect(body).toMatchObject({
      note_id: note.id,
      question_count: 2,
      difficulty: "medium",
    });
    expect(body.questions).toHaveLength(2);
    expect(body.questions[0]).toEqual({
      question: "Question 1 about photosynthesis?",
      answer: "Light is converted into glucose.",
      keyPoints: ["Uses light", "Produces glucose"],
    });

    const stored = await prisma.quizzes.findUnique({ where: { id: body.id } });
    expect(stored?.note_id).toBe(note.id);
    expect(stored?.question_count).toBe(2);
    expect(stored?.difficulty).toBe("medium");

    const chatRequest = sendMock.mock.calls[0]?.[0]?.chatRequest;
    expect(chatRequest.messages[0].content).toMatch(/Difficulty: medium/);
    expect(chatRequest.messages[0].content).toContain("exactly 2 questions");
    expect(chatRequest.responseFormat.type).toBe("json_schema");
  });

  it("rejects an invalid number of questions before calling the provider", async () => {
    const { user, accessToken } = await createUser("alice");
    const note = await seedNote(user.id);

    const response = await createRequest(accessToken, note.id, {
      questionCount: 16,
      difficulty: "medium",
    });

    expect(response.status).toBe(422);
    expect((await readError(response)).code).toBe("VALIDATION_ERROR");
    expect(sendMock).not.toHaveBeenCalled();
  });

  it("rejects an empty note before calling the provider", async () => {
    const { user, accessToken } = await createUser("alice");
    const note = await seedNote(user.id, {
      type: "doc",
      content: [{ type: "paragraph" }],
    });

    const response = await createRequest(accessToken, note.id);

    expect(response.status).toBe(422);
    expect(sendMock).not.toHaveBeenCalled();
  });

  it("returns a 404 for another user's note without calling the provider", async () => {
    const alice = await createUser("alice");
    const bob = await createUser("bob");
    const note = await seedNote(alice.user.id);

    const response = await createRequest(bob.accessToken, note.id);

    expect(response.status).toBe(404);
    expect(sendMock).not.toHaveBeenCalled();
  });

  it("returns a 503 and stores nothing when the provider fails", async () => {
    const { user, accessToken } = await createUser("alice");
    const note = await seedNote(user.id);
    sendMock.mockRejectedValue(new Error("provider unavailable"));

    const response = await createRequest(accessToken, note.id);

    expect(response.status).toBe(503);
    expect((await readError(response)).code).toBe("AI_UNAVAILABLE");
    await expect(prisma.quizzes.count()).resolves.toBe(0);
  });

  it("returns a 503 and stores nothing when the model returns the wrong count", async () => {
    const { user, accessToken } = await createUser("alice");
    const note = await seedNote(user.id);
    sendMock.mockResolvedValue(generatedResponse(1));

    const response = await createRequest(accessToken, note.id);

    expect(response.status).toBe(503);
    await expect(prisma.quizzes.count()).resolves.toBe(0);
  });
});

describe("GET /api/notes/{noteId}/quizzes and /api/quizzes/{quizId}", () => {
  it("lists quiz summaries and returns the full quiz for its owner", async () => {
    const { user, accessToken } = await createUser("alice");
    const note = await seedNote(user.id);
    sendMock.mockResolvedValue(generatedResponse(2));
    const created = (await (await createRequest(accessToken, note.id)).json()) as QuizBody;

    const listResponse = await listRequest(accessToken, note.id);
    const list = (await listResponse.json()) as Array<Record<string, unknown>>;

    expect(listResponse.status).toBe(200);
    expect(list).toHaveLength(1);
    expect(list[0]).toMatchObject({
      id: created.id,
      note_id: note.id,
      question_count: 2,
      difficulty: "medium",
    });
    expect(list[0]).not.toHaveProperty("questions");

    const getResponse = await getRequest(accessToken, created.id);
    expect(getResponse.status).toBe(200);
    await expect(getResponse.json()).resolves.toMatchObject({
      id: created.id,
      questions: created.questions,
    });
  });

  it("does not expose another user's quizzes", async () => {
    const alice = await createUser("alice");
    const bob = await createUser("bob");
    const note = await seedNote(alice.user.id);
    sendMock.mockResolvedValue(generatedResponse(2));
    const created = (await (
      await createRequest(alice.accessToken, note.id)
    ).json()) as QuizBody;

    const getResponse = await getRequest(bob.accessToken, created.id);
    expect(getResponse.status).toBe(404);

    const listResponse = await listRequest(bob.accessToken, note.id);
    expect(listResponse.status).toBe(404);
  });

  it("requires authentication and rejects malformed ids", async () => {
    const { accessToken } = await createUser("alice");

    expect((await listRequest(undefined, NOTE_ID)).status).toBe(401);
    expect((await getRequest(undefined, NOTE_ID)).status).toBe(401);
    expect((await getRequest(accessToken, "not-a-uuid")).status).toBe(404);
  });
});

describe("note deletion", () => {
  it("cascades quizzes when the note is deleted", async () => {
    const { user, accessToken } = await createUser("alice");
    const note = await seedNote(user.id);
    sendMock.mockResolvedValue(generatedResponse(2));
    const created = (await (await createRequest(accessToken, note.id)).json()) as QuizBody;

    await prisma.notes.delete({ where: { id: note.id } });

    await expect(
      prisma.quizzes.findUnique({ where: { id: created.id } }),
    ).resolves.toBeNull();
  });
});
