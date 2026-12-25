import type { NoteDocument, NoteNode } from "@/types/note.types";

function inlineText(node: NoteNode): string {
  if (node.type === "text") {
    return node.text ?? "";
  }

  if (node.type === "hardBreak") {
    return "\n";
  }

  return (node.content ?? []).map(inlineText).join("");
}

function indentLines(text: string, depth: number): string[] {
  const indent = "  ".repeat(depth);

  return text.split("\n").map((line) => `${indent}${line}`);
}

function renderList(
  node: NoteNode,
  depth: number,
  ordered: boolean,
): string[] {
  const lines: string[] = [];
  const start =
    typeof node.attrs?.start === "number" ? node.attrs.start : 1;

  (node.content ?? []).forEach((item, index) => {
    const marker = ordered ? `${start + index}.` : "-";
    const children = item.content ?? [];
    const textBlocks = children.filter(
      (child) => child.type !== "bulletList" && child.type !== "orderedList",
    );
    const nestedLists = children.filter(
      (child) => child.type === "bulletList" || child.type === "orderedList",
    );
    const text = textBlocks.map(inlineText).filter(Boolean).join("\n");
    const indent = "  ".repeat(depth);

    if (text) {
      const [first, ...rest] = text.split("\n");
      lines.push(`${indent}${marker} ${first ?? ""}`.trimEnd());

      rest.forEach((line) => {
        lines.push(`${indent}  ${line}`.trimEnd());
      });
    } else {
      lines.push(`${indent}${marker}`);
    }

    for (const nested of nestedLists) {
      lines.push(
        ...renderList(
          nested,
          depth + 1,
          nested.type === "orderedList",
        ),
      );
    }
  });

  return lines;
}

function renderBlock(node: NoteNode, depth = 0): string[] {
  switch (node.type) {
    case "paragraph": {
      const text = inlineText(node);

      return text ? indentLines(text, depth) : [""];
    }
    case "heading": {
      const rawLevel = node.attrs?.level;
      const level =
        typeof rawLevel === "number"
          ? Math.min(6, Math.max(1, rawLevel))
          : 1;

      return indentLines(`${"#".repeat(level)} ${inlineText(node)}`.trimEnd(), depth);
    }
    case "bulletList":
      return renderList(node, depth, false);
    case "orderedList":
      return renderList(node, depth, true);
    case "blockquote": {
      const inner = (node.content ?? []).flatMap((child) => renderBlock(child));

      return inner.map((line) => `${"  ".repeat(depth)}> ${line}`.trimEnd());
    }
    case "codeBlock": {
      const indent = "  ".repeat(depth);
      const text = inlineText(node);

      return [
        `${indent}\`\`\``,
        ...text.split("\n").map((line) => `${indent}${line}`),
        `${indent}\`\`\``,
      ];
    }
    case "horizontalRule":
      return [`${"  ".repeat(depth)}---`];
    case "text":
    case "hardBreak":
      return indentLines(inlineText(node), depth);
    default:
      return (node.content ?? []).flatMap((child) => renderBlock(child, depth));
  }
}

/**
 * Produces a compact, readable projection of a note for the model. It keeps
 * block structure (headings, lists, quotes, and code) that the plain-text
 * search projection discards, without sending the raw editor JSON.
 */
export function noteDocumentToAiSource(document: NoteDocument): string {
  return document.content.flatMap((node) => renderBlock(node)).join("\n");
}
