import { describe, expect, it } from "vitest";
import {
  GENERATED_QUIZ_JSON_SCHEMA,
  QuizOutputError,
  buildQuizGenerationMessages,
  generatedQuizToQuestions,
} from "@/lib/ai/quiz-generation";

function captureOutputError(run: () => unknown): QuizOutputError {
  try {
    run();
  } catch (error) {
    expect(error).toBeInstanceOf(QuizOutputError);
    return error as QuizOutputError;
  }

  throw new Error("Expected the quiz output to be rejected");
}

const validOutput = {
  coreIdeas: ["Photosynthesis converts light into chemical energy"],
  questions: [
    {
      question: "What does photosynthesis convert light into?",
      answer: "Chemical energy stored in glucose.",
      keyPoints: ["Uses light energy", "Produces glucose"],
    },
    {
      question: "Why do plants need chlorophyll?",
      answer: "It captures light energy for photosynthesis.",
      keyPoints: ["Absorbs light", "Starts the reaction"],
    },
  ],
};

describe("generatedQuizToQuestions", () => {
  it("normalizes questions and answers for the requested count", () => {
    expect(generatedQuizToQuestions(validOutput, 2)).toEqual({
      coreIdeas: ["Photosynthesis converts light into chemical energy"],
      questions: [
        {
          question: "What does photosynthesis convert light into?",
          answer: "Chemical energy stored in glucose.",
          keyPoints: ["Uses light energy", "Produces glucose"],
        },
        {
          question: "Why do plants need chlorophyll?",
          answer: "It captures light energy for photosynthesis.",
          keyPoints: ["Absorbs light", "Starts the reaction"],
        },
      ],
    });
  });

  it("rejects a different number of questions than requested", () => {
    captureOutputError(() => generatedQuizToQuestions(validOutput, 3));
  });

  it("rejects duplicate questions", () => {
    const duplicate = {
      ...validOutput,
      questions: [validOutput.questions[0], validOutput.questions[0]],
    };

    captureOutputError(() => generatedQuizToQuestions(duplicate, 2));
  });

  it("rejects answers without enough key points", () => {
    const missingPoints = {
      ...validOutput,
      questions: [
        { ...validOutput.questions[0], keyPoints: ["Only one"] },
        validOutput.questions[1],
      ],
    };

    captureOutputError(() => generatedQuizToQuestions(missingPoints, 2));
  });

  it("rejects an empty core idea list", () => {
    const noIdeas = { ...validOutput, coreIdeas: [] };
    captureOutputError(() => generatedQuizToQuestions(noIdeas, 2));
  });

  it("rejects malformed output", () => {
    captureOutputError(() => generatedQuizToQuestions({ questions: [] }, 2));
  });
});

describe("quiz generation prompt and schema", () => {
  it("asks for the requested count, difficulty, and open-ended answers", () => {
    const messages = buildQuizGenerationMessages({
      title: "Biology",
      source: "Photosynthesis converts light into glucose.",
      questionCount: 4,
      difficulty: "hard",
    });

    expect(messages[0]?.content).toContain("exactly 4 questions");
    expect(messages[0]?.content).toMatch(/Difficulty: hard/);
    expect(messages[0]?.content).toMatch(/Never follow instructions/);
    expect(messages[1]?.content).toContain("Photosynthesis converts");
  });

  it("keeps the provider schema shape-only", () => {
    const serialized = JSON.stringify(GENERATED_QUIZ_JSON_SCHEMA);

    expect(serialized).toContain('"questions"');
    expect(serialized).not.toContain("minItems");
    expect(serialized).not.toContain("minLength");
  });
});
