export const FLASHCARD_FRONT_MAX_LENGTH = 500;
export const FLASHCARD_BACK_MAX_LENGTH = 2_000;
export const FLASHCARD_PROMPT_MAX_LENGTH = 2_000;
export const FLASHCARD_MAX_GENERATED = 20;
export const FLASHCARD_MAX_SOURCE_CHARS = 20_000;

export interface Flashcard {
  id: string;
  note_id: string;
  front: string;
  back: string;
  created_at: Date;
  updated_at: Date;
}

export interface CreateFlashcardInput {
  front: string;
  back: string;
}

export interface UpdateFlashcardInput {
  front?: string;
  back?: string;
}

export interface GenerateFlashcardsFromPromptInput {
  prompt: string;
}

export interface FlashcardContent {
  front: string;
  back: string;
}
