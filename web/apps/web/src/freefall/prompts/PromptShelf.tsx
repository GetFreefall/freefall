/* oxlint-disable t3code/no-untranslated-copy -- Freefall is ours alone and stays English */
import { type FormEvent, useState } from "react";
import { useStore } from "zustand";

import { BookmarkIcon, PencilIcon, PlusIcon } from "~/classicIcons";
import { Button } from "~/components/ui/button";
import { Input } from "~/components/ui/input";
import { Popover, PopoverPopup, PopoverTrigger } from "~/components/ui/popover";
import { SharedTooltipTrigger } from "~/components/ui/shared-tooltip";
import { Textarea } from "~/components/ui/textarea";
import { toastManager } from "~/components/ui/toast";
import type { ComposerHandleRef } from "~/composerHandleContext";
import { useBuiltInOn } from "../builtIn";
import {
  blanksOf,
  fillIn,
  loadShelf,
  type Prompt,
  promptUsed,
  removePrompt,
  savePrompt,
  shelfStore,
  titleFor,
} from "./shelf";

const failed = (error: unknown) =>
  toastManager.add({
    type: "error",
    title: "That did not work",
    description: error instanceof Error ? error.message : String(error),
  });

/** The button in the message box, next to the plus. */
export default function PromptShelf({ composerRef }: { readonly composerRef: ComposerHandleRef }) {
  const on = useBuiltInOn("prompts");
  const [open, setOpen] = useState(false);
  if (!on) return null;
  return (
    <Popover
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        if (next) loadShelf().catch(failed);
      }}
    >
      <SharedTooltipTrigger
        label="Prompt shelf"
        render={
          <PopoverTrigger
            render={
              <Button type="button" variant="ghost" size="icon-sm" aria-label="Prompt shelf" />
            }
          />
        }
      >
        <BookmarkIcon aria-hidden />
      </SharedTooltipTrigger>
      <PopoverPopup side="top" align="start" width="lg" padding="none">
        <Shelf
          message={() => composerRef.current?.readSnapshot().value.trim() ?? ""}
          onUse={(text) => {
            setOpen(false);
            // After the shelf has given the focus back.
            setTimeout(() => {
              const composer = composerRef.current;
              if (!composer?.insertTextAtEnd(text, { ensureLeadingBoundary: true })) {
                failed("The message box is busy. Try again in a moment.");
              }
            });
          }}
        />
      </PopoverPopup>
    </Popover>
  );
}

type View =
  | { readonly at: "list" }
  | { readonly at: "blanks"; readonly prompt: Prompt }
  | { readonly at: "edit"; readonly prompt: Partial<Prompt> };

function Shelf({
  message,
  onUse,
}: {
  readonly message: () => string;
  readonly onUse: (text: string) => void;
}) {
  const [view, setView] = useState<View>({ at: "list" });
  const list = () => setView({ at: "list" });
  if (view.at === "edit") return <Edit prompt={view.prompt} onClose={list} />;
  const use = (prompt: Prompt, text: string) => {
    onUse(text);
    promptUsed(prompt.id).catch(() => undefined);
  };
  if (view.at === "blanks") {
    return (
      <Blanks
        prompt={view.prompt}
        onBack={list}
        onUse={(answers) => use(view.prompt, fillIn(view.prompt.text, answers))}
      />
    );
  }
  return (
    <List
      message={message()}
      onEdit={(prompt) => setView({ at: "edit", prompt })}
      onChoose={(prompt) =>
        blanksOf(prompt.text).length > 0
          ? setView({ at: "blanks", prompt })
          : use(prompt, prompt.text)
      }
    />
  );
}

const SEARCH_FROM = 8;

