import type { Prisma } from "@/prisma/generated/client";
import { ApiError } from "@/lib/api/errors";
import { FlashcardOutputError } from "@/lib/ai/flashcard-generation";
import { noteDocumentToAiSource } from "@/lib/ai/note-serialization";
import {
  FlashcardGenerationError,
  generateFlashcardsFromNote as requestNoteFlashcards,
  generateFlashcardsFromPrompt as requestPromptFlashcards,
} from "@/lib/ai/openrouter";
import { prisma } from "@/lib/prisma";
import { getAuthenticatedUserId } from "@/services/auth.services";
import { getNote } from "@/services/note.services";
import {
  FLASHCARD_MAX_SOURCE_CHARS,
  type CreateFlashcardInput,
  type Flashcard,
  type FlashcardContent,
  type UpdateFlashcardInput,
} from "@/types/flashcard.types";
import {
  validateCreateFlashcardInput,
  validateFlashcardId,
  validateGenerateFlashcardsFromPromptInput,
  validateUpdateFlashcardInput,
} from "@/validators/flashcard.validators";

const FLASHCARD_NOT_FOUND = "Flashcard not found";
const EMPTY_NOTE_MESSAGE =
  "Write something in the note before creating flashcards";
const TOO_LONG_MESSAGE = `This note is too long to build flashcards from. Use ${FLASHCARD_MAX_SOURCE_CHARS.toLocaleString("en-US")} characters or fewer.`;
const UNAVAILABLE_MESSAGE =
  "Flashcard generation is temporarily unavailable. Please try again later.";

const FLASHCARD_SELECT = {
  id: true,
  note_id: true,
  front: true,
  back: true,
  created_at: true,
  updated_at: true,
} as const satisfies Prisma.flashcardsSelect;

function generationUnavailable(error: unknown): never {
  if (
    error instanceof FlashcardGenerationError ||
    error instanceof FlashcardOutputError
  ) {
    console.error(
      "[flashcards] generation failed:",
      error instanceof FlashcardGenerationError ? error.reason : error.name,
    );
  }

  throw new ApiError("AI_UNAVAILABLE", UNAVAILABLE_MESSAGE);
}

async function saveGeneratedCards(
  noteId: string,
  cards: FlashcardContent[],
): Promise<Flashcard[]> {
  return prisma.$transaction(
    cards.map((card) =>
      prisma.flashcards.create({
        data: {
          note_id: noteId,
          front: card.front,
          back: card.back,
        },
        select: FLASHCARD_SELECT,
      }),
    ),
  );
}

export async function listFlashcardsForNote(
  accessToken: string | undefined,
  noteId: string,
): Promise<Flashcard[]> {
  const note = await getNote(accessToken, noteId);

  return prisma.flashcards.findMany({
    where: { note_id: note.id },
    select: FLASHCARD_SELECT,
    orderBy: [{ created_at: "desc" }, { id: "asc" }],
  });
}

export async function createFlashcard(
  accessToken: string | undefined,
  noteId: string,
  body: unknown,
): Promise<Flashcard> {
  const note = await getNote(accessToken, noteId);
  const input: CreateFlashcardInput = validateCreateFlashcardInput(body);

  return prisma.flashcards.create({
    data: {
      note_id: note.id,
      front: input.front,
      back: input.back,
    },
    select: FLASHCARD_SELECT,
  });
}

export async function getFlashcard(
  accessToken: string | undefined,
  flashcardId: string,
): Promise<Flashcard> {
  const userId = await getAuthenticatedUserId(accessToken);
  const id = validateFlashcardId(flashcardId);

  const flashcard = await prisma.flashcards.findFirst({
    where: { id, notes: { user_id: userId } },
    select: FLASHCARD_SELECT,
  });

  if (!flashcard) {
    throw ApiError.notFound(FLASHCARD_NOT_FOUND);
  }

  return flashcard;
}

export async function updateFlashcard(
  accessToken: string | undefined,
  flashcardId: string,
  body: unknown,
): Promise<Flashcard> {
  const userId = await getAuthenticatedUserId(accessToken);
  const id = validateFlashcardId(flashcardId);
  const input: UpdateFlashcardInput = validateUpdateFlashcardInput(body);

  const data: Prisma.flashcardsUpdateManyMutationInput = {
    updated_at: new Date(),
  };

  if (input.front !== undefined) {
    data.front = input.front;
  }

  if (input.back !== undefined) {
    data.back = input.back;
  }

  const updated = await prisma.flashcards.updateMany({
    where: { id, notes: { user_id: userId } },
    data,
  });

  if (updated.count === 0) {
    throw ApiError.notFound(FLASHCARD_NOT_FOUND);
  }

  const flashcard = await prisma.flashcards.findFirst({
    where: { id, notes: { user_id: userId } },
    select: FLASHCARD_SELECT,
  });

  if (!flashcard) {
    throw ApiError.notFound(FLASHCARD_NOT_FOUND);
  }

  return flashcard;
}

export async function deleteFlashcard(
  accessToken: string | undefined,
  flashcardId: string,
): Promise<void> {
  const userId = await getAuthenticatedUserId(accessToken);
  const id = validateFlashcardId(flashcardId);

  const deleted = await prisma.flashcards.deleteMany({
    where: { id, notes: { user_id: userId } },
  });

  if (deleted.count === 0) {
    throw ApiError.notFound(FLASHCARD_NOT_FOUND);
  }
}

export async function generateFlashcardsFromNote(
  accessToken: string | undefined,
  noteId: string,
): Promise<Flashcard[]> {
  const note = await getNote(accessToken, noteId);
  const source = noteDocumentToAiSource(note.content).trim();

  if (source.length === 0) {
    throw ApiError.validation([
      { field: "content", message: EMPTY_NOTE_MESSAGE },
    ]);
  }

  if (source.length > FLASHCARD_MAX_SOURCE_CHARS) {
    throw ApiError.validation([
      { field: "content", message: TOO_LONG_MESSAGE },
    ]);
  }

  let cards: FlashcardContent[];

  try {
    cards = await requestNoteFlashcards({ title: note.title, source });
  } catch (error) {
    generationUnavailable(error);
  }

  return saveGeneratedCards(note.id, cards);
}

export async function generateFlashcardsFromPrompt(
  accessToken: string | undefined,
  noteId: string,
  body: unknown,
): Promise<Flashcard[]> {
  const note = await getNote(accessToken, noteId);
  const input = validateGenerateFlashcardsFromPromptInput(body);

  let cards: FlashcardContent[];

  try {
    cards = await requestPromptFlashcards({ prompt: input.prompt });
  } catch (error) {
    generationUnavailable(error);
  }

  return saveGeneratedCards(note.id, cards);
}
