/* oxlint-disable t3code/no-untranslated-copy -- the cards are ours alone and stay English */
import type { ScopedThreadRef } from "@t3tools/contracts";
import { type ReactNode, use, useEffect, useState } from "react";
import { create } from "zustand";

import type { ExpandedImagePreview } from "~/components/chat/ExpandedImagePreview";
import { TimelineRowCtx, type TimelineRowSharedState } from "~/components/chat/timelineRowContext";
import { Toggle, ToggleGroup } from "~/components/ui/toggle-group";
import { askJson, storeForPlugin } from "~/freefall/pluginApi";
import { answerText, type Card, cardKey, type CardMark, readCard } from "./approvalBlock";
import { ApprovalForm } from "./ApprovalForm";
import { ApprovalMedia } from "./ApprovalMedia";

/** The app remembers the answers next to what plugins store, so the phone shows them too. */
const STORE = "approvals";
const MOST_ANSWERS = 300;
const FRESH_MS = 10_000;

interface Saved {
  readonly marks: readonly CardMark[];
  readonly sent: number | null;
}
const useSaved = create<{ readonly all: Readonly<Record<string, Saved>> | null }>(() => ({
  all: null,
}));
let read = 0;
/** One question for all the cards of a chat together. */
function readSaved() {
  if (Date.now() - read < FRESH_MS) return;
  read = Date.now();
  void askJson<Record<string, Saved>>(`data?id=${STORE}`).then(
    (all) => useSaved.setState({ all }),
    () => useSaved.setState(({ all }) => ({ all: all ?? {} })),
  );
}
async function save(key: string, saved: Saved) {
  useSaved.setState(({ all }) => ({ all: { ...all, [key]: saved } }));
  await storeForPlugin(STORE, key, saved, MOST_ANSWERS);
}

/** A card an agent wrote. The answer goes into the chat as a message. */
export function ChatApproval({
  code,
  threadRef,
  onExpand,
}: {
  readonly code: string;
  readonly threadRef: ScopedThreadRef;
  readonly onExpand: (preview: ExpandedImagePreview) => void;
}) {
  let card: Card | null;
  try {
    card = readCard(code);
  } catch (error) {
    return <Refused>{error instanceof Error ? error.message : String(error)}</Refused>;
  }
  if (card === null) return <Refused>it belongs to a plugin that is off or not there</Refused>;
  return (
    <Answerable
      card={card}
      id={cardKey(threadRef.threadId, code)}
      threadRef={threadRef}
      onExpand={onExpand}
    />
  );
}

const Refused = ({ children }: { readonly children: ReactNode }) => (
  <p className="my-3 rounded-lg border px-3 py-2 text-xs text-muted-foreground">
    This approval card cannot be shown: {children}
  </p>
);

function Answerable({
  card,
  id,
  threadRef,
  onExpand,
}: {
  readonly card: Card;
  readonly id: string;
  readonly threadRef: ScopedThreadRef;
  readonly onExpand: (preview: ExpandedImagePreview) => void;
}) {
  // Null for a message that is shown outside a chat.
  const chat = use(TimelineRowCtx) as TimelineRowSharedState | null;
  const saved = useSaved(({ all }) => all?.[id]);
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- an answer given on another device shows up here too
  useEffect(readSaved, []);
  const [typed, setTyped] = useState<readonly CardMark[] | null>(null);
  const [changing, setChanging] = useState(false);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const marks = card.items.map(
    ({ key }) =>
      (typed ?? saved?.marks)?.find((mark) => mark.key === key) ?? {
        key,
        verdict: null,
        comment: "",
      },
  );
  const sent = saved?.sent ?? null;
  const change = (key: string, part: Partial<CardMark>) =>
    marks.map((mark) => (mark.key === key ? { ...mark, ...part } : mark));
  const keep = (next: readonly CardMark[]) => {
    setTyped(null);
    void save(id, { marks: next, sent }).catch(() => undefined);
  };
  const send = async () => {
    setBusy(true);
    setProblem(null);
    const post = chat?.onSendAppMessage;
    if (!post) {
      setProblem("This chat cannot send it, so tell the agent yourself.");
      setBusy(false);
      return;
    }
    try {
      await post(answerText(card, marks));
      setTyped(null);
      setChanging(false);
      void save(id, { marks, sent: Date.now() }).catch(() => undefined);
    } catch (error) {
      setProblem(error instanceof Error ? error.message : String(error));
    }
    setBusy(false);
  };
  return (
    <ApprovalForm
      title={card.title}
      what={card.what}
      question={card.question}
      items={card.items.map((item) => ({
        key: item.key,
        label: item.label,
        content: (
          <>
            {item.media ? (
              <Media
                item={{ ...item, media: item.media }}
                threadRef={threadRef}
                onExpand={onExpand}
              />
            ) : null}
            {item.text === "" ? null : (
              <p className="m-0 pt-1 whitespace-pre-wrap text-muted-foreground">{item.text}</p>
            )}
          </>
        ),
      }))}
      marks={marks}
      sent={sent}
      answered={sent !== null && !changing}
      busy={busy}
      problem={problem}
      onVerdict={(key, verdict) => keep(change(key, { verdict }))}
      onComment={(key, comment) => setTyped(change(key, { comment }))}
      onCommentDone={() => {
        if (typed !== null) keep(marks);
      }}
      onSend={() => void send()}
      onChange={() => setChanging(true)}
    />
  );
}

function Media({
  item,
  threadRef,
  onExpand,
}: {
  readonly item: Card["items"][number] & {
    readonly media: NonNullable<Card["items"][number]["media"]>;
  };
  readonly threadRef: ScopedThreadRef;
  readonly onExpand: (preview: ExpandedImagePreview) => void;
}) {
  const [side, setSide] = useState("after");
  const { kind, path } = item.media;
  // Pictures slide over each other; a sound or video takes turns with the old one.
  const turns = item.before !== undefined && kind !== "image";
  const shown = turns && side === "before" ? (item.before ?? path) : path;
  const media = (
    <ApprovalMedia
      key={shown}
      kind={kind}
      path={shown}
      before={turns ? undefined : item.before}
      label={item.label}
      threadRef={threadRef}
      maxHeightRem={16}
      onExpand={onExpand}
    />
  );
  if (!turns) return media;
  return (
    <div className="flex flex-col gap-1.5">
      <ToggleGroup
        aria-label="Before or after"
        value={[side]}
        onValueChange={(next) => {
          if (next[0] !== undefined) setSide(String(next[0]));
        }}
      >
        <Toggle value="before">Before</Toggle>
        <Toggle value="after">After</Toggle>
      </ToggleGroup>
      {media}
    </div>
  );
}
