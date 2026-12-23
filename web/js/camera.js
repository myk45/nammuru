/* Taking a photo with a computer's camera. Phones use their own camera app instead: see photoRow in view-place.js. */
import { box, el, toast } from "./dom.js";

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
