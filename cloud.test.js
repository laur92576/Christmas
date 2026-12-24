import test from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import gift from "./api/gift.js";

test("cloud permissions, signed media, concurrent edits, admin password rotation", async (t) => {
  const [guest, admin, owner, next] = Array.from({ length: 4 }, () =>
    randomUUID(),
  );
  Object.assign(process.env, {
    SUPABASE_URL: "https://example.supabase.co",
    SUPABASE_SECRET_KEY: randomUUID(),
    GUEST_PASSWORD: guest,
    ADMIN_PASSWORD: admin,
    OWNER_PASSWORD: owner,
  });
  let row = {
    version: 2,
    content: {
      photos: ["one.jpg"],
      music: "song.mp3",
      rev: 2,
      texts: [],
      message: "test",
    },
    admin_hash: null,
  };
  let conflict = false;
  t.mock.method(globalThis, "fetch", async (input, init = {}) => {
    const url = new URL(input.url || input);
    if (url.pathname.startsWith("/rest/v1/")) {
      if (init.method === "PATCH") {
        if (conflict || url.searchParams.get("version") !== "eq." + row.version)
          return Response.json([]);
        Object.assign(row, JSON.parse(init.body));
        return Response.json([{ id: 1 }]);
      }
      return Response.json(row);
    }
    if (url.pathname.includes("/upload/sign/"))
      return Response.json({
        url: "/object/upload/sign/example?token=example",
      });
    if (url.pathname.includes("/object/sign/"))
      return Response.json({ signedURL: "/object/sign/example?token=example" });
    if (url.pathname.includes("/info/"))
      return Response.json({ name: "new.jpg" });
    throw Error("unexpected request");
  });
  let cookie;
  async function call(action, body, status = 200, name) {
    const headers = {};
    const res = {
      setHeader(k, v) {
        headers[k] = v;
      },
      status(code) {
        this.code = code;
        return this;
      },
      end() {},
      json(value) {
        this.code = 200;
        this.data = value;
      },
    };
    await gift(
      {
        query: { action, name },
        method: body ? "POST" : "GET",
        body,
        cookies: { gift: cookie },
        headers: { "x-gift": "1" },
      },
      res,
    );
    assert.equal(res.code, status, action);
    if (headers["Set-Cookie"])
      cookie = headers["Set-Cookie"].split(";")[0].slice(5);
    return res.data || headers;
  }
  await call("media", null, 401, "one.jpg");
  await call("login", { role: "guest", password: "bad" }, 401);
  const content = await call("login", { role: "guest", password: guest });
  assert.deepEqual(content, row.content);
  await call("media", null, 404, "other.jpg");
  assert.match(
    (await call("media", null, 307, "one.jpg")).Location,
    /token=example/,
  );
  await call("save", content, 403);
  await call("upload", { type: "image/jpeg" }, 403);
  await call("login", { role: "admin", password: admin });
  assert.match((await call("upload", { type: "image/jpeg" })).path, /\.jpg$/);
  conflict = true;
  await call("save", content, 409);
  conflict = false;
  await call("save", { ...content, photos: ["new.jpg"] });
  assert.equal(row.content.rev, 3);
  await call("password", { owner: admin, password: next }, 403);
  const oldCookie = cookie;
  await call("password", { owner, password: next });
  cookie = oldCookie;
  await call("save", row.content, 403);
  await call("login", { role: "admin", password: admin }, 401);
  await call("login", { role: "admin", password: next });
  await call("lock", {});
  await call("upload", { type: "audio/mpeg" }, 403);
});
