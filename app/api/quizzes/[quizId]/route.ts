import { NextResponse, type NextRequest } from "next/server";
import { withApiErrorHandling } from "@/lib/api/handler";
import { ACCESS_TOKEN_COOKIE } from "@/lib/auth-cookies";
import { getQuiz } from "@/services/quiz.services";

type QuizRouteContext = {
  params: Promise<{ quizId: string }>;
};

export const GET = withApiErrorHandling<QuizRouteContext>(
  async (request: NextRequest, { params }) => {
    const { quizId } = await params;
    const quiz = await getQuiz(
      request.cookies.get(ACCESS_TOKEN_COOKIE)?.value,
      quizId,
    );

    return NextResponse.json(quiz);
  },
);
