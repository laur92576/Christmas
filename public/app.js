import { world } from "./world.js";
import { camera } from "./hands.js";
import { panel } from "./panel.js";
const $ = (id) => document.getElementById(id),
  ctx = $("fx").getContext("2d"),
  dialog = document.querySelector("dialog"),
  audio = new Audio(),
  rand = Math.random,
  pi = Math.PI;
let W, H, dpr;
function resize() {
  W = innerWidth;
  H = innerHeight;
  dpr = Math.min(1.6, devicePixelRatio);
  ctx.canvas.width = W * dpr;
  ctx.canvas.height = H * dpr;
  ctx.scale(dpr, dpr);
}
resize();
addEventListener("resize", resize);
let data,
  draw,
  mode = "",
  zoom = 1,
  angle = 0,
  stars = [],
  dust = [],
  held,
  hover,
  tipTimer,
  last = 0,
  typed,
  hand,
  mouse = {},
  finger,
  showing = false;
const snow = Array.from({ length: 380 }, () => [rand(), rand(), rand()]);
export function tip(msg, ms = 4200) {
  clearTimeout(tipTimer);
  $("tip").hidden = false;
  $("tip").textContent = msg;
  tipTimer = setTimeout(() => ($("tip").hidden = true), ms);
}
export async function post(url, obj) {
  const files = obj instanceof FormData;
  const res = await fetch("/" + url, {
    method: "POST",
    headers: {
      "X-Gift": "1",
      ...(files ? {} : { "Content-Type": "application/json" }),
    },
    body: files ? obj : JSON.stringify(obj),
  });
  if (!res.ok)
    throw Error(
      {
        401: "口令不正确或登录已过期",
        403: "权限不足，请检查所有者密码和新密码长度",
        409: "内容已更新，请刷新后再编辑",
        429: "尝试过多，请稍后重试",
        502: "无法读取云端数据，请检查 Supabase 配置",
        503: "请检查 Vercel 的五个环境变量和口令设置",
      }[res.status] || "请检查文件格式、大小或网络连接",
    );
  return res.json();
}
function setContent(d) {
  data = d;
  if (d.music && audio.dataset.song !== d.music) {
    audio.src = d.music.startsWith("blob:") ? d.music : "/media/" + d.music;
    audio.dataset.song = d.music;
  }
  let pool = [
    ...d.photos.map((photo) => ({ photo })),
    ...d.texts.map((text) => ({ text })),
  ];
  for (let i = pool.length - 1; i > 0; i--) {
    let j = Math.floor(rand() * (i + 1));
    [pool[i], pool[j]] = [pool[j], pool[i]];
  }
  let cols = Math.ceil(Math.sqrt((pool.length * W) / H)),
    rows = Math.ceil(pool.length / cols);
  const slots = pool.map((_, i) => ({
    u: ((i % cols) + 0.23 + rand() * 0.54) / cols - 0.5,
    v: (Math.floor(i / cols) + 0.23 + rand() * 0.54) / rows - 0.5,
    z: rand(),
    seed: rand() * 6,
  }));
  // Rank projected positions at normal zoom, compensating for the toolbar offset.
  const distance = ({ u, v, z }) => {
    const depth = 0.93 + z * 0.1;
    return Math.hypot(u * depth, v * 0.8 * depth - 0.04);
  };
  slots.sort((a, b) => distance(a) - distance(b));
  // Stable grouping keeps the shuffled order within each type.
  pool.sort((a, b) => Number("photo" in b) - Number("photo" in a));
  stars = slots.map((slot, i) => ({ ...slot, ...pool[i] }));
}
$("gate").onsubmit = async (e) => {
  e.preventDefault();
  try {
    let d = await post("login", { role: "guest", password: $("secret").value });
    draw ??= world($("scene"));
    setContent(d);
    $("secret").value = "";
    document.body.classList.add("open");
    document.querySelector("nav").hidden = false;
    burst(W / 2, H * 0.42);
    switchTo("tree");
    tip(
      "握拳旋转 · 张开手掌进入星空 · 捏合摘星\n双手比心送祝福 · 比耶放烟花 · 双手缩放\n点击下方「手势」启用摄像头，也可直接触控",
      6400,
    );
  } catch (err) {
    $("error").textContent = err.message;
  }
};
function music() {
  if (!data?.music) return tip("暂无音乐");
  audio.play().catch(() => tip("请点右上角音乐按钮开始播放"));
}
audio.onplay = () => {
  $("sound").innerHTML = '<i data-lucide="volume-2"></i>';
  lucide.createIcons();
};
audio.onpause = () => {
  $("sound").innerHTML = '<i data-lucide="volume-x"></i>';
  lucide.createIcons();
};
$("sound").onclick = () => (audio.paused ? music() : audio.pause());
function switchTo(next) {
  if (next === mode) return;
  mode = next;
  document.body.dataset.mode = mode;
  zoom = 1;
  release();
  for (let s of stars) s.busy = false;
  hover = null;
  clearInterval(typed);
  $("wish").textContent = "";
  $("cards").replaceChildren();
  for (let k of ["tree", "space", "heart"])
    $(k).classList.toggle("active", k === mode);
  if (mode === "space") tip("靠近明亮的星星，捏合或轻点摘取", 2600);
  if (mode === "heart") {
    audio.currentTime = 0;
    music();
    fireworks();
    let i = 0;
    typed = setInterval(() => {
      if (i >= data.message.length) return clearInterval(typed);
      $("wish").textContent += data.message[i++];
    }, 110);
  }
}
for (let id of ["tree", "space", "heart"]) $(id).onclick = () => switchTo(id);
function burst(x, y, color = "#ffe39d", n = 145) {
  for (let i = 0; i < n; i++) {
    let a = rand() * 2 * pi,
      v = rand() * 235 + 28;
    dust.push({
      x,
      y,
      vx: v * Math.sin(a),
      vy: v * Math.cos(a),
      life: 0.6 + rand(),
      color,
    });
  }
}
function fireworks() {
  for (let i = 0; i < 8; i++)
    setTimeout(
      () =>
        burst(
          W * (0.1 + rand() * 0.8),
          H * (0.1 + 0.52 * rand()),
          ["#ffb9ce", "#ffe19b", "#9ceaff"][i % 3],
        ),
      i * 280,
    );
}
$("fire").onclick = fireworks;
function glow(x, y, r, alpha = 1) {
  ctx.globalAlpha = Math.min(1, Math.max(0, alpha));
  const grad = ctx.createRadialGradient(x, y, 0, x, y, r);
  grad.addColorStop(0, "#fffef3");
  grad.addColorStop(0.12, "#ffe7ac");
  grad.addColorStop(0.35, "#ffc55460");
  grad.addColorStop(1, "#ffc55400");
  ctx.fillStyle = grad;
  ctx.fillRect(x - r, y - r, 2 * r, 2 * r);
  ctx.globalAlpha = 1;
}
function sparkle(x, y, r, a, top = false) {
  glow(x, y, r * 2.5, a);
  ctx.globalAlpha = Math.max(0, Math.min(1, a));
  ctx.beginPath();
  let n = top ? 5 : 4;
  for (let i = 0; i < n * 2; i++) {
    let l = i % 2 ? r * (top ? 0.46 : 0.15) : r;
    ctx.lineTo(x + Math.sin((i * pi) / n) * l, y - Math.cos((i * pi) / n) * l);
  }
  ctx.closePath();
  ctx.fillStyle = top ? "#ffe28a" : "#fffaeb";
  ctx.fill();
  ctx.globalAlpha = 1;
}
function words(card, text) {
  let canvas = document.createElement("canvas");
  canvas.width = 1100;
  canvas.height = 280;
  card.append(canvas);
  const g = canvas.getContext("2d", { willReadFrequently: true });
  g.font = "bold 70px serif";
  g.textAlign = "center";
  g.fillStyle = "#ffe4a1";
  const lines = text.split("\n");
  lines.forEach((l, i) =>
    g.fillText(l, 550, 163 + 90 * (i - (lines.length - 1) / 2), 1060),
  );
  let pixels = g.getImageData(0, 0, 1100, 280).data,
    pts = [];
  for (let x = 0; x < 1100; x += 3)
    for (let y = 0; y < 280; y += 3)
      if (pixels[(y * 1100 + x) * 4 + 3])
        pts.push([x, y, rand() * 800 - 400, rand() * 340 - 170]);
  let start = performance.now();
  function paint(t) {
    let f = Math.max(0, 1 - (t - start) / 820) ** 3;
    g.clearRect(0, 0, 1100, 280);
    for (let [x, y, dx, dy] of pts)
      g.fillRect(x + dx * f, y + dy * f, 2.65, 2.65);
    if (f) requestAnimationFrame(paint);
  }
  requestAnimationFrame(paint);
}
function aim(x, y, pose) {
  const previous =
    finger?.camera && performance.now() - finger.time < 180 ? hover : null;
  finger = { x, y, time: performance.now(), camera: pose !== undefined };
  hover = null;
  let best = Math.max(32, Math.min(W, H) * 0.064);
  if (pose !== undefined) best *= 1.3;
  if (mode === "space" && !held) {
    // Closing the fingers moves the index tip away from the highlighted star.
    if (
      pose === "pinch" &&
      previous &&
      !previous.busy &&
      Math.hypot(previous.x - x, previous.y - y) < best * 1.55
    )
      hover = previous;
    else
      for (let s of stars) {
        let d = Math.hypot(x - s.x, y - s.y);
        if (d < best && !s.busy) {
          hover = s;
          best = d;
        }
      }
  }
  if (held) {
    held.el.style.left =
      Math.max(
        held.el.offsetWidth / 2,
        Math.min(W - held.el.offsetWidth / 2, x),
      ) + "px";
    held.el.style.top =
      Math.max(
        held.el.offsetHeight / 2,
        Math.min(H - held.el.offsetHeight / 2, y),
      ) + "px";
  }
}
function grab() {
  if (!hover || held || mode !== "space") return false;
  let s = hover,
    el = document.createElement("div");
  el.className = "card";
  held = { el, s };
  s.busy = el;
  $("cards").append(el);
  if (s.photo) {
    let img = new Image();
    img.src = s.photo.startsWith("blob:") ? s.photo : "/media/" + s.photo;
    el.append(img);
    img.onload = () => {
      if (held?.el === el) aim(finger.x, finger.y);
      else {
        let b = el.getBoundingClientRect();
        el.style.left =
          Math.min(
            W - b.width / 2,
            Math.max(b.width / 2, parseFloat(el.style.left)),
          ) + "px";
        el.style.top =
          Math.min(
            H - b.height / 2,
            Math.max(b.height / 2, parseFloat(el.style.top)),
          ) + "px";
      }
    };
  } else words(el, s.text);
  aim(s.x, s.y);
  return true;
}
function release() {
  if (!held) return;
  let { el, s } = held;
  held = null;
  setTimeout(() => {
    if (s.busy === el) s.busy = false;
    if (!el.isConnected) return;
    const b = el.getBoundingClientRect();
    for (let i = 0; i < 50; i++)
      burst(b.x + rand() * b.width, b.y + rand() * b.height, "#ffdf95", 5);
    el.animate(
      [{ opacity: 1 }, { opacity: 0, filter: "blur(15px)" }],
      800,
    ).finished.then(() => el.remove());
  }, 5000);
}
function frame(now) {
  requestAnimationFrame(frame);
  let t = now / 1000,
    dt = Math.min(0.055, t - last);
  last = t;
  ctx.clearRect(0, 0, W, H);
  if (draw) {
    if (!held && !Object.keys(mouse).length) angle += dt * 0.17;
    let [tree, y, space] = draw(t, mode, angle, zoom, dt);
    if (tree > 0.01)
      sparkle(W / 2, y, Math.min(W * 0.052, H * 0.047) * zoom, tree, true);
    if (space > 0.08)
      for (let s of stars) {
        if (s.busy) continue;
        let hot = hover === s;
        if (!hot || !s.x || !finger || now - finger.time > 650) {
          let d = zoom * (0.93 + s.z * 0.1);
          s.x = W * (0.5 + s.u * d + 0.012 * Math.sin(t * 0.32 + s.seed));
          s.y =
            H * (0.46 + s.v * 0.8 * d + 0.012 * Math.cos(t * 0.27 + s.seed));
        }
        sparkle(
          s.x,
          s.y,
          (hot ? 19 : 5 + s.z * 6 + Math.sin(t * 2 + s.seed)) * Math.sqrt(zoom),
          space,
        );
      }
    if (finger && now - finger.time < 480) {
      let x = hover ? finger.x * 0.65 + hover.x * 0.35 : finger.x,
        y = hover ? finger.y * 0.65 + hover.y * 0.35 : finger.y;
      glow(x, y, 18);
      dust.push({ x, y, vx: 0, vy: 0, life: 0.35, color: "#ffe899" });
    }
    for (let el of $("cards").children) {
      if (!el.querySelector("img")) continue;
      let b = el.getBoundingClientRect();
      for (let i = 0; i < 65; i++) {
        let f = (i / 65 + t * 0.07) % 1;
        glow(
          b.left + b.width * (i % 2 ? f : (i % 4) / 2),
          b.top + b.height * (i % 2 ? ((i % 4) - 1) / 2 : f),
          rand() * 7,
        );
      }
    }
  }
  ctx.fillStyle = "white";
  for (let [x, y, z] of snow) {
    ctx.globalAlpha = 0.2 + 0.55 * z;
    ctx.beginPath();
    ctx.arc(
      (x * W + Math.sin(t * 0.37 + z * 50) * 20 + W) % W,
      (y * H + t * (4 + z * z * 35)) % H,
      z * z * 1.55 + 0.28,
      0,
      pi * 2,
    );
    ctx.fill();
  }
  dust = dust.filter((p) => {
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    p.vy += 70 * dt;
    p.life -= dt;
    ctx.globalAlpha = Math.min(1, Math.max(0, p.life));
    ctx.fillStyle = p.color;
    ctx.fillRect(p.x, p.y, 2.4, 2.4);
    return p.life > 0;
  });
  ctx.globalAlpha = 1;
}
requestAnimationFrame(frame);
function scale(f) {
  zoom = Math.min(2.6, Math.max(0.5, zoom * f));
  hover = null;
}
const pad = $("scene"),
  distance = () => {
    let [a, b] = Object.values(mouse);
    return b ? Math.hypot(a.x - b.x, a.y - b.y) : 0;
  };
