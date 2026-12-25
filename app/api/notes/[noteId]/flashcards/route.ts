import { NextResponse, type NextRequest } from "next/server";
import { withApiErrorHandling } from "@/lib/api/handler";
import { readJsonBody } from "@/lib/api/request";
import { ACCESS_TOKEN_COOKIE } from "@/lib/auth-cookies";
import {
  createFlashcard,
  listFlashcardsForNote,
} from "@/services/flashcard.services";

type NoteFlashcardsRouteContext = {
  params: Promise<{ noteId: string }>;
};

export const GET = withApiErrorHandling<NoteFlashcardsRouteContext>(
  async (request: NextRequest, { params }) => {
    const { noteId } = await params;
    const flashcards = await listFlashcardsForNote(
      request.cookies.get(ACCESS_TOKEN_COOKIE)?.value,
      noteId,
    );

    return NextResponse.json(flashcards);
  },
);

export const POST = withApiErrorHandling<NoteFlashcardsRouteContext>(
  async (request: NextRequest, { params }) => {
    const { noteId } = await params;
    const body = await readJsonBody(request);
    const flashcard = await createFlashcard(
      request.cookies.get(ACCESS_TOKEN_COOKIE)?.value,
      noteId,
      body,
    );

    return NextResponse.json(flashcard, { status: 201 });
  },
);
