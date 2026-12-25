// @vitest-environment jsdom

import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Flashcard } from "@/types/flashcard.types";

const { requestJsonMock, router } = vi.hoisted(() => ({
  requestJsonMock: vi.fn(),
  router: { replace: vi.fn() },
}));

vi.mock("@/lib/api/client", () => ({
  requestJson: requestJsonMock,
}));

vi.mock("next/navigation", () => ({
  useRouter: () => router,
}));

import { FlashcardPanel } from "@/components/dashboard/flashcard-panel";

const NOTE_ID = "22222222-2222-2222-2222-222222222222";

function card(
  id: string,
  front: string,
  back: string,
): Flashcard {
  return {
    id,
    note_id: NOTE_ID,
    front,
    back,
    created_at: new Date("2026-01-01T10:00:00.000Z"),
    updated_at: new Date("2026-01-01T10:00:00.000Z"),
  };
}

const firstCard = card("card-1", "What is a closure?", "A function with its scope.");
const secondCard = card(
  "card-2",
  "What is the event loop?",
  "It schedules queued callbacks.",
);

type Handler = (
  url: string,
  options: { method?: string; body?: unknown },
) => { ok: true; data: unknown } | { ok: false; status: number; code: string; message: string; details: Array<{ field?: string; message: string }> } | undefined;

function serve(...handlers: Handler[]) {
  requestJsonMock.mockImplementation(
    async (url: string, options: { method?: string; body?: unknown } = {}) => {
      for (const handler of handlers) {
        const result = handler(url, options);

        if (result !== undefined) {
          return result;
        }
      }

      throw new Error(
        `Unexpected request: ${options.method ?? "GET"} ${url}`,
      );
    },
  );
}

function getCards() {
  return {
    ok: true as const,
    data: [firstCard, secondCard],
  };
}

function renderPanel(flushNote = vi.fn(async () => true)) {
  const flushNoteMock = flushNote;
  render(<FlashcardPanel noteId={NOTE_ID} flushNote={flushNoteMock} />);
  return { flushNote: flushNoteMock };
}

function requestCount(predicate: (url: string, method?: string) => boolean) {
  return requestJsonMock.mock.calls.filter(([url, options]) =>
    predicate(
      url as string,
      (options as { method?: string } | undefined)?.method ?? "GET",
    ),
  ).length;
}

beforeEach(() => {
  requestJsonMock.mockReset();
  router.replace.mockReset();
});

afterEach(() => {
  cleanup();
});

describe("FlashcardPanel review", () => {
  it("loads cards, reveals answers, and navigates without leaking a revealed answer", async () => {
    serve((url, options) =>
      url === `/api/notes/${NOTE_ID}/flashcards` &&
      (options.method ?? "GET") === "GET"
        ? getCards()
        : undefined,
    );

    renderPanel();

    await screen.findByText(firstCard.front);
    expect(screen.getByText("Card 1 of 2")).toBeTruthy();
    expect(screen.queryByText(firstCard.back)).toBeNull();

    const previous = screen.getByRole("button", {
      name: "Previous",
    }) as HTMLButtonElement;
    const next = screen.getByRole("button", {
      name: "Next",
    }) as HTMLButtonElement;

    expect(previous.disabled).toBe(true);
    expect(next.disabled).toBe(false);

    const show = screen.getByRole("button", { name: "Show answer" });
    fireEvent.click(show);

    expect(screen.getByText(firstCard.back)).toBeTruthy();
    expect(show.getAttribute("aria-expanded")).toBe("true");
    expect(screen.getByRole("button", { name: "Hide answer" })).toBeTruthy();

    fireEvent.click(next);

    expect(screen.getByText("Card 2 of 2")).toBeTruthy();
    expect(screen.getByText(secondCard.front)).toBeTruthy();
    expect(screen.queryByText(firstCard.back)).toBeNull();
    expect(screen.getByRole("button", { name: "Show answer" })).toBeTruthy();
    expect(previous.disabled).toBe(false);
    expect(next.disabled).toBe(true);
  });

  it("folds the section on mobile and expands it again", async () => {
    serve((url, options) =>
      url === `/api/notes/${NOTE_ID}/flashcards` &&
      (options.method ?? "GET") === "GET"
        ? getCards()
        : undefined,
    );

    renderPanel();
    await screen.findByText("Card 1 of 2");

    const showToggle = screen.getByRole("button", { name: "Show flashcards" });
    const content = document.getElementById("note-flashcards-content");

    expect(showToggle.getAttribute("aria-expanded")).toBe("false");
    expect(content?.className).toContain("hidden lg:block");

    fireEvent.click(showToggle);

    const hideToggle = screen.getByRole("button", { name: "Hide flashcards" });

    expect(hideToggle.getAttribute("aria-expanded")).toBe("true");
    expect(content?.className).toContain("block");
    expect(content?.className).not.toContain("hidden");
  });

  it("resets the revealed state when moving back to a previous card", async () => {
    serve((url, options) =>
      url === `/api/notes/${NOTE_ID}/flashcards` &&
      (options.method ?? "GET") === "GET"
        ? getCards()
        : undefined,
    );

    renderPanel();
    await screen.findByText(firstCard.front);

    fireEvent.click(screen.getByRole("button", { name: "Show answer" }));
    fireEvent.click(screen.getByRole("button", { name: "Next" }));
    fireEvent.click(screen.getByRole("button", { name: "Previous" }));

    expect(screen.getByText("Card 1 of 2")).toBeTruthy();
    expect(screen.queryByText(firstCard.back)).toBeNull();
    expect(screen.getByRole("button", { name: "Show answer" })).toBeTruthy();
  });
});

