import { NextResponse, type NextRequest } from "next/server";
import { withApiErrorHandling } from "@/lib/api/handler";
import { readJsonBody } from "@/lib/api/request";
import { ACCESS_TOKEN_COOKIE } from "@/lib/auth-cookies";
import { generateFlashcardsFromPrompt } from "@/services/flashcard.services";

type GeneratePromptFlashcardsRouteContext = {
  params: Promise<{ noteId: string }>;
};

export const maxDuration = 60;

export const POST =
  withApiErrorHandling<GeneratePromptFlashcardsRouteContext>(
    async (request: NextRequest, { params }) => {
      const { noteId } = await params;
      const body = await readJsonBody(request);
      const flashcards = await generateFlashcardsFromPrompt(
        request.cookies.get(ACCESS_TOKEN_COOKIE)?.value,
        noteId,
        body,
      );

      return NextResponse.json({ flashcards }, { status: 201 });
    },
  );
