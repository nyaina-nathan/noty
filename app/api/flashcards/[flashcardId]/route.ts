import { NextResponse, type NextRequest } from "next/server";
import { withApiErrorHandling } from "@/lib/api/handler";
import { readJsonBody } from "@/lib/api/request";
import { ACCESS_TOKEN_COOKIE } from "@/lib/auth-cookies";
import {
  deleteFlashcard,
  getFlashcard,
  updateFlashcard,
} from "@/services/flashcard.services";

type FlashcardRouteContext = {
  params: Promise<{ flashcardId: string }>;
};

export const GET = withApiErrorHandling<FlashcardRouteContext>(
  async (request: NextRequest, { params }) => {
    const { flashcardId } = await params;
    const flashcard = await getFlashcard(
      request.cookies.get(ACCESS_TOKEN_COOKIE)?.value,
      flashcardId,
    );

    return NextResponse.json(flashcard);
  },
);

export const PATCH = withApiErrorHandling<FlashcardRouteContext>(
  async (request: NextRequest, { params }) => {
    const { flashcardId } = await params;
    const body = await readJsonBody(request);
    const flashcard = await updateFlashcard(
      request.cookies.get(ACCESS_TOKEN_COOKIE)?.value,
      flashcardId,
      body,
    );

    return NextResponse.json(flashcard);
  },
);

export const DELETE = withApiErrorHandling<FlashcardRouteContext>(
  async (request: NextRequest, { params }) => {
    const { flashcardId } = await params;

    await deleteFlashcard(
      request.cookies.get(ACCESS_TOKEN_COOKIE)?.value,
      flashcardId,
    );

    return new Response(null, { status: 204 });
  },
);