describe("FlashcardPanel CRUD", () => {
  it("validates, creates, edits, and deletes a card", async () => {
    const created = card("card-3", "What is a promise?", "A future value.");
    const updated = card("card-3", "What is a promise?", "A value returned later.");
    const createBodies: unknown[] = [];

    serve(
      (url, options) => {
        if (
          url === `/api/notes/${NOTE_ID}/flashcards` &&
          (options.method ?? "GET") === "GET"
        ) {
          return { ok: true, data: [] };
        }

        if (
          url === `/api/notes/${NOTE_ID}/flashcards` &&
          options.method === "POST"
        ) {
          createBodies.push(options.body);
          return { ok: true, data: created };
        }

        if (url === "/api/flashcards/card-3" && options.method === "PATCH") {
          return { ok: true, data: updated };
        }

        if (url === "/api/flashcards/card-3" && options.method === "DELETE") {
          return { ok: true, data: undefined };
        }

        return undefined;
      },
    );

    renderPanel();
    await screen.findByText("No flashcards yet");

    fireEvent.click(screen.getByRole("button", { name: "Add flashcard" }));
    let dialog = screen.getByRole("dialog");

    fireEvent.click(
      within(dialog).getByRole("button", { name: "Add flashcard" }),
    );
    expect(within(dialog).getByText("Enter the front of the card.")).toBeTruthy();
    expect(within(dialog).getByText("Enter the back of the card.")).toBeTruthy();
    expect(createBodies).toHaveLength(0);

    fireEvent.change(within(dialog).getByLabelText("Front"), {
      target: { value: "  What is a promise?  " },
    });
    fireEvent.change(within(dialog).getByLabelText("Back"), {
      target: { value: "  A future value.  " },
    });
    fireEvent.click(
      within(dialog).getByRole("button", { name: "Add flashcard" }),
    );

    await screen.findByText("Card 1 of 1");
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(createBodies).toEqual([
      { front: "What is a promise?", back: "A future value." },
    ]);
    expect(screen.getByText(created.front)).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: "Edit" }));
    dialog = screen.getByRole("dialog");
    const backField = within(dialog).getByLabelText("Back");

    expect((backField as HTMLTextAreaElement).value).toBe(created.back);
    fireEvent.change(backField, {
      target: { value: "  A value returned later.  " },
    });
    fireEvent.click(
      within(dialog).getByRole("button", { name: "Save changes" }),
    );

    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    fireEvent.click(screen.getByRole("button", { name: "Show answer" }));
    expect(screen.getByText(updated.back)).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: "Delete" }));
    const confirm = screen.getByRole("dialog");
    fireEvent.click(
      within(confirm).getByRole("button", { name: "Delete card" }),
    );

    await screen.findByText("No flashcards yet");
    expect(
      requestCount(
        (url, method) => url === "/api/flashcards/card-3" && method === "DELETE",
      ),
    ).toBe(1);
  });
});

