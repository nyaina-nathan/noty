import { OpenRouter } from "@openrouter/sdk";
import {
  GENERATED_NOTE_JSON_SCHEMA,
  NoteOutputError,
  buildNoteRegenerationMessages,
  generatedNoteToDocument,
} from "./note-regeneration";
import {
  GENERATED_QUIZ_JSON_SCHEMA,
  QuizOutputError,
  buildQuizGenerationMessages,
  generatedQuizToQuestions,
} from "./quiz-generation";
import {
  GENERATED_NOTE_FLASHCARDS_JSON_SCHEMA,
  GENERATED_PROMPT_FLASHCARDS_JSON_SCHEMA,
  buildNoteFlashcardMessages,
  buildPromptFlashcardMessages,
  generatedNoteFlashcardsToCards,
  generatedPromptFlashcardsToCards,
} from "./flashcard-generation";
import type { FlashcardContent } from "@/types/flashcard.types";
import type { NoteAiMode, NoteDocument } from "@/types/note.types";
import type { QuizDifficulty, QuizQuestion } from "@/types/quiz.types";

export const NOTE_AI_TIMEOUT_MS = 45_000;
const MAX_COMPLETION_TOKENS = 8_000;

export type NoteGenerationFailure =
  | "not_configured"
  | "provider_error"
  | "empty_response"
  | "unreadable_response";

export class NoteGenerationError extends Error {
  readonly reason: NoteGenerationFailure;

  constructor(reason: NoteGenerationFailure, options?: { cause?: unknown }) {
    super(`Note generation failed: ${reason}`, options);
    this.name = "NoteGenerationError";
    this.reason = reason;
  }
}

export type QuizGenerationFailure = NoteGenerationFailure;

export class QuizGenerationError extends Error {
  readonly reason: QuizGenerationFailure;

  constructor(reason: QuizGenerationFailure, options?: { cause?: unknown }) {
    super(`Quiz generation failed: ${reason}`, options);
    this.name = "QuizGenerationError";
    this.reason = reason;
  }
}

export type FlashcardGenerationFailure = NoteGenerationFailure;

export class FlashcardGenerationError extends Error {
  readonly reason: FlashcardGenerationFailure;

  constructor(
    reason: FlashcardGenerationFailure,
    options?: { cause?: unknown },
  ) {
    super(`Flashcard generation failed: ${reason}`, options);
    this.name = "FlashcardGenerationError";
    this.reason = reason;
  }
}

function readConfig(errorFactory: (reason: "not_configured") => Error): {
  apiKey: string;
  model: string;
} {
  const apiKey = process.env.OPENROUTER_API_KEY?.trim();
  const model = process.env.OPENROUTER_MODEL?.trim();

  if (!apiKey || !model) {
    throw errorFactory("not_configured");
  }

  return { apiKey, model };
}

function readMessageContent(content: unknown): string {
  if (typeof content === "string") {
    return content;
  }

  if (Array.isArray(content)) {
    return content
      .map((part) =>
        part &&
        typeof part === "object" &&
        "type" in part &&
        part.type === "text" &&
        "text" in part &&
        typeof part.text === "string"
          ? part.text
          : "",
      )
      .join("");
  }

  return "";
}

/**
 * Sends one note to the configured OpenRouter model and converts its semantic
 * response into a note document. There are deliberately no model fallbacks or
 * SDK retries: a failed call never silently runs up additional charges.
 */
export async function generateStructuredNote(input: {
  title: string;
  source: string;
  mode: NoteAiMode;
}): Promise<NoteDocument> {
  const { apiKey, model } = readConfig(
    (reason) => new NoteGenerationError(reason),
  );
  const client = new OpenRouter({ apiKey });
  let result;

  try {
    result = await client.chat.send(
      {
        chatRequest: {
          model,
          messages: buildNoteRegenerationMessages(input),
          temperature: 0.2,
          maxCompletionTokens: MAX_COMPLETION_TOKENS,
          responseFormat: {
            type: "json_schema",
            jsonSchema: {
              name: "note_regeneration",
              description:
                "A structured rewrite of the supplied note using only semantic blocks.",
              schema: GENERATED_NOTE_JSON_SCHEMA,
              strict: true,
            },
          },
          provider: {
            dataCollection: "deny",
          },
          stream: false,
        },
      },
      {
        timeoutMs: NOTE_AI_TIMEOUT_MS,
        retries: { strategy: "none" },
      },
    );
  } catch (error) {
    throw new NoteGenerationError("provider_error", { cause: error });
  }

  const choice = result.choices[0];

  if (!choice) {
    throw new NoteGenerationError("empty_response");
  }

  const content = readMessageContent(choice.message.content);

  if (choice.message.refusal || content.trim().length === 0) {
    throw new NoteGenerationError("empty_response");
  }

  let parsed: unknown;

  try {
    parsed = JSON.parse(content);
  } catch (error) {
    throw new NoteGenerationError("unreadable_response", { cause: error });
  }

  try {
    return generatedNoteToDocument(parsed);
  } catch (error) {
    if (error instanceof NoteOutputError) {
      throw error;
    }

    throw new NoteGenerationError("unreadable_response", { cause: error });
  }
}

