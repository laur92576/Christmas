import express from "express";
import { chromium } from "playwright";
import assert from "node:assert/strict";
import { once } from "node:events";
const server = express()
  .use(express.static("dist"))
  .post("/login", (q, r) =>
    r.json({ photos: [], texts: ["demo"], music: "", message: "demo" }),
  )
  .listen(0, "127.0.0.1");
await once(server, "listening");
const browser = await chromium.launch({
  executablePath: "/usr/bin/chromium",
  args: [
    "--no-sandbox",
    "--disable-webgl",
    "--use-fake-device-for-media-stream",
    "--use-fake-ui-for-media-stream",
  ],
});
try {
  let p = await browser.newPage({ viewport: { width: 800, height: 600 } });
  const errors = [];
  p.on("pageerror", (e) => errors.push(e.message));
  await p.addInitScript(() => {
    const get = navigator.mediaDevices.getUserMedia.bind(
      navigator.mediaDevices,
    );
    window.streams = [];
    navigator.mediaDevices.getUserMedia = async (options) => {
      if (!options.video.deviceId)
        throw new DOMException("start aborted", "AbortError");
      const stream = await get(options);
      window.streams.push(stream);
      return stream;
    };
  });
  await p.goto("http://127.0.0.1:" + server.address().port);
  await p.fill("#secret", "demo");
  await p.click(".key button");
  await p.waitForSelector("nav");
  await p.waitForTimeout(600);
  if (await p.locator("#cam:not(.active):enabled").count())
    await p.click("#cam");
  await p.waitForSelector("#cameraPicker[open]", { timeout: 8000 });
  assert.match(await p.innerText("#cameraReason"), /C6/);
  await p.selectOption("#cameraList", { index: 1 });
  await p.click("#cameraRetry");
  await p.waitForSelector("#cam.active", { timeout: 12000 });
  await p.waitForTimeout(700);
  assert.match(await p.innerText("#tip"), /已开启/);
  await p.click("#cam");
  assert.equal(
    await p.evaluate(() => window.streams[0].getVideoTracks()[0].readyState),
    "ended",
  );
  await p.route("**/hand.task", (route) => route.abort());
  await p.click("#cam");
  await p.waitForFunction(
    () => document.getElementById("tip").innerText.includes("M1"),
    null,
    { timeout: 15000 },
  );
  assert.equal(
    await p.evaluate(
      () => window.streams.at(-1).getVideoTracks()[0].readyState,
    ),
    "ended",
  );
  assert.deepEqual(errors, []);
  console.log("camera start, stop and model load error passed");
} finally {
  await browser.close();
  server.close();
}
