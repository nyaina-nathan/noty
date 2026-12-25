import type { Metadata } from "next";
import { QuizView } from "@/components/dashboard/quiz-view";

export const metadata: Metadata = {
  title: "Quiz — noty",
  description: "Take an open-ended quiz generated from a note.",
};

/** The quiz is loaded in the browser, so this route is allowed to block. */
export const instant = false;

export default async function QuizPage({
  params,
}: {
  params: Promise<{ noteId: string; quizId: string }>;
}) {
  const { quizId } = await params;

  return <QuizView quizId={quizId} />;
}
