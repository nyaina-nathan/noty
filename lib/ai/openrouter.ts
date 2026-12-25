import { OpenRouter } from "@openrouter/sdk";
import {
  GENERATED_NOTE_JSON_SCHEMA,
  NoteOutputError,
  buildNoteRegenerationMessages,
  generatedNoteToDocument,
} from "./note-regeneration";
import type { NoteAiMode, NoteDocument } from "@/types/note.types";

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

function readConfig(): { apiKey: string; model: string } {
  const apiKey = process.env.OPENROUTER_API_KEY?.trim();
  const model = process.env.OPENROUTER_MODEL?.trim();

  if (!apiKey || !model) {
    throw new NoteGenerationError("not_configured");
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
  const { apiKey, model } = readConfig();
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