pad.onpointerdown = (e) => {
  pad.setPointerCapture(e.pointerId);
  mouse[e.pointerId] = { x: e.clientX, y: e.clientY };
  if (distance()) release();
  else {
    aim(e.clientX, e.clientY);
    grab();
  }
};
pad.onpointermove = (e) => {
  let p = mouse[e.pointerId],
    old = distance();
  if (p) {
    if (!old) angle += (e.clientX - p.x) * 0.012;
    p.x = e.clientX;
    p.y = e.clientY;
    if (old) scale(distance() / old);
  }
  aim(e.clientX, e.clientY);
};
pad.onpointerup = pad.onpointercancel = (e) => {
  delete mouse[e.pointerId];
  release();
  hover = null;
};
pad.onwheel = (e) => scale(Math.exp(-e.deltaY * 0.001));
let selectedCamera = "";
const picker = $("cameraPicker");
async function chooseCamera(message) {
  const list = $("cameraList");
  list.replaceChildren(new Option("浏览器默认摄像头", ""));
  try {
    const sources = await navigator.mediaDevices.enumerateDevices();
    for (const source of sources) {
      if (source.kind === "videoinput" && source.deviceId)
        list.add(
          new Option(source.label || "摄像头 " + list.length, source.deviceId),
        );
    }
  } catch {}
  list.selectedIndex = Math.max(
    0,
    Array.from(list.options).findIndex((o) => o.value === selectedCamera),
  );
  if (!selectedCamera && list.length === 2) list.selectedIndex = 1;
  $("cameraReason").textContent = message;
  $("tip").hidden = true;
  if (!dialog.open) picker.showModal();
  else tip(message, 15000);
}
$("cameraCancel").onclick = () => picker.close();
$("cameraRetry").onclick = () => {
  selectedCamera = $("cameraList").value;
  picker.close();
  $("cam").click();
};
$("cam").onclick = async () => {
  if (hand) {
    hand();
    tip("摄像头已关闭", 1500);
    hand = null;
    $("cam").classList.remove("active");
    release();
    return;
  }
  $("cam").disabled = true;
  tip("正在连接摄像头…", 30000);
  try {
    hand = await camera({
      deviceId: selectedCamera,
      progress: tip,
      failed: (message) => {
        hand = null;
        $("cam").classList.remove("active");
        release();
        tip(message, 15000);
      },
      aim,
      grab,
      release,
      scale,
      switchTo,
      fireworks,
      rotate: (x) => (angle += x * 6),
      paused: () => dialog.open,
    });
    $("cam").classList.add("active");
    tip("已开启手势识别，试试张开手掌");
  } catch (e) {
    console.warn(e);
    if (
      e.stage === "camera" &&
      [
        "AbortError",
        "NotReadableError",
        "NotFoundError",
        "TrackStartError",
        "OverconstrainedError",
      ].includes(e.cause?.name)
    )
      await chooseCamera(e.message);
    else tip(e.message, 15000);
  } finally {
    $("cam").disabled = false;
  }
};
panel({
  dialog,
  post,
  get: () => data,
  setContent,
  preview: () => {
    switchTo("tree");
    switchTo("space");
  },
});

window.addEventListener("pagehide", () => {
  if (!hand) return;
  hand();
  hand = null;
  $("cam").classList.remove("active");
  release();
});
