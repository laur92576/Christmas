import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, symlinkSync, rmSync } from "node:fs";
import { spawn, execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
test("permissions, media, persistence and owner rotation", async (t) => {
  const dir = mkdtempSync(join(tmpdir(), "gift-"));
  const [guest, admin, owner, next] = Array.from({ length: 4 }, () =>
    randomUUID(),
  );
  symlinkSync(resolve("public"), join(dir, "public"));
  execFileSync(process.execPath, [resolve("init.js")], {
    cwd: dir,
    input: [guest, admin, owner].join("\n"),
  });
  const server = spawn(process.execPath, [resolve("server.js")], {
    cwd: dir,
    env: { ...process.env, PORT: 38317 },
  });
  t.after(() => {
    server.kill();
    rmSync(dir, { recursive: true, force: true });
  });
  const base = "http://127.0.0.1:38317/";
  for (let i = 0; i < 50; i++)
    try {
      await fetch(base);
      break;
    } catch {
      await new Promise((r) => setTimeout(r, 50));
    }
  let cookie = "";
  async function send(route, body, status = 200) {
    let multi = body instanceof FormData;
    let response = await fetch(base + route, {
      method: "POST",
      headers: {
        cookie,
        "X-Gift": "1",
        ...(multi ? {} : { "Content-Type": "application/json" }),
      },
      body: multi ? body : JSON.stringify(body),
    });
    assert.equal(response.status, status, route);
    if (response.headers.has("set-cookie"))
      cookie = response.headers.get("set-cookie").split(";")[0];
    if (status === 200) return response.json();
  }
  await send("login", { role: "admin", password: admin }, 401);
  await send("login", { role: "guest", password: guest });
  await send("save", {}, 403);
  let data = await send("login", { role: "admin", password: admin });
  assert.equal(data.texts.length, 30);
  data.photos = ["@0"];
  let form = new FormData();
  form.append("content", JSON.stringify(data));
  form.append("files", new Blob(["test"], { type: "image/jpeg" }), "photo.jpg");
  let result = await send("save", form);
  await send("save", form, 409);
  const url = base + "media/" + result.photos[0];
  assert.equal((await fetch(url)).status, 401);
  assert.equal(
    await (await fetch(url, { headers: { cookie } })).text(),
    "test",
  );
  await send("password", { owner: admin, password: next }, 403);
  await send("password", { owner, password: next });
  await send("save", {}, 403);
  await send("login", { role: "admin", password: admin }, 401);
  assert.deepEqual(
    await send("login", { role: "admin", password: next }),
    result,
  );
});
