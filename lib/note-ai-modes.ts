import type { NoteAiMode } from "@/types/note.types";

export const NOTE_AI_MODE_DETAILS: Record<
  NoteAiMode,
  { label: string; description: string }
> = {
  structure: {
    label: "Simple structure",
    description:
      "Organize with headings, paragraphs, and lists without rewriting your wording.",
  },
  reword: {
    label: "Reword",
    description:
      "Rewrite sentences for clarity and flow while keeping the same meaning.",
  },
  complete: {
    label: "Complete sentences",
    description:
      "Turn fragments and shorthand into complete sentences, inferring connections from the note.",
  },
};
