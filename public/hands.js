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
// Let the browser choose its default camera if the preferred stream fails.
export async function openCamera(devices, deviceId) {
  if (!devices?.getUserMedia)
    throw new DOMException("Camera API unavailable", "NotSupportedError");
  const selected = deviceId ? { deviceId: { exact: deviceId } } : {};
  try {
    return await devices.getUserMedia({
      audio: false,
      video: {
        ...(deviceId ? selected : { facingMode: { ideal: "user" } }),
        width: { ideal: 640 },
        height: { ideal: 480 },
      },
    });
  } catch (error) {
    if (
      ![
        "NotReadableError",
        "AbortError",
        "OverconstrainedError",
        "NotFoundError",
        "TrackStartError",
      ].includes(error.name)
    )
      throw error;
    await new Promise((resolve) =>
      setTimeout(resolve, error.name === "AbortError" ? 1200 : 450),
    );
    const video =
      error.name === "AbortError"
        ? {
            ...selected,
            width: { ideal: 320 },
            height: { ideal: 240 },
            frameRate: { ideal: 15 },
          }
        : deviceId
          ? selected
          : true;
    return devices.getUserMedia({ video, audio: false });
  }
}

export function cameraMessage(stage, error) {
  if (stage === "model") return "手势模型加载失败，请检查网络并重试（M1）";
  if (stage === "play")
    return "已连接摄像头，但画面未启动，请点击「手势」重试（V1）";
  if (stage === "track")
    return "手势识别中断，请关闭其他占用显卡的网页后重试（M2）";
  if (stage === "ended")
    return "摄像头连接已中断，请重新连接并点击「手势」（C4）";
  const messages = {
    AbortError:
      "浏览器中断了摄像头启动（C6）。请关闭其他视频应用和旧预览页，再选择摄像头。",
    NotAllowedError: "浏览器或系统限制了摄像头，请检查网站和系统权限（C1）",
    NotFoundError: "未找到摄像头，请检查连接和浏览器默认摄像头（C2）",
    NotReadableError:
      "摄像头无法启动，可能被占用。请关闭其他视频应用或预览页后重试（C3）",
    NotSupportedError:
      "当前页面无法调用摄像头，请在 Chrome 或 Edge 中直接打开 HTTPS 网址（C5）",
  };
  return (
    messages[error.name] ||
    "摄像头启动失败（" + error.name + "），请点击「手势」重试"
  );
}
export async function camera(api) {
  const video = document.createElement("video");
  let model,
    stop = false,
    stage = "camera";
  video.playsInline = true;
  video.muted = true;
  function close() {
    if (stop) return;
    stop = true;
    video.srcObject?.getTracks().forEach((t) => t.stop());
    video.srcObject = null;
    model?.close();
  }
  try {
    video.srcObject = await openCamera(navigator.mediaDevices, api.deviceId);
    stage = "play";
    let timer;
    try {
      await Promise.race([
        video.play(),
        new Promise((_, reject) => {
          timer = setTimeout(() => reject(Error("video timeout")), 10000);
        }),
      ]);
    } finally {
      clearTimeout(timer);
    }
    stage = "model";
    api.progress("摄像头已连接，正在加载手势模型…", 60000);
    const pending = loadModel();
    try {
      model = await Promise.race([
        pending,
        new Promise((_, reject) => {
          timer = setTimeout(() => reject(Error("model timeout")), 60000);
        }),
      ]);
    } catch (error) {
      pending.then((late) => late.close()).catch(() => {});
      throw error;
    } finally {
      clearTimeout(timer);
    }
    stage = "ended";
    const stream = video.srcObject.getVideoTracks()[0];
    if (stream?.readyState !== "live") throw Error("stream ended");
    stream.addEventListener(
      "ended",
      () => fail("ended", Error("stream ended")),
      { once: true },
    );
  } catch (error) {
    close();
    throw Object.assign(
      new Error(cameraMessage(stage, error), { cause: error }),
      { stage },
    );
  }
  function fail(stage, error) {
    if (stop) return;
    close();
    api.failed(cameraMessage(stage, error));
  }
  let last = 0,
    frameTime = -1;
  const track = createTracker(api);
  function loop(t) {
    if (stop) return;
    requestAnimationFrame(loop);
    if (
      t - last < 45 ||
      api.paused() ||
      video.readyState < 2 ||
      frameTime === video.currentTime
    )
      return;
    last = t;
    frameTime = video.currentTime;
    try {
      track(
        model.detectForVideo(video, t).landmarks,
        t,
        innerWidth,
        innerHeight,
      );
    } catch (error) {
      fail("track", error);
    }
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
