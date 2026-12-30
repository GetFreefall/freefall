import { AlertsDialogs } from "./alerts/AlertsDialogs";
import { FacePicker } from "./faces/FacePicker";
import { FramesDialog } from "./frames/FramesDialog";
import { PluginMaker } from "./maker/PluginMaker";
import { PublishDialog } from "./publish/PublishDialog";

/** Windows of Freefall's own that can open from anywhere. */
export default function FreefallDialogs() {
  return (
    <>
      <FacePicker />
      <PluginMaker />
      <PublishDialog />
      <FramesDialog />
      <AlertsDialogs />
    </>
  );
}
