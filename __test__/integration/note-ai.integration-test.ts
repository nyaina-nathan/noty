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

interface NoteRegenerationBody {
  content: NoteDocument;
}

const JWT_SECRET = "integration-test-jwt-secret-0123456789abcdef";
const MISSING_NOTE_ID = "11111111-1111-1111-1111-111111111111";

const originalContent: NoteDocument = {
  type: "doc",
  content: [
    {
      type: "paragraph",
      content: [{ type: "text", text: "milk and eggs" }],
    },
  ],
};

let prisma: PrismaClient;
let route: typeof import("@/app/api/notes/[noteId]/ai-regenerate/route");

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

async function seedNote(userId: string, content: NoteDocument) {
  return prisma.notes.create({
    data: {
      user_id: userId,
      title: "Shopping",
      content_json: content as unknown as Prisma.InputJsonValue,
      content_text: noteDocumentToText(content),
    },
  });
}

function regenerateRequest(
  accessToken: string | undefined,
  noteId: string,
  body: unknown = { mode: "structure" },
) {
  return callRoute(
    route.POST,
    jsonRequest(`/api/notes/${noteId}/ai-regenerate`, {
      method: "POST",
      cookies: { [ACCESS_TOKEN_COOKIE]: accessToken },
      body,
    }),
    { params: Promise.resolve({ noteId }) },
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
  route = await import(
    "@/app/api/notes/[noteId]/ai-regenerate/route"
  );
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

describe("POST /api/notes/{noteId}/ai-regenerate", () => {
  it("rejects a request without authentication before calling the provider", async () => {
    const response = await regenerateRequest(undefined, MISSING_NOTE_ID);

    expect(response.status).toBe(401);
    expect(await readError(response)).toMatchObject({ code: "UNAUTHORIZED" });
    expect(sendMock).not.toHaveBeenCalled();
  });

  it("returns 404 for a note owned by another user", async () => {
    const alice = await createUser("alice");
    const bob = await createUser("bob");
    const note = await seedNote(alice.user.id, originalContent);

    const response = await regenerateRequest(bob.accessToken, note.id);

    expect(response.status).toBe(404);
    expect(await readError(response)).toMatchObject({ code: "NOT_FOUND" });
    expect(sendMock).not.toHaveBeenCalled();
  });

  it("rejects an unknown mode before calling the provider", async () => {
    const alice = await createUser("alice");
    const note = await seedNote(alice.user.id, originalContent);

    const response = await regenerateRequest(alice.accessToken, note.id, {
      mode: "summarize",
    });

    expect(response.status).toBe(422);
    expect(await readError(response)).toMatchObject({
      code: "VALIDATION_ERROR",
    });
    expect(sendMock).not.toHaveBeenCalled();
  });

  it("rejects an empty note before calling the provider", async () => {
    const alice = await createUser("alice");
    const note = await seedNote(alice.user.id, {
      type: "doc",
      content: [{ type: "paragraph" }],
    });

    const response = await regenerateRequest(alice.accessToken, note.id);

    expect(response.status).toBe(422);
    expect(await readError(response)).toMatchObject({
      code: "VALIDATION_ERROR",
    });
    expect(sendMock).not.toHaveBeenCalled();
  });

  it("returns a proposal without persisting it", async () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    const alice = await createUser("alice");
    const note = await seedNote(alice.user.id, originalContent);

    sendMock.mockResolvedValue({
      choices: [
        {
          message: {
            content: JSON.stringify({
              blocks: [
                {
                  type: "paragraph",
                  spans: [{ text: "Milk and eggs", style: "plain" }],
                },
              ],
            }),
          },
        },
      ],
    });

    const response = await regenerateRequest(alice.accessToken, note.id);

    expect(response.status).toBe(200);
    expect(
      ((await response.json()) as NoteRegenerationBody).content,
    ).toEqual({
      type: "doc",
      content: [
        {
          type: "paragraph",
          content: [{ type: "text", text: "Milk and eggs" }],
        },
      ],
    });

    const stored = await prisma.notes.findUniqueOrThrow({
      where: { id: note.id },
    });
    expect(stored.content_json).toMatchObject(originalContent);
  });

  it("returns 503 without changing the note when the provider fails", async () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    const alice = await createUser("alice");
    const note = await seedNote(alice.user.id, originalContent);
    sendMock.mockRejectedValue(new Error("provider unavailable"));

    const response = await regenerateRequest(alice.accessToken, note.id);

    expect(response.status).toBe(503);
    expect(await readError(response)).toMatchObject({
      code: "AI_UNAVAILABLE",
    });

    const stored = await prisma.notes.findUniqueOrThrow({
      where: { id: note.id },
    });
    expect(stored.content_json).toMatchObject(originalContent);
  });
});
