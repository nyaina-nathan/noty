import type { Prisma } from "@/prisma/generated/client";
import { ApiError } from "@/lib/api/errors";
import { QUIZ_MAX_SOURCE_CHARS } from "@/lib/ai/quiz-generation";
import { QuizOutputError } from "@/lib/ai/quiz-generation";
import { noteDocumentToAiSource } from "@/lib/ai/note-serialization";
import { QuizGenerationError, generateQuiz } from "@/lib/ai/openrouter";
import { prisma } from "@/lib/prisma";
import { getAuthenticatedUserId } from "@/services/auth.services";
import { getNote } from "@/services/note.services";
import type {
  CreateQuizInput,
  Quiz,
  QuizDifficulty,
  QuizQuestion,
  QuizSummary,
} from "@/types/quiz.types";
import {
  validateCreateQuizInput,
  validateQuizId,
} from "@/validators/quiz.validators";

const QUIZ_NOT_FOUND = "Quiz not found";
const EMPTY_NOTE_MESSAGE = "Write something in the note before creating a quiz";
const TOO_LONG_MESSAGE = `This note is too long to build a quiz from. Use ${QUIZ_MAX_SOURCE_CHARS.toLocaleString("en-US")} characters or fewer.`;
const UNAVAILABLE_MESSAGE =
  "Quiz generation is temporarily unavailable. Please try again later.";

const QUIZ_SELECT = {
  id: true,
  note_id: true,
  question_count: true,
  difficulty: true,
  questions: true,
  created_at: true,
} as const;

const QUIZ_SUMMARY_SELECT = {
  id: true,
  note_id: true,
  question_count: true,
  difficulty: true,
  created_at: true,
} as const;

type QuizRow = Prisma.quizzesGetPayload<{ select: typeof QUIZ_SELECT }>;

function toQuestions(value: Prisma.JsonValue): QuizQuestion[] {
  return value as unknown as QuizQuestion[];
}

function toQuiz(row: QuizRow): Quiz {
  return {
    id: row.id,
    note_id: row.note_id,
    question_count: row.question_count,
    difficulty: row.difficulty as QuizDifficulty,
    questions: toQuestions(row.questions),
    created_at: row.created_at,
  };
}

export async function listQuizzesForNote(
  accessToken: string | undefined,
  noteId: string,
): Promise<QuizSummary[]> {
  const note = await getNote(accessToken, noteId);

  const quizzes = await prisma.quizzes.findMany({
    where: { note_id: note.id },
    select: QUIZ_SUMMARY_SELECT,
    orderBy: { created_at: "desc" },
  });

  return quizzes.map((quiz) => ({
    ...quiz,
    difficulty: quiz.difficulty as QuizDifficulty,
  }));
}

export async function createQuiz(
  accessToken: string | undefined,
  noteId: string,
  body: unknown,
): Promise<Quiz> {
  const note = await getNote(accessToken, noteId);
  const input: CreateQuizInput = validateCreateQuizInput(body);
  const source = noteDocumentToAiSource(note.content).trim();

  if (source.length === 0) {
    throw ApiError.validation([
      { field: "content", message: EMPTY_NOTE_MESSAGE },
    ]);
  }

  if (source.length > QUIZ_MAX_SOURCE_CHARS) {
    throw ApiError.validation([
      { field: "content", message: TOO_LONG_MESSAGE },
    ]);
  }

  let questions: QuizQuestion[];

  try {
    const generated = await generateQuiz({
      title: note.title,
      source,
      questionCount: input.questionCount,
      difficulty: input.difficulty,
    });

    questions = generated.questions;
  } catch (error) {
    if (
      error instanceof QuizGenerationError ||
      error instanceof QuizOutputError
    ) {
      console.error(
        "[quiz] generation failed:",
        error instanceof QuizGenerationError ? error.reason : error.name,
      );
    }

    throw new ApiError("AI_UNAVAILABLE", UNAVAILABLE_MESSAGE);
  }

  const quiz = await prisma.quizzes.create({
    data: {
      note_id: note.id,
      question_count: input.questionCount,
      difficulty: input.difficulty,
      questions: questions as unknown as Prisma.InputJsonValue,
    },
    select: QUIZ_SELECT,
  });

  return toQuiz(quiz);
}

export async function getQuiz(
  accessToken: string | undefined,
  quizId: string,
): Promise<Quiz> {
  const userId = await getAuthenticatedUserId(accessToken);
  const id = validateQuizId(quizId);

  const quiz = await prisma.quizzes.findFirst({
    where: { id, notes: { user_id: userId } },
    select: QUIZ_SELECT,
  });

  if (!quiz) {
    throw ApiError.notFound(QUIZ_NOT_FOUND);
  }

  return toQuiz(quiz);
}