/**
 * Sends one note to the configured OpenRouter model and returns validated
 * open-ended questions with model answers. The model first extracts core
 * ideas and then derives the questions in a single structured call.
 */
export async function generateQuiz(input: {
  title: string;
  source: string;
  questionCount: number;
  difficulty: QuizDifficulty;
}): Promise<{ coreIdeas: string[]; questions: QuizQuestion[] }> {
  const { apiKey, model } = readConfig(
    (reason) => new QuizGenerationError(reason),
  );
  const client = new OpenRouter({ apiKey });
  let result;

  try {
    result = await client.chat.send(
      {
        chatRequest: {
          model,
          messages: buildQuizGenerationMessages(input),
          temperature: 0.3,
          maxCompletionTokens: MAX_COMPLETION_TOKENS,
          responseFormat: {
            type: "json_schema",
            jsonSchema: {
              name: "quiz_generation",
              description:
                "Core ideas and open-ended questions with answers derived only from the supplied note.",
              schema: GENERATED_QUIZ_JSON_SCHEMA,
              strict: true,
            },
          },
          provider: {
            dataCollection: "deny",
          },
          stream: false,
        },
      },
      {
        timeoutMs: NOTE_AI_TIMEOUT_MS,
        retries: { strategy: "none" },
      },
    );
  } catch (error) {
    throw new QuizGenerationError("provider_error", { cause: error });
  }

  const choice = result.choices[0];

  if (!choice) {
    throw new QuizGenerationError("empty_response");
  }

  const content = readMessageContent(choice.message.content);

  if (choice.message.refusal || content.trim().length === 0) {
    throw new QuizGenerationError("empty_response");
  }

  let parsed: unknown;

  try {
    parsed = JSON.parse(content);
  } catch (error) {
    throw new QuizGenerationError("unreadable_response", { cause: error });
  }

  try {
    return generatedQuizToQuestions(parsed, input.questionCount);
  } catch (error) {
    if (error instanceof QuizOutputError) {
      throw error;
    }

    throw new QuizGenerationError("unreadable_response", { cause: error });
  }
}

type GenerationErrorFactory = (
  reason: NoteGenerationFailure,
  options?: { cause?: unknown },
) => Error;

async function generateStructuredCards<T>(input: {
  messages: Array<{ role: "system" | "user"; content: string }>;
  schemaName: string;
  schemaDescription: string;
  schema: Record<string, unknown>;
  createError: GenerationErrorFactory;
  parse: (value: unknown) => T;
}): Promise<T> {
  const { apiKey, model } = readConfig((reason) =>
    input.createError(reason),
  );
  const client = new OpenRouter({ apiKey });
  let result;

  try {
    result = await client.chat.send(
      {
        chatRequest: {
          model,
          messages: input.messages,
          temperature: 0.3,
          maxCompletionTokens: MAX_COMPLETION_TOKENS,
          responseFormat: {
            type: "json_schema",
            jsonSchema: {
              name: input.schemaName,
              description: input.schemaDescription,
              schema: input.schema,
              strict: true,
            },
          },
          provider: {
            dataCollection: "deny",
          },
          stream: false,
        },
      },
      {
        timeoutMs: NOTE_AI_TIMEOUT_MS,
        retries: { strategy: "none" },
      },
    );
  } catch (error) {
    throw input.createError("provider_error", { cause: error });
  }

  const choice = result.choices[0];

  if (!choice) {
    throw input.createError("empty_response");
  }

  const content = readMessageContent(choice.message.content);

  if (choice.message.refusal || content.trim().length === 0) {
    throw input.createError("empty_response");
  }

  let parsed: unknown;

  try {
    parsed = JSON.parse(content);
  } catch (error) {
    throw input.createError("unreadable_response", { cause: error });
  }

  return input.parse(parsed);
}

/**
 * Generates flashcards using only the supplied note. Cards are returned for
 * validation and persistence by the caller; no database write happens here.
 */
export async function generateFlashcardsFromNote(input: {
  title: string;
  source: string;
}): Promise<FlashcardContent[]> {
  return generateStructuredCards({
    messages: buildNoteFlashcardMessages(input),
    schemaName: "note_flashcard_generation",
    schemaDescription:
      "Flashcards whose fronts and backs are derived only from the supplied note.",
    schema: GENERATED_NOTE_FLASHCARDS_JSON_SCHEMA,
    createError: (reason, options) =>
      new FlashcardGenerationError(reason, options),
    parse: generatedNoteFlashcardsToCards,
  });
}

/**
 * Generates exactly one flashcard per atomic request interpreted from the
 * user's prompt. The request labels used for validation are not returned.
 */
export async function generateFlashcardsFromPrompt(input: {
  prompt: string;
}): Promise<FlashcardContent[]> {
  return generateStructuredCards({
    messages: buildPromptFlashcardMessages(input),
    schemaName: "prompt_flashcard_generation",
    schemaDescription:
      "One flashcard for each distinct topic requested by the user, with no extras or duplicates.",
    schema: GENERATED_PROMPT_FLASHCARDS_JSON_SCHEMA,
    createError: (reason, options) =>
      new FlashcardGenerationError(reason, options),
    parse: generatedPromptFlashcardsToCards,
  });
}
