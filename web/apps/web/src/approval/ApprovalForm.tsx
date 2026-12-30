/* oxlint-disable t3code/no-untranslated-copy -- the cards are ours alone and stay English */
import type { ReactNode } from "react";

import { Button } from "~/components/ui/button";
import { Input } from "~/components/ui/input";
import type { CardMark, CardVerdict } from "./approvalBlock";

const VERDICTS = [
  { verdict: "yes", label: "Yes", sign: "👍" },
  { verdict: "no", label: "No", sign: "👎" },
] as const;

const answeredAt = new Intl.DateTimeFormat("en-GB", {
  day: "numeric",
  month: "short",
  hour: "2-digit",
  minute: "2-digit",
});

interface FormItem {
  readonly key: string;
  readonly label: string;
  readonly content: ReactNode;
}

/** A card with things to say yes or no to, each with room for a comment. */
export function ApprovalForm({
  title,
  what,
  question,
  note,
  picker,
  items,
  wide = false,
  marks,
  sent,
  answered,
  busy,
  problem,
  tools,
  onVerdict,
  onComment,
  onCommentDone,
  onSend,
  onChange,
}: {
  readonly title: string;
  readonly what: string;
  readonly question?: string | undefined;
  readonly note?: string | undefined;
  /** Chooses which of the items is shown. */
  readonly picker?: ReactNode;
  readonly items: readonly FormItem[];
  /** One under the other. */
  readonly wide?: boolean;
  /** Of every item on the card, also when only one is shown. */
  readonly marks: readonly CardMark[];
  readonly sent: number | string | null;
  readonly answered: boolean;
  readonly busy: boolean;
  readonly problem: string | null;
  readonly tools?: ReactNode;
  readonly onVerdict: (key: string, verdict: CardVerdict | null) => void;
  readonly onComment: (key: string, comment: string) => void;
  readonly onCommentDone: () => void;
  readonly onSend: () => void;
  readonly onChange: () => void;
}) {
  const judged = marks.filter((mark) => mark.verdict !== null).length;
  return (
    <section
      aria-label={`Approval: ${what}`}
      className="my-3 flex flex-col gap-4 rounded-xl border bg-card p-4 text-sm"
    >
      <header className="flex flex-col gap-0.5">
        {title === "" ? null : <span className="text-xs text-muted-foreground">{title}</span>}
        <strong className="font-semibold">{what}</strong>
        {question ? <span>{question}</span> : null}
        {note ? <span className="text-xs text-muted-foreground">{note}</span> : null}
      </header>
      {picker}
      {/* Not a ul: the chat gives every list in a message its own indent. */}
      <div
        className={
          wide
            ? "grid grid-cols-1"
            : "grid grid-cols-[repeat(auto-fill,minmax(min(100%,14rem),1fr))] gap-x-4 gap-y-6"
        }
      >
        {items.map((item) => {
          const mine = marks.find((entry) => entry.key === item.key);
          return (
            <div key={item.key} className="row-span-3 grid min-w-0 grid-rows-subgrid gap-y-2">
              <div className="flex min-w-0 flex-col justify-end">{item.content}</div>
              <div className="flex items-center gap-1.5">
                <span className="min-w-0 flex-1 font-medium break-words">
                  {item.key}. {item.label}
                </span>
                {VERDICTS.map(({ verdict, label, sign }) => {
                  const pressed = mine?.verdict === verdict;
                  return (
                    <Button
                      key={verdict}
                      size="xs"
                      variant={pressed ? "default" : "outline"}
                      aria-pressed={pressed}
                      disabled={answered || busy}
                      onClick={() => onVerdict(item.key, pressed ? null : verdict)}
                    >
                      <span aria-hidden>{sign}</span>
                      {label}
                    </Button>
                  );
                })}
              </div>
              {answered && !mine?.comment ? null : (
                <Input
                  value={mine?.comment ?? ""}
                  placeholder="Comment"
                  aria-label={`Comment on ${item.label}`}
                  maxLength={1000}
                  disabled={answered || busy}
                  onChange={(event) => onComment(item.key, event.currentTarget.value)}
                  onBlur={onCommentDone}
                />
              )}
            </div>
          );
        })}
      </div>
      <footer className="flex flex-wrap items-center gap-2">
        <span
          role="status"
          className={
            problem === null
              ? "min-w-0 flex-1 text-xs text-muted-foreground"
              : "min-w-0 flex-1 text-xs text-destructive-foreground"
          }
        >
          {problem ??
            (answered && sent !== null
              ? `Answered ${answeredAt.format(new Date(sent))}`
              : `${judged} of ${marks.length} judged`)}
        </span>
        {tools}
        {answered ? (
          <Button size="sm" variant="outline" onClick={onChange}>
            Change
          </Button>
        ) : (
          <Button size="sm" disabled={busy || judged === 0} onClick={onSend}>
            {busy ? "Sending" : "Send answer"}
          </Button>
        )}
      </footer>
    </section>
  );
}
