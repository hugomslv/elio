import Link from "next/link";
import type { Block, Inline } from "@/lib/tableau-markdown";

function Inlines({ parts }: { parts: Inline[] }) {
  return parts.map((part, i) => {
    switch (part.type) {
      case "text":
        return part.text;
      case "strong":
        return (
          <strong key={i}>
            <Inlines parts={part.children} />
          </strong>
        );
      case "em":
        return (
          <em key={i}>
            <Inlines parts={part.children} />
          </em>
        );
      case "code":
        return <code key={i}>{part.text}</code>;
      case "wiki":
        return part.href ? (
          <Link key={i} href={part.href} className="tb-wiki">
            {part.label}
          </Link>
        ) : (
          <span key={i} className="tb-wiki is-missing" title="Cette note n'existe pas encore">
            {part.label}
          </span>
        );
      case "url":
        return (
          <a key={i} href={part.href} target="_blank" rel="noopener noreferrer">
            {part.label}
          </a>
        );
    }
  });
}

/** Lignes d'un paragraphe ou d'une citation : un retour à la ligne de la note reste un retour à la ligne. */
function Lines({ lines }: { lines: Inline[][] }) {
  return lines.map((line, i) => (
    <span key={i}>
      {i > 0 && <br />}
      <Inlines parts={line} />
    </span>
  ));
}

/** Affiche les blocs de lib/tableau-markdown.ts. Aucun HTML brut : React échappe tout le texte. */
export function Markdown({ blocks }: { blocks: Block[] }) {
  return (
    <div className="tb-md">
      {blocks.map((block, i) => {
        switch (block.type) {
          case "heading": {
            const H = (["h2", "h3", "h4"] as const)[block.level - 1];
            return (
              <H key={i}>
                <Inlines parts={block.inline} />
              </H>
            );
          }
          case "paragraph":
            return (
              <p key={i}>
                <Lines lines={block.lines} />
              </p>
            );
          case "quote":
            return (
              <blockquote key={i}>
                <Lines lines={block.lines} />
              </blockquote>
            );
          case "code":
            return (
              <pre key={i}>
                <code>{block.text}</code>
              </pre>
            );
          case "list": {
            const List = block.ordered ? "ol" : "ul";
            return (
              <List key={i}>
                {block.items.map((item, j) => (
                  <li key={j} className={item.checked === null ? undefined : `tb-md-task${item.checked ? " is-done" : ""}`}>
                    {item.checked !== null && <span className="tb-md-box" aria-label={item.checked ? "fait" : "à faire"} />}
                    <Inlines parts={item.inline} />
                  </li>
                ))}
              </List>
            );
          }
        }
      })}
    </div>
  );
}
