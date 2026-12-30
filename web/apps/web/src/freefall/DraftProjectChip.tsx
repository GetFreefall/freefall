import { scopeProjectRef } from "@t3tools/client-runtime/environment";
import type { EnvironmentProject } from "@t3tools/client-runtime/state/shell";
import { useGT } from "gt-react";

import { ChevronDownIcon, MessageSquareDashedIcon } from "~/classicIcons";
import { ComposerContextLabel } from "~/components/ComposerContextLabel";
import { DraftHeroProjectPicker, useDraftProject } from "~/components/chat/DraftHeroHeadline";
import { ComposerControl } from "~/components/chat/ComposerControl";
import { ProjectFavicon } from "~/components/ProjectFavicon";
import { ComboboxTrigger } from "~/components/ui/combobox";
import { cn } from "~/lib/utils";
import type { DraftId } from "~/composerDraftStore";

/** Under the message box of a new chat: the project it is for, and the way to choose one. */
export function DraftProjectChip({
  draftId,
  project,
}: {
  readonly draftId: DraftId;
  readonly project: EnvironmentProject;
}) {
  const gt = useGT();
  const { picker, isScratchDraft, scratchWorkspaceRoot, startScratch } = useDraftProject({
    draftId,
    activeProjectRef: scopeProjectRef(project.environmentId, project.id),
    activeProjectTitle: project.title,
  });
  return (
    <DraftHeroProjectPicker
      {...picker}
      {...(scratchWorkspaceRoot === null ? {} : { onNoProject: () => void startScratch() })}
      renderTrigger={(label) => (
        <ComboboxTrigger
          render={<ComposerControl size="xs" />}
          aria-label={gt`Project: ${{ project: label }}`}
          data-draft-project-trigger=""
          className={cn("min-w-0 flex-initial justify-start", !isScratchDraft && "max-w-[48%]")}
        >
          {isScratchDraft ? (
            <MessageSquareDashedIcon aria-hidden className="size-3 shrink-0" />
          ) : (
            <ProjectFavicon project={project} className="size-3.5 shrink-0" />
          )}
          <ComposerContextLabel>{label}</ComposerContextLabel>
          <ChevronDownIcon aria-hidden className="size-3 shrink-0 opacity-60" />
        </ComboboxTrigger>
      )}
    />
  );
}
