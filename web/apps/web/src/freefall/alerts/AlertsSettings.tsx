/* oxlint-disable t3code/no-untranslated-copy -- Freefall is ours alone and stays English */
import { useEffect, useState } from "react";
import { useStore } from "zustand";

import { Button } from "~/components/ui/button";
import { Switch } from "~/components/ui/switch";
import { toastManager } from "~/components/ui/toast";
import {
  alertsStore,
  CAN_ALERT,
  followAlerts,
  phoneChoice,
  setUpPhone,
  tellAlerts,
  turnOffHere,
  turnOnHere,
} from "./alerts";

export const alertsFailed = (error: unknown) =>
  toastManager.add({
    type: "error",
    title: "That did not work",
    description: error instanceof Error ? error.message : String(error),
  });

export function useAlerts() {
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- asks the plugin program again and again while it is on the screen
  useEffect(followAlerts, []);
  return useStore(alertsStore, (state) => state.alerts);
}

/** In Settings > Plugins, under the switch of "Phone alerts". */
export function AlertsSettings() {
  const alerts = useAlerts();
  const [busy, setBusy] = useState(false);
  const run = (work: Promise<unknown>) => {
    setBusy(true);
    void work.catch(alertsFailed).finally(() => setBusy(false));
  };
  if (alerts === null) return null;
  const { phones, address } = alerts;
  return (
    <div className="flex flex-col gap-2 pt-3 text-sm">
      {CAN_ALERT ? <ThisPhone phones={phones} /> : null}
      {phones.map((phone) => (
        <div key={phone.id} className="flex min-h-7 items-center justify-between gap-4">
          <span className="min-w-0 truncate">
            {phone.name}
            <span className="ml-2 text-xs text-muted-foreground">
              {`since ${new Date(phone.added).toLocaleDateString("en", { day: "numeric", month: "long" })}`}
            </span>
          </span>
          <Button
            size="xs"
            variant="ghost"
            disabled={busy}
            aria-label={`Remove ${phone.name}`}
            onClick={() => run(tellAlerts("remove", { id: phone.id }))}
          >
            Remove
          </Button>
        </div>
      ))}
      <div className="flex flex-wrap items-center gap-2">
        <Button size="xs" variant="outline" onClick={() => setUpPhone(true)}>
          {phones.length === 0 ? "Set up a phone" : "Set up another phone"}
        </Button>
        {phones.length > 0 ? (
          <Button
            size="xs"
            variant="outline"
            disabled={busy}
            onClick={() => run(tellAlerts("test"))}
          >
            Send a test
          </Button>
        ) : null}
        {address.kind === "ready" ? (
          <Button
            size="xs"
            variant="ghost"
            disabled={busy}
            onClick={() => run(tellAlerts("close"))}
          >
            Close the phone address
          </Button>
        ) : null}
      </div>
      {address.kind === "ready" ? (
        <p className="text-xs break-words text-muted-foreground">
          {`Your devices open Freefall at ${address.address}`}
        </p>
      ) : null}
    </div>
  );
}

function ThisPhone({ phones }: { readonly phones: readonly { readonly id: string }[] }) {
  const [busy, setBusy] = useState(false);
  const choice = phoneChoice();
  const on = phones.some((phone) => phone.id === choice);
  return (
    <div className="flex min-h-7 items-center justify-between gap-4">
      <span>Alerts on this phone</span>
      <Switch
        size="sm"
        checked={on}
        disabled={busy}
        aria-label="Alerts on this phone"
        onCheckedChange={(next) => {
          setBusy(true);
          void (next ? turnOnHere() : turnOffHere())
            .catch(alertsFailed)
            .finally(() => setBusy(false));
        }}
      />
    </div>
  );
}
