import { NextResponse, type NextRequest } from "next/server";
import { withApiErrorHandling } from "@/lib/api/handler";
import { ACCESS_TOKEN_COOKIE } from "@/lib/auth-cookies";
import { generateFlashcardsFromNote } from "@/services/flashcard.services";

type GenerateNoteFlashcardsRouteContext = {
  params: Promise<{ noteId: string }>;
};

export const maxDuration = 60;

export const POST = withApiErrorHandling<GenerateNoteFlashcardsRouteContext>(
  async (request: NextRequest, { params }) => {
    const { noteId } = await params;
    const flashcards = await generateFlashcardsFromNote(
      request.cookies.get(ACCESS_TOKEN_COOKIE)?.value,
      noteId,
    );

    return NextResponse.json({ flashcards }, { status: 201 });
  },
);
