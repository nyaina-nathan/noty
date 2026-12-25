export const QUIZ_DIFFICULTIES = ["easy", "medium", "hard"] as const;

export type QuizDifficulty = (typeof QUIZ_DIFFICULTIES)[number];

export const QUIZ_MIN_QUESTIONS = 1;
export const QUIZ_MAX_QUESTIONS = 15;
export const QUIZ_DEFAULT_QUESTIONS = 5;

export interface QuizQuestion {
  question: string;
  answer: string;
  keyPoints: string[];
}

export interface Quiz {
  id: string;
  note_id: string;
  question_count: number;
  difficulty: QuizDifficulty;
  questions: QuizQuestion[];
  created_at: Date | null;
}

export interface QuizSummary {
  id: string;
  note_id: string;
  question_count: number;
  difficulty: QuizDifficulty;
  created_at: Date | null;
}

export interface CreateQuizInput {
  questionCount: number;
  difficulty: QuizDifficulty;
}
