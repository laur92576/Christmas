import express from "express";
import cookieParser from "cookie-parser";
import multer from "multer";
import { rateLimit } from "express-rate-limit";
import fs from "node:fs";
import { randomUUID } from "node:crypto";
import { check, hash } from "./auth.js";
const app = express(),
  sessions = new Map(),
  db = JSON.parse(fs.readFileSync("data/db.json")),
  c = db.content;
function save() {
  fs.writeFileSync("data/tmp.json", JSON.stringify(db), { mode: 0o600 });
  fs.renameSync("data/tmp.json", "data/db.json");
}
app.use(express.static("public"));
for (const [route, path] of Object.entries({
  three: "three/build",
  vision: "@mediapipe/tasks-vision",
  icons: "lucide/dist/umd",
}))
  app.use("/" + route, express.static("node_modules/" + path));
app.get("/hand.task", (q, r) =>
  r.sendFile(
    "node_modules/@beautinique/frontend-tryon-assets/models/hand_landmarker.task",
    { root: process.cwd() },
  ),
);
app.use(express.json(), cookieParser(), (q, r, next) => {
  r.set({
    "Cache-Control": "no-store",
    "X-Content-Type-Options": "nosniff",
    "Cross-Origin-Resource-Policy": "same-origin",
  });
  if (q.method === "POST" && q.get("X-Gift") !== "1") return r.sendStatus(403);
  let s = sessions.get(q.cookies.sid);
  if (s?.until > Date.now()) q.user = s;
  next();
});
const limit = rateLimit({ windowMs: 60000, limit: 20 });
app.post("/login", limit, (q, r) => {
  let { role, password } = q.body;
  if (
    !["guest", "admin"].includes(role) ||
    (role === "admin" && !q.user) ||
    !check(password, db[role])
  )
    return r.sendStatus(401);
  let sid = randomUUID();
  sessions.delete(q.cookies.sid);
  sessions.set(sid, { role, until: Date.now() + 86400000 });
  r.cookie("sid", sid, {
    httpOnly: true,
    sameSite: "strict",
    secure: process.env.NODE_ENV === "production",
  }).json(c);
});
app.use((q, r, next) => (q.user ? next() : r.sendStatus(401)));
app.get("/content", (q, r) => r.json(c));
app.get("/media/:name", (q, r) => {
  const name = q.params.name;
  if (![...c.photos, c.music].includes(name)) return r.sendStatus(404);
  r.sendFile(name, { root: process.cwd() + "/data", cacheControl: false });
});
app.post("/password", limit, (q, r) => {
  if (
    !check(q.body.owner, db.owner) ||
    typeof q.body.password !== "string" ||
    q.body.password.length < 8
  )
    return r.sendStatus(403);
  db.admin = hash(q.body.password);
  save();
  for (let s of sessions.values()) s.role = "guest";
  r.json(true);
});
app.post("/lock", (q, r) => {
  q.user.role = "guest";
  r.json(true);
});
const upload = multer({ limits: { fileSize: 20 * 1024 * 1024, files: 30 } });
app.post(
  "/save",
  (q, r, next) => (q.user.role === "admin" ? next() : r.sendStatus(403)),
  upload.array("files"),
  (q, r) => {
    const { photos, texts, message, music, rev } = JSON.parse(q.body.content);
    if (rev !== c.rev) return r.sendStatus(409);
    if (
      !texts.every((t) => typeof t === "string" && t.length <= 200) ||
      typeof message !== "string" ||
      message.length > 150
    )
      return r.sendStatus(400);
    const files = new Map();
    function resolve(name, audio = false) {
      if (audio ? name === c.music : c.photos.includes(name)) return name;
      if (!/^@\d+$/.test(name)) throw Error();
      const f = q.files[+name.slice(1)],
        ext = audio
          ? { "audio/mpeg": "mp3" }[f.mimetype]
          : { "image/png": "png", "image/jpeg": "jpg", "image/webp": "webp" }[
              f.mimetype
            ];
      if (!ext) throw Error();
      const id = randomUUID() + "." + ext;
      files.set(id, f.buffer);
      return id;
    }
    const data = {
      photos: photos.map((x) => resolve(x)),
      music: resolve(music, true),
      texts,
      message,
      rev: rev + 1,
    };
    for (let [id, b] of files) fs.writeFileSync("data/" + id, b);
    Object.assign(c, data);
    save();
    r.json(c);
  },
);
app.use((err, q, r, next) => r.sendStatus(400));
app.listen(process.env.PORT || 3000, "0.0.0.0");
