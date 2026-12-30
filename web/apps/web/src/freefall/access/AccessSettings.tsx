/* oxlint-disable t3code/no-untranslated-copy -- Freefall is ours alone and stays English */
import type { RuntimeMode } from "@t3tools/contracts";
import { useMessages } from "gt-react";

import { CircleCheckIcon } from "~/classicIcons";
import { runtimeModeConfig } from "~/components/chat/runtimeModeConfig";
import { usePermissionStatus } from "~/components/permissions/usePermissionStatus";
import { SettingsRow, SettingsSection } from "~/components/settings/settingsLayout";
import { useSearchableSetting } from "~/components/settings/settingsSearch";
import {
  useScopedSettings,
  useScopedSettingsMixed,
  useUpdateScopedSettings,
} from "~/components/settings/useScopedSettings";
import { Button } from "~/components/ui/button";
import {
  Select,
  SelectItem,
  SelectPopup,
  SelectTrigger,
  SelectValue,
} from "~/components/ui/select";
import { toastManager } from "~/components/ui/toast";
import { isMacPlatform } from "~/lib/utils";
import { ensureLocalApi } from "~/localApi";

/** From everything to nothing without a question. The names are those of the message box. */
const MODES: readonly { readonly mode: RuntimeMode; readonly says: string }[] = [
  { mode: "full-access", says: "Agents do everything without asking you." },
  { mode: "auto", says: "Agents do everyday things, and ask before anything risky." },
  { mode: "auto-accept-edits", says: "Agents change files, and ask before the rest." },
  { mode: "approval-required", says: "Agents ask before every command and change." },
];

/** Settings > General: what Freefall may do without asking, and what the Mac lets it do. */
export function AccessSettings() {
  return (
    <SettingsSection id="access" title="Access">
      <ModeRow />
      {window.desktopBridge && isMacPlatform(navigator.platform) ? <MacRow /> : null}
    </SettingsSection>
  );
}

function ModeRow() {
  const m = useMessages();
  const setting = useSearchableSetting();
  const { defaultRuntimeMode: mode } = useScopedSettings();
  const mixed = useScopedSettingsMixed(["defaultRuntimeMode"]);
  const update = useUpdateScopedSettings();
  const { icon: Icon, label } = runtimeModeConfig[mode];
  return (
    <SettingsRow
      serverScoped
      settingKeys={["defaultRuntimeMode"]}
      mixed={mixed}
      {...setting("agent-access")}
      description={`${MODES.find((entry) => entry.mode === mode)?.says ?? ""} For new chats; in a chat you change it below the message.`}
      control={
        <Select
          value={mixed ? null : mode}
          onValueChange={(next) => {
            if (next) update({ defaultRuntimeMode: next });
          }}
        >
          <SelectTrigger size="sm" aria-label="What agents may do">
            {mixed ? null : <Icon className="size-3.5 shrink-0 text-muted-foreground" />}
            <SelectValue>{mixed ? "Mixed" : m(label)}</SelectValue>
          </SelectTrigger>
          <SelectPopup align="end" alignItemWithTrigger={false}>
            {MODES.map((entry) => {
              const option = runtimeModeConfig[entry.mode];
              return (
                <SelectItem key={entry.mode} value={entry.mode} className="min-w-64">
                  <div className="grid gap-0.5">
                    <span className="inline-flex items-center gap-1.5 font-medium">
                      <option.icon className="size-3.5 shrink-0 text-muted-foreground" />
                      {m(option.label)}
                    </span>
                    <span className="text-xs leading-4 text-muted-foreground">{entry.says}</span>
                  </div>
                </SelectItem>
              );
            })}
          </SelectPopup>
        </Select>
      }
    />
  );
}

/** macOS asks for each folder by itself, whatever Freefall may do. Only its own switch stops that. */
function MacRow() {
  const setting = useSearchableSetting();
  const { status } = usePermissionStatus(
    async () => ({
      files: (await window.desktopBridge?.checkSystemPermission("full-disk-access")) === true,
    }),
    { files: false },
  );
  const open = () =>
    void ensureLocalApi()
      .shell.openSystemSettings("full-disk-access")
      .catch(() =>
        toastManager.add({
          type: "error",
          title: "Could not open System Settings",
          description: "Open it yourself: Privacy & Security > Full Disk Access > Freefall.",
        }),
      );
  return (
    <SettingsRow
      {...setting("mac-access")}
      description={
        status.files
          ? "Your Mac does not ask for folders any more. Your files, disks and other apps' files are open to Freefall and its agents."
          : "Your Mac asks you for every new folder. Turn Freefall on in the list that opens, and it stops asking."
      }
      control={
        status.files ? (
          <div className="flex items-center gap-2.5">
            <span role="status" className="flex items-center gap-1 text-xs text-success">
              <CircleCheckIcon className="size-4" aria-hidden />
              Full access
            </span>
            <Button size="xs" variant="ghost" onClick={open}>
              Change
            </Button>
          </div>
        ) : (
          <Button size="sm" variant="outline" onClick={open}>
            Give full access
          </Button>
        )
      }
    />
  );
}
