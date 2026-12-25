import { ApiError, type ErrorDetail } from "@/lib/api/errors";
import {
  isRecord,
  isUuid,
  rejectUnknownFields,
  throwIfInvalid,
} from "@/lib/api/validation";
import {
  QUIZ_DIFFICULTIES,
  QUIZ_MAX_QUESTIONS,
  QUIZ_MIN_QUESTIONS,
  type CreateQuizInput,
  type QuizDifficulty,
} from "@/types/quiz.types";

const QUIZ_FIELDS = ["questionCount", "difficulty"] as const;
const DIFFICULTY_MESSAGE = `Must be one of: ${QUIZ_DIFFICULTIES.join(", ")}`;

export function validateCreateQuizInput(body: unknown): CreateQuizInput {
  const details: ErrorDetail[] = [];

  if (!isRecord(body)) {
    throw ApiError.validation([
      { message: "Request body must be a JSON object" },
    ]);
  }

  rejectUnknownFields(body, QUIZ_FIELDS, details);

  const rawCount = body.questionCount;
  let questionCount = 0;

  if (
    typeof rawCount !== "number" ||
    !Number.isInteger(rawCount) ||
    rawCount < QUIZ_MIN_QUESTIONS ||
    rawCount > QUIZ_MAX_QUESTIONS
  ) {
    details.push({
      field: "questionCount",
      message: `Must be an integer between ${QUIZ_MIN_QUESTIONS} and ${QUIZ_MAX_QUESTIONS}`,
    });
  } else {
    questionCount = rawCount;
  }

  const rawDifficulty = body.difficulty;
  let difficulty: QuizDifficulty = "medium";

  if (typeof rawDifficulty !== "string") {
    details.push({ field: "difficulty", message: "Must be a string" });
  } else if (
    !QUIZ_DIFFICULTIES.includes(rawDifficulty as QuizDifficulty)
  ) {
    details.push({ field: "difficulty", message: DIFFICULTY_MESSAGE });
  } else {
    difficulty = rawDifficulty as QuizDifficulty;
  }

  throwIfInvalid(details);

  return { questionCount, difficulty };
}

export function validateQuizId(quizId: string): string {
  if (!isUuid(quizId)) {
    throw ApiError.notFound("Quiz not found");
  }

  return quizId;
}
