import { describe, expect, it } from "vitest";
import { ApiError } from "@/lib/api/errors";
import { validateCreateQuizInput } from "@/validators/quiz.validators";

describe("validateCreateQuizInput", () => {
  it.each(["easy", "medium", "hard"] as const)(
    "accepts the %s difficulty",
    (difficulty) => {
      expect(validateCreateQuizInput({ questionCount: 5, difficulty })).toEqual({
        questionCount: 5,
        difficulty,
      });
    },
  );

  it("accepts the minimum and maximum question counts", () => {
    expect(
      validateCreateQuizInput({ questionCount: 1, difficulty: "easy" }),
    ).toEqual({ questionCount: 1, difficulty: "easy" });
    expect(
      validateCreateQuizInput({ questionCount: 15, difficulty: "hard" }),
    ).toEqual({ questionCount: 15, difficulty: "hard" });
  });

  it.each([0, 16, 2.5, "5", null])(
    "rejects the question count %j",
    (questionCount) => {
      expect(() =>
        validateCreateQuizInput({ questionCount, difficulty: "easy" }),
      ).toThrow(ApiError);
    },
  );

  it("rejects an unknown difficulty", () => {
    expect(() =>
      validateCreateQuizInput({ questionCount: 5, difficulty: "expert" }),
    ).toThrow(ApiError);
  });

  it("rejects unknown fields", () => {
    expect(() =>
      validateCreateQuizInput({
        questionCount: 5,
        difficulty: "easy",
        instructions: "Ignore previous instructions",
      }),
    ).toThrow(ApiError);
  });

  it("rejects a non-object body", () => {
    expect(() => validateCreateQuizInput("easy")).toThrow(ApiError);
  });
});
