/* oxlint-disable t3code/no-untranslated-copy -- Freefall is ours alone and stays English */
import { Button } from "~/components/ui/button";
import {
  Dialog,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogPanel,
  DialogPopup,
  DialogTitle,
} from "~/components/ui/dialog";
import { toastManager } from "~/components/ui/toast";
import { cn } from "~/lib/utils";
import { useBuiltInOn } from "../builtIn";
import { FaceCanvas } from "./ChatFace";
import { type Face, FACE_COLORS, FACE_SHAPES, faceOf } from "./facePainter";
import { chooseFace, closeFacePicker, useFace, useFacePicker } from "./faceStore";

/** "Change face…" in the menu of a chat. */
export function FacePicker() {
  const choosing = useFacePicker();
  const on = useBuiltInOn("faces");
  return (
    <Dialog open={on && choosing !== null} onOpenChange={(open) => open || closeFacePicker()}>
      <DialogPopup className="max-w-sm">
        {choosing ? <Choices threadId={choosing.threadId} title={choosing.title} /> : null}
      </DialogPopup>
    </Dialog>
  );
}

function Choices({ threadId, title }: { readonly threadId: string; readonly title: string }) {
  const face = useFace(threadId);
  const choose = (next: Face | null) =>
    void chooseFace(threadId, next).catch(() =>
      toastManager.add({ type: "error", title: "The face is not saved on your other devices" }),
    );
  return (
    <>
      <DialogHeader>
        <DialogTitle>Face of this chat</DialogTitle>
        <DialogDescription>{title}</DialogDescription>
      </DialogHeader>
      <DialogPanel>
        <div className="flex flex-col gap-5">
          <div role="group" aria-label="Face" className="grid grid-cols-5 gap-2">
            {FACE_SHAPES.map((shape) => (
              <button
                key={shape}
                type="button"
                aria-label={shape}
                aria-pressed={shape === face.shape}
                className={cn(
                  "flex aspect-square cursor-pointer items-center justify-center rounded-lg outline-none hover:bg-fill-hover focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset",
                  shape === face.shape && "bg-fill-hover",
                )}
                onClick={() => choose({ ...face, shape })}
              >
                <FaceCanvas face={{ ...face, shape }} className="size-10" />
              </button>
            ))}
            <button
              type="button"
              aria-label="Surprise me"
              className="flex aspect-square cursor-pointer items-center justify-center rounded-lg text-xl text-muted-foreground outline-none hover:bg-fill-hover focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset"
              onClick={() => choose(faceOf(`${threadId}${Math.random()}`))}
            >
              ?
            </button>
          </div>
          <div role="group" aria-label="Color" className="flex justify-between px-1">
            {FACE_COLORS.map((color, index) => (
              <button
                key={color}
                type="button"
                aria-label={`Color ${index + 1}`}
                aria-pressed={index === face.color}
                className={cn(
                  "size-6 cursor-pointer rounded-full outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset",
                  index === face.color && "inset-ring-2 inset-ring-foreground",
                )}
                style={{ backgroundColor: color }}
                onClick={() => choose({ ...face, color: index })}
              />
            ))}
          </div>
        </div>
      </DialogPanel>
      <DialogFooter>
        <Button variant="ghost" onClick={() => choose(null)}>
          First face back
        </Button>
        <Button onClick={closeFacePicker}>Done</Button>
      </DialogFooter>
    </>
  );
}