describe("FlashcardPanel AI generation", () => {
  it("saves the note first and does not generate when saving fails", async () => {
    const generated = card(
      "card-3",
      "What does photosynthesis produce?",
      "Glucose.",
    );
    const generateCalls: unknown[] = [];
    let flushAttempt = 0;

    serve(
      (url, options) => {
        if (
          url === `/api/notes/${NOTE_ID}/flashcards` &&
          (options.method ?? "GET") === "GET"
        ) {
          return { ok: true, data: [] };
        }

        if (
          url === `/api/notes/${NOTE_ID}/flashcards/generate` &&
          options.method === "POST"
        ) {
          generateCalls.push(options.body);
          return { ok: true, data: { flashcards: [generated] } };
        }

        return undefined;
      },
    );

    const flushNote = vi.fn(async () => {
      flushAttempt += 1;
      return flushAttempt > 1;
    });

    renderPanel(flushNote);
    await screen.findByText("No flashcards yet");

    fireEvent.click(screen.getByRole("button", { name: "Generate with AI" }));
    const dialog = screen.getByRole("dialog");

    fireEvent.click(
      within(dialog).getByRole("button", { name: "Generate cards" }),
    );
    await within(dialog).findByText(
      "Save your latest note changes before generating flashcards.",
    );
    expect(flushNote).toHaveBeenCalledTimes(1);
    expect(generateCalls).toHaveLength(0);

    fireEvent.click(
      within(dialog).getByRole("button", { name: "Generate cards" }),
    );

    await screen.findByText("Card 1 of 1");
    expect(flushNote).toHaveBeenCalledTimes(2);
    expect(generateCalls).toEqual([undefined]);
    expect(screen.getByText(generated.front)).toBeTruthy();
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("sends prompt mode without flushing the note and selects the first generated card", async () => {
    const generated = [
      card("card-3", "What are JavaScript data types?", "Primitives and objects."),
      card("card-4", "What is the JavaScript event loop?", "A callback scheduler."),
    ];
    const promptBodies: unknown[] = [];
    const flushNote = vi.fn(async () => true);

    serve(
      (url, options) => {
        if (
          url === `/api/notes/${NOTE_ID}/flashcards` &&
          (options.method ?? "GET") === "GET"
        ) {
          return { ok: true, data: [] };
        }

        if (
          url === `/api/notes/${NOTE_ID}/flashcards/generate-from-prompt` &&
          options.method === "POST"
        ) {
          promptBodies.push(options.body);
          return { ok: true, data: { flashcards: generated } };
        }

        return undefined;
      },
    );

    renderPanel(flushNote);
    await screen.findByText("No flashcards yet");

    fireEvent.click(screen.getByRole("button", { name: "Generate with AI" }));
    const dialog = screen.getByRole("dialog");

    fireEvent.click(
      within(dialog).getByRole("radio", { name: /From a prompt/ }),
    );
    const promptField = within(dialog).getByRole("textbox", {
      name: "What should the cards cover?",
    });

    fireEvent.change(promptField, {
      target: {
        value: "  JavaScript data types, JavaScript event loop  ",
      },
    });
    fireEvent.click(
      within(dialog).getByRole("button", { name: "Generate cards" }),
    );

    await screen.findByText("Card 1 of 2");
    expect(promptBodies).toEqual([
      { prompt: "JavaScript data types, JavaScript event loop" },
    ]);
    expect(flushNote).not.toHaveBeenCalled();
    expect(screen.getByText(generated[0]!.front)).toBeTruthy();
    expect(screen.getByText("Card 1 of 2")).toBeTruthy();
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("keeps the generation dialog open with the provider error", async () => {
    serve((url, options) => {
      if (
        url === `/api/notes/${NOTE_ID}/flashcards` &&
        (options.method ?? "GET") === "GET"
      ) {
        return { ok: true, data: [] };
      }

      if (
        url === `/api/notes/${NOTE_ID}/flashcards/generate-from-prompt` &&
        options.method === "POST"
      ) {
        return {
          ok: false,
          status: 503,
          code: "AI_UNAVAILABLE",
          message:
            "Flashcard generation is temporarily unavailable. Please try again later.",
          details: [],
        };
      }

      return undefined;
    });

    renderPanel();
    await screen.findByText("No flashcards yet");

    fireEvent.click(screen.getByRole("button", { name: "Generate with AI" }));
    const dialog = screen.getByRole("dialog");
    fireEvent.click(
      within(dialog).getByRole("radio", { name: /From a prompt/ }),
    );
    fireEvent.change(
      within(dialog).getByRole("textbox", {
        name: "What should the cards cover?",
      }),
      { target: { value: "Event loop" } },
    );
    fireEvent.click(
      within(dialog).getByRole("button", { name: "Generate cards" }),
    );

    await within(dialog).findByText(
      "Flashcard generation is temporarily unavailable. Please try again later.",
    );
    expect(screen.getByRole("dialog")).toBeTruthy();
    expect(screen.getByText("No flashcards yet")).toBeTruthy();
  });
});
