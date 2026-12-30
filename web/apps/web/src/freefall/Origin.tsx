/* oxlint-disable t3code/no-untranslated-copy -- Freefall is ours alone and stays English */
import { SettingsRow } from "~/components/settings/settingsLayout";
import license from "../../../../LICENSE?raw";
import { T3_NAME } from "./mode";
import { BASED_ON } from "./version";

/** Their rules for apps like ours (TRADEMARK.md): say it clearly, and keep their license with it. */
export function Origin() {
  return (
    <SettingsRow
      foldable
      title="Unofficial app"
      description={`Freefall is based on the source code of ${T3_NAME} ${BASED_ON}. It is not affiliated with, endorsed by, or maintained by T3 Tools, Inc.`}
    >
      <pre className="m-0 pt-3 font-sans text-xs whitespace-pre-wrap text-muted-foreground">
        {license.trim()}
      </pre>
    </SettingsRow>
  );
}
