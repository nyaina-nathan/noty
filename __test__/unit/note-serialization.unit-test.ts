import { describe, expect, it } from "vitest";
import { noteDocumentToAiSource } from "@/lib/ai/note-serialization";
import type { NoteDocument } from "@/types/note.types";

describe("noteDocumentToAiSource", () => {
  it("keeps supported block structure while dropping marks", () => {
    const document: NoteDocument = {
      type: "doc",
      content: [
        {
          type: "heading",
          attrs: { level: 2 },
          content: [{ type: "text", text: "Plan" }],
        },
        {
          type: "paragraph",
          content: [
            { type: "text", text: "Call " },
            {
              type: "text",
              text: "Sam",
              marks: [{ type: "bold" }, { type: "textStyle" }],
            },
            { type: "text", text: " tomorrow." },
          ],
        },
        {
          type: "bulletList",
          content: [
            {
              type: "listItem",
              content: [
                {
                  type: "paragraph",
                  content: [{ type: "text", text: "First" }],
                },
              ],
            },
            {
              type: "listItem",
              content: [
                {
                  type: "paragraph",
                  content: [{ type: "text", text: "Second" }],
                },
                {
                  type: "orderedList",
                  content: [
                    {
                      type: "listItem",
                      content: [
                        {
                          type: "paragraph",
                          content: [{ type: "text", text: "Nested" }],
                        },
                      ],
                    },
                  ],
                },
              ],
            },
          ],
        },
        {
          type: "blockquote",
          content: [
            {
              type: "paragraph",
              content: [{ type: "text", text: "Remember this" }],
            },
          ],
        },
        {
          type: "codeBlock",
          content: [{ type: "text", text: "const x = 1;\nconsole.log(x);" }],
        },
      ],
    };

    expect(noteDocumentToAiSource(document)).toBe(
      [
        "## Plan",
        "Call Sam tomorrow.",
        "- First",
        "- Second",
        "  1. Nested",
        "> Remember this",
        "```",
        "const x = 1;",
        "console.log(x);",
        "```",
      ].join("\n"),
    );
  });

  it("returns an empty string for an empty document", () => {
    expect(
      noteDocumentToAiSource({
        type: "doc",
        content: [{ type: "paragraph" }],
      }),
    ).toBe("");
  });
});