function List({
  message,
  onChoose,
  onEdit,
}: {
  /** What stands in the message box now. */
  readonly message: string;
  readonly onChoose: (prompt: Prompt) => void;
  readonly onEdit: (prompt: Partial<Prompt>) => void;
}) {
  const prompts = useStore(shelfStore, (state) => state.prompts);
  const [search, setSearch] = useState("");
  const wanted = search.trim().toLowerCase();
  const shown = (prompts ?? []).filter(({ title, text }) =>
    `${title}\n${text}`.toLowerCase().includes(wanted),
  );
  return (
    <div className="flex flex-col p-1.5">
      {(prompts?.length ?? 0) >= SEARCH_FROM ? (
        <Input
          size="sm"
          autoFocus
          className="mb-1.5"
          aria-label="Search your prompts"
          placeholder="Search"
          value={search}
          onChange={(event) => setSearch(event.currentTarget.value)}
          onKeyDown={(event) => {
            if (event.key === "Enter" && shown[0]) onChoose(shown[0]);
          }}
        />
      ) : null}
      <ul className="m-0 flex max-h-80 list-none flex-col overflow-y-auto p-0">
        {shown.map((prompt) => (
          <li key={prompt.id} className="group/prompt relative">
            <button
              type="button"
              className="flex w-full cursor-pointer flex-col rounded-md px-2.5 py-1.5 pe-9 text-start outline-none hover:bg-fill-hover focus-visible:bg-fill-hover"
              onClick={() => onChoose(prompt)}
            >
              <span className="max-w-full truncate text-sm font-medium">{prompt.title}</span>
              <span className="max-w-full truncate text-xs text-muted-foreground">
                {prompt.text}
              </span>
            </button>
            <span className="absolute end-1.5 top-1/2 -translate-y-1/2 opacity-0 group-hover/prompt:opacity-100 has-focus-visible:opacity-100 pointer-coarse:opacity-100">
              <Button
                size="icon-xs"
                variant="ghost-muted"
                aria-label={`Change ${prompt.title}`}
                onClick={() => onEdit(prompt)}
              >
                <PencilIcon />
              </Button>
            </span>
          </li>
        ))}
      </ul>
      {prompts !== null && shown.length === 0 ? (
        <p className="px-2.5 py-3 text-sm text-muted-foreground">
          {wanted ? "Nothing found." : "The shelf is empty."}
        </p>
      ) : null}
      <div className="mt-1 flex items-center gap-1 border-t pt-1.5">
        <Button size="sm" variant="ghost" onClick={() => onEdit({})}>
          <PlusIcon />
          New prompt
        </Button>
        {message ? (
          <Button
            size="sm"
            variant="ghost"
            onClick={() => onEdit({ text: message, title: titleFor(message) })}
          >
            Keep this message
          </Button>
        ) : null}
      </div>
    </div>
  );
}

function Blanks({
  prompt,
  onUse,
  onBack,
}: {
  readonly prompt: Prompt;
  readonly onUse: (answers: Readonly<Record<string, string>>) => void;
  readonly onBack: () => void;
}) {
  const [answers, setAnswers] = useState<Readonly<Record<string, string>>>({});
  return (
    <form
      className="flex flex-col gap-3 p-3"
      onSubmit={(event) => {
        event.preventDefault();
        event.stopPropagation();
        onUse(answers);
      }}
    >
      <p className="text-sm font-medium">{prompt.title}</p>
      {blanksOf(prompt.text).map((name, index) => (
        <label key={name} className="flex flex-col gap-1 text-xs text-muted-foreground">
          {name}
          {/* Room for an example or an error with more lines; Enter still finishes. */}
          <Textarea
            size="sm"
            rows={1}
            autoFocus={index === 0}
            className="max-h-40 min-h-0"
            value={answers[name] ?? ""}
            onChange={(event) => setAnswers({ ...answers, [name]: event.currentTarget.value })}
            onKeyDown={(event) => {
              if (event.key !== "Enter" || event.shiftKey || event.nativeEvent.isComposing) return;
              event.preventDefault();
              event.currentTarget.form?.requestSubmit();
            }}
          />
        </label>
      ))}
      <div className="flex justify-end gap-1.5">
        <Button size="sm" variant="ghost" onClick={onBack}>
          Back
        </Button>
        <Button size="sm" type="submit">
          Put in message
        </Button>
      </div>
    </form>
  );
}

function Edit({
  prompt,
  onClose,
}: {
  readonly prompt: Partial<Prompt>;
  readonly onClose: () => void;
}) {
  const [title, setTitle] = useState(prompt.title ?? "");
  const [text, setText] = useState(prompt.text ?? "");
  const [busy, setBusy] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const run = (work: Promise<unknown>) => {
    setBusy(true);
    work.then(onClose, (error) => {
      setBusy(false);
      failed(error);
    });
  };
  const submit = (event: FormEvent) => {
    event.preventDefault();
    event.stopPropagation();
    run(savePrompt({ id: prompt.id, title: title.trim() || titleFor(text), text: text.trim() }));
  };
  return (
    <form className="flex flex-col gap-3 p-3" onSubmit={submit}>
      <Input
        size="sm"
        aria-label="Name"
        placeholder="Name"
        value={title}
        onChange={(event) => setTitle(event.currentTarget.value)}
      />
      <Textarea
        size="sm"
        autoFocus
        aria-label="Prompt"
        placeholder="Your prompt"
        value={text}
        onChange={(event) => setText(event.currentTarget.value)}
      />
      <p className="text-xs text-muted-foreground">
        A word between braces is a blank, for example {"{name}"}. The shelf asks for it when you use
        the prompt.
      </p>
      <div className="flex gap-1.5">
        {prompt.id ? (
          <Button
            size="sm"
            variant="ghost-destructive"
            disabled={busy}
            onClick={() => (deleting ? run(removePrompt(prompt.id!)) : setDeleting(true))}
            onBlur={() => setDeleting(false)}
          >
            {deleting ? "Yes, delete it" : "Delete"}
          </Button>
        ) : null}
        <span className="flex-1" />
        <Button size="sm" variant="ghost" onClick={onClose}>
          Cancel
        </Button>
        <Button size="sm" type="submit" disabled={busy || text.trim() === ""}>
          Save
        </Button>
      </div>
    </form>
  );
}
