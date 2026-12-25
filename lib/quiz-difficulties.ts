import type { QuizDifficulty } from "@/types/quiz.types";

export const QUIZ_DIFFICULTY_DETAILS: Record<
  QuizDifficulty,
  { label: string; description: string }
> = {
  easy: {
    label: "Easy",
    description: "Direct recall of the main facts and definitions in the note.",
  },
  medium: {
    label: "Medium",
    description: "Explain relationships, causes, and consequences in your own words.",
  },
  hard: {
    label: "Hard",
    description: "Apply, compare, and synthesize several ideas from the note.",
  },
};
