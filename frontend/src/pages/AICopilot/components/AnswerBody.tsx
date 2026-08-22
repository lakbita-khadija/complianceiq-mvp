/**
 * Renders generated prose readably without pulling in a markdown
 * dependency (§23: no unnecessary dependencies).
 *
 * The service returns plain text that may contain blank-line paragraphs,
 * `-`/`*`/`1.` list lines, and fenced code blocks (the remediation
 * agent's Terraform arrives fenced). Nothing here interprets HTML, and
 * every segment is rendered as React text, so generated content cannot
 * inject markup.
 *
 * Inline `[1]`, `[2]` markers are left exactly as the model wrote them.
 * They are NOT turned into links to the source list: the service does
 * not guarantee that marker *n* corresponds to citation *n*, so a link
 * would assert a mapping nobody verified.
 */
export function AnswerBody({ text }: { text: string }) {
  return (
    <div className="flex flex-col gap-2.5">
      {parse(text).map((block, i) => {
        if (block.kind === "code") {
          return (
            <pre
              key={i}
              className="overflow-x-auto rounded-md border border-border bg-surface-secondary/60 p-3 text-caption"
            >
              <code>{block.content}</code>
            </pre>
          );
        }
        if (block.kind === "list") {
          return (
            <ul key={i} className="flex list-disc flex-col gap-1 pl-5">
              {block.items.map((item, j) => (
                <li key={j} className="text-body-secondary">
                  {item}
                </li>
              ))}
            </ul>
          );
        }
        return (
          <p key={i} className="text-body-secondary whitespace-pre-wrap">
            {block.content}
          </p>
        );
      })}
    </div>
  );
}

type Block =
  | { kind: "paragraph"; content: string }
  | { kind: "code"; content: string }
  | { kind: "list"; items: string[] };

const LIST_ITEM = /^\s*(?:[-*•]|\d+[.)])\s+(.*)$/;

function parse(text: string): Block[] {
  const blocks: Block[] = [];
  const lines = text.split("\n");

  let paragraph: string[] = [];
  let list: string[] = [];
  let code: string[] | null = null;

  const flushParagraph = () => {
    if (paragraph.length) {
      blocks.push({ kind: "paragraph", content: paragraph.join("\n").trim() });
      paragraph = [];
    }
  };
  const flushList = () => {
    if (list.length) {
      blocks.push({ kind: "list", items: list });
      list = [];
    }
  };

  for (const line of lines) {
    if (line.trimStart().startsWith("```")) {
      if (code === null) {
        flushParagraph();
        flushList();
        code = [];
      } else {
        blocks.push({ kind: "code", content: code.join("\n") });
        code = null;
      }
      continue;
    }
    if (code !== null) {
      code.push(line);
      continue;
    }

    const item = LIST_ITEM.exec(line);
    if (item) {
      flushParagraph();
      list.push(item[1]);
      continue;
    }
    if (line.trim() === "") {
      flushParagraph();
      flushList();
      continue;
    }
    flushList();
    paragraph.push(line);
  }

  // An unterminated fence still renders as code rather than vanishing.
  if (code !== null) blocks.push({ kind: "code", content: code.join("\n") });
  flushParagraph();
  flushList();

  return blocks.length > 0 ? blocks : [{ kind: "paragraph", content: text }];
}
