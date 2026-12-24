/* Getting a photo: buttons for the camera and the gallery, and our own camera box for computers. */
import { BRIDGE } from "./config.js";
import { box, btn, el, toast } from "./dom.js";
import { icon } from "./icons.js";

const WHY = { NotAllowedError: "The camera is blocked. Allow it for this site, or choose a photo.", NotFoundError: "No camera was found. Choose a photo instead." };
/* Resolves to a picture, or null when cancelled or when there is no camera. */
export async function takePhoto() {
  let stream;
  try {
    stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: "environment", width: { ideal: 1920 } } });
    const video = el("video", { class: "camera", muted: true, playsinline: true, "aria-label": "Camera" });
    video.muted = true; video.srcObject = stream;
    await video.play();
    const canvas = await box("Take a photo", "", [video], [["Take photo", true, "main"], ["Cancel", null]], () => {
      const c = document.createElement("canvas");
      c.width = video.videoWidth; c.height = video.videoHeight;
      c.getContext("2d").drawImage(video, 0, 0);
      return c;
    });
    return canvas && await new Promise(ok => canvas.toBlob(ok, "image/jpeg", 0.95));
  } catch (e) { toast(WHY[e.name] || "The camera could not start. Choose a photo instead.", true); return null; }
  finally { if (stream) stream.getTracks().forEach(t => t.stop()); }   // turns the camera light off
}

/* The buttons to add a photo. got(file) is called with what was taken or chosen. */
export function photoButtons(got) {
  const picker = attrs => { const f = el("input", { type: "file", accept: "image/*", hidden: true, ...attrs, on: { change: () => { if (f.files[0]) got(f.files[0]); } } }); return f; };
  const file = picker();
  // The Android app's own chooser offers both the camera and the gallery.
  if (BRIDGE) return [btn([icon("Camera"), "Add photo"], "cam", () => file.click()), file];
  // Phone browsers may offer only the gallery unless asked for the camera. Computers ignore "capture", so they get our own camera box.
  const phone = matchMedia("(pointer: coarse)").matches, shot = phone && picker({ capture: "environment" });
  const take = btn([icon("Camera"), "Take photo"], "cam", async () => {
    if (phone) return shot.click();
    take.disabled = true;
    const picture = await takePhoto();
    take.disabled = false;
    if (picture) got(picture);
  });
  return [take, btn("Choose photo", "", () => file.click()), file, shot];
}
