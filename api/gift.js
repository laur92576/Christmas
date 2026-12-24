import { createClient } from "@supabase/supabase-js";
import { createHmac, randomUUID, timingSafeEqual } from "node:crypto";
import { SignJWT, jwtVerify } from "jose";
import { check, hash } from "../auth.js";

const extensions = new Map([
  ["image/jpeg", "jpg"],
  ["image/png", "png"],
  ["image/webp", "webp"],
  ["audio/mpeg", "mp3"],
]);
const attempts = new Map();
function limited(ip) {
  const now = Date.now();
  if (attempts.size > 5000)
    for (const [key, v] of attempts) if (v.end <= now) attempts.delete(key);
  let v = attempts.get(ip);
  if (!v || v.end <= now)
    attempts.set(ip, (v = { end: now + 60000, count: 0 }));
  return ++v.count > 20;
}
function validName(name, music) {
  return (
    typeof name === "string" &&
    (music ? /^[a-zA-Z0-9_-]+\.mp3$/ : /^[a-zA-Z0-9_-]+\.(jpg|png|webp)$/).test(
      name,
    )
  );
}
export default async function gift(req, res) {
  res.setHeader("Cache-Control", "private, no-store");
  res.setHeader("X-Content-Type-Options", "nosniff");
  const end = (code) => res.status(code).end();
  const { action, name } = req.query;
  const {
    SUPABASE_URL: url,
    SUPABASE_SECRET_KEY: key,
    GUEST_PASSWORD: guest,
    OWNER_PASSWORD: owner,
    ADMIN_PASSWORD: admin,
  } = process.env;
  if (
    !url ||
    !key ||
    !guest ||
    !owner ||
    !admin ||
    new Set([guest, admin, owner]).size !== 3
  )
    return end(503);
  const read = action === "media" || action === "content";
  if (
    read
      ? !["HEAD", "GET"].includes(req.method)
      : req.method !== "POST" || req.headers["x-gift"] !== "1"
  )
    return end(403);
  const body = req.body ?? {};
  if (
    ["login", "password"].includes(action) &&
    limited(req.headers["x-real-ip"] || req.socket?.remoteAddress)
  )
    return end(429);
  const digest = (value) => createHmac("sha256", key).update(value).digest();
  const matches = (input, secret) =>
    typeof input === "string" && timingSafeEqual(digest(input), digest(secret));
  const signing = digest("christmas-session:" + guest);
  let session;
  if (req.cookies?.gift) {
    try {
      session = (
        await jwtVerify(req.cookies.gift, signing, { algorithms: ["HS256"] })
      ).payload;
    } catch {}
  }
  if (!session && !(action === "login" && body.role === "guest"))
    return end(401);
  if (
    action === "login" &&
    body.role === "guest" &&
    !matches(body.password, guest)
  )
    return end(401);
  try {
    const client = createClient(url, key, {
      auth: {
        autoRefreshToken: false,
        persistSession: false,
        detectSessionInUrl: false,
      },
    });
    const bucket = client.storage.from("christmas-media");
    const table = () => client.from("christmas_state");
    const { data: row, error } = await table()
      .select("content,version,admin_hash")
      .eq("id", 1)
      .single();
    if (error || !row) return end(502);
    const c = row.content;
    const stamp = digest("admin:" + (row.admin_hash || admin)).toString("hex");
    async function cookie(isAdmin) {
      const jwt = await new SignJWT({ admin: isAdmin ? stamp : null })
        .setProtectedHeader({ alg: "HS256" })
        .setExpirationTime(isAdmin ? "2h" : "24h")
        .sign(signing);
      res.setHeader(
        "Set-Cookie",
        "gift=" + jwt + "; Path=/; Secure; HttpOnly; SameSite=Strict",
      );
    }
    async function update(fields) {
      const result = await table()
        .update({ ...fields, version: row.version + 1 })
        .eq("id", 1)
        .eq("version", row.version)
        .select("id");
      if (result.error) throw result.error;
      return result.data.length === 1;
    }
    if (action === "login") {
      if (body.role === "admin") {
        if (
          !(row.admin_hash
            ? check(body.password, row.admin_hash)
            : matches(body.password, admin))
        )
          return end(401);
      } else if (body.role !== "guest") return end(401);
      await cookie(body.role === "admin");
      return res.json(c);
    }
    if (action === "content") return res.json(c);
    if (action === "media") {
      if (
        !validName(name, name === c.music) ||
        !(c.photos.includes(name) || name === c.music)
      )
        return end(404);
      const link = await bucket.createSignedUrl(name, 600);
      if (link.error) return end(502);
      res.setHeader("Location", link.data.signedUrl);
      return end(307);
    }
    if (action === "lock") {
      await cookie(false);
      return res.json(true);
    }
    if (action === "password") {
      if (
        !matches(body.owner, owner) ||
        typeof body.password !== "string" ||
        body.password.length < 8 ||
        [guest, owner].includes(body.password)
      )
        return end(403);
      if (!(await update({ admin_hash: hash(body.password) }))) return end(409);
      await cookie(false);
      return res.json(true);
    }
    if (session.admin !== stamp) return end(403);
    if (action === "upload") {
      const ext = extensions.get(body.type);
      if (!ext) return end(400);
      const path = randomUUID() + "." + ext;
      const link = await bucket.createSignedUploadUrl(path);
      if (link.error) return end(502);
      return res.json({ path, url: link.data.signedUrl });
    }
    if (action !== "save") return end(404);
    const { photos, music, message, texts, rev } = body;
    if (rev !== c.rev) return end(409);
    if (
      !Array.isArray(photos) ||
      !photos.every((n) => validName(n, false)) ||
      (music !== "" && !validName(music, true)) ||
      typeof message !== "string" ||
      message.length > 150 ||
      !Array.isArray(texts) ||
      !texts.every((t) => typeof t === "string" && t.length <= 200)
    )
      return end(400);
    const added = [...photos, music].filter(
      (n) => n && n !== c.music && !c.photos.includes(n),
    );
    if (added.length > 30) return end(400);
    const found = await Promise.all(added.map((n) => bucket.exists(n)));
    if (found.some((result) => !result.data)) return end(400);
    const content = { photos, music, message, texts, rev: rev + 1 };
    if (!(await update({ content }))) return end(409);
    return res.json(content);
  } catch {
    return end(502);
  }
}
