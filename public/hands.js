const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
export async function loadModel() {
  const { FilesetResolver, HandLandmarker } =
    await import("/vision/vision_bundle.mjs");
  return HandLandmarker.createFromOptions(
    await FilesetResolver.forVisionTasks("/vision/wasm"),
    {
      baseOptions: { modelAssetPath: "/hand.task" },
      runningMode: "VIDEO",
      numHands: 2,
    },
  );
}
export async function camera(api) {
  let video = document.createElement("video"),
    model,
    stop = false;
  video.playsInline = true;
  video.muted = true;
  function close() {
    stop = true;
    video.srcObject?.getTracks().forEach((t) => t.stop());
    model?.close();
  }
  try {
    video.srcObject = await navigator.mediaDevices.getUserMedia({
      video: { facingMode: "user", width: 640 },
    });
    await video.play();
    model = await loadModel();
  } catch (err) {
    close();
    throw err;
  }
  let last = 0;
  const track = createTracker(api);
  function loop(t) {
    if (stop) return;
    requestAnimationFrame(loop);
    if (t - last < 45 || api.paused() || video.readyState < 2) return;
    last = t;
    track(model.detectForVideo(video, t).landmarks, t, innerWidth, innerHeight);
  }
  requestAnimationFrame(loop);
  return close;
}

export function createTracker(api) {
  let pose = "",
    stable = "",
    since = 0,
    span = 0,
    x,
    missing = 0,
    grabbed = false;
  return function track([a, b], t, width, height) {
    if (!a) {
      if (++missing === 4) {
        api.release();
        span = 0;
        stable = pose = "";
        grabbed = false;
        x = null;
      }
      return;
    }
    missing = 0;
    let unit = dist(a[0], a[9]),
      next = "";
    if (b) {
      let d = dist(a[9], b[9]);
      if (
        dist(a[8], b[8]) < unit * 0.78 &&
        dist(a[4], b[4]) < unit * 0.85 &&
        a[8].y < a[4].y
      ) {
        next = "heart";
        span = 0;
      } else {
        if (span > 0.05) api.scale(d / span);
        span = d;
        next = "zoom";
      }
    } else {
      span = 0;
      next = singleHandPose(a, stable === "pinch" ? stable : pose);
      api.aim((1 - a[8].x) * width, a[8].y * height, next);
      if (next === "tree" && stable === "tree" && x != null)
        api.rotate(x - a[9].x);
      x = a[9].x;
    }
    if (next !== pose) {
      pose = next;
      since = t;
    }
    if (next !== stable && t - since >= (next === "pinch" ? 40 : 180)) {
      if (stable === "pinch") api.release();
      stable = next;
      grabbed = false;
      if (next === "fire") api.fireworks();
      if (["heart", "tree", "space"].includes(next)) api.switchTo(next);
    }
    // Retry a missed target while closed, but never pick twice per pinch.
    if (next === "pinch" && stable === "pinch" && !grabbed)
      grabbed = api.grab();
  };
}
// A pinch can leave all four fingers bent. Check where the index tip
// sits relative to the palm before interpreting that pose as a fist.
export function singleHandPose(a, stable) {
  const unit = dist(a[0], a[9]);
  const up = [8, 12, 16, 20].map(
    (i) => dist(a[i], a[0]) > 1.13 * dist(a[i - 2], a[0]),
  );
  const pinched = dist(a[8], a[4]) < unit * (stable === "pinch" ? 0.56 : 0.41);
  if (pinched && (up.some(Boolean) || dist(a[8], a[0]) > 1.09 * unit))
    return "pinch";
  if (!up.some(Boolean)) return "tree";
  if (up.every(Boolean)) return "space";
  if (up[0] && up[1] && !up[2] && !up[3]) return "fire";
  return "";
}
