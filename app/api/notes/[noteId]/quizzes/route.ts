import { NextResponse, type NextRequest } from "next/server";
import { withApiErrorHandling } from "@/lib/api/handler";
import { readJsonBody } from "@/lib/api/request";
import { ACCESS_TOKEN_COOKIE } from "@/lib/auth-cookies";
import { createQuiz, listQuizzesForNote } from "@/services/quiz.services";

type NoteQuizzesRouteContext = {
  params: Promise<{ noteId: string }>;
};

export const maxDuration = 60;

export const GET = withApiErrorHandling<NoteQuizzesRouteContext>(
  async (request: NextRequest, { params }) => {
    const { noteId } = await params;
    const quizzes = await listQuizzesForNote(
      request.cookies.get(ACCESS_TOKEN_COOKIE)?.value,
      noteId,
    );

    return NextResponse.json(quizzes);
  },
);

export const POST = withApiErrorHandling<NoteQuizzesRouteContext>(
  async (request: NextRequest, { params }) => {
    const { noteId } = await params;
    const body = await readJsonBody(request);
    const quiz = await createQuiz(
      request.cookies.get(ACCESS_TOKEN_COOKIE)?.value,
      noteId,
      body,
    );

    return NextResponse.json(quiz, { status: 201 });
  },
);
