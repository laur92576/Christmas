import { chromium } from "playwright";
import assert from "node:assert/strict";
const browser = await chromium.launch({
  executablePath: process.env.CHROME || "/usr/bin/chromium",
  args: [
    "--no-sandbox",
    process.env.NO_WEBGL ? "--disable-webgl" : "--enable-unsafe-swiftshader",
    "--use-fake-device-for-media-stream",
    "--use-fake-ui-for-media-stream",
  ],
});
try {
  const p = await browser.newPage({ viewport: { width: 1152, height: 720 } });
  p.setDefaultTimeout(12000);
  let errors = [];
  p.on("response", (r) => {
    if (r.status() >= 400) console.log(r.status(), r.url());
  });
  p.on("pageerror", (e) => {
    errors.push(e);
    console.log(e);
  });
  p.on("console", (m) => {
    if (["error", "warning"].includes(m.type()))
      console.log(m.text().slice(0, 500));
  });
  await p.addInitScript(() => {
    const NativeAudio = window.Audio;
    window.Audio = class extends NativeAudio {
      constructor() {
        super();
        window.track = this;
      }
    };
  });
  await p.goto("http://localhost:3000");
  await p.screenshot({ path: "/tmp/landing.jpg" });
  assert.equal(
    (await p.request.get("http://localhost:3000/content")).status(),
    401,
  );
  await p.fill("#secret", process.env.GUEST);
  await p.click(".key button");
  await p.waitForSelector("body.open");
  if (process.env.NO_WEBGL) await p.waitForSelector("canvas:has(+ #scene)");
  await p.waitForTimeout(3500);
  await p.locator("#tip").evaluate((e) => (e.hidden = true));
  await p.screenshot({ path: "/tmp/tree.jpg" });
  await p.click("#space");
  await p.waitForTimeout(1700);
  await p.screenshot({ path: "/tmp/space.jpg" });
  for (let x = 70; x < 1100; x += 38) {
    await p.mouse.click(x, 95);
    if (await p.locator(".card").count()) break;
  }
  assert(await p.locator(".card").count());
  await p.click("#heart");
  await p.waitForTimeout(4000);
  await p.waitForFunction(
    () => document.getElementById("wish").innerText.length > 20,
  );
  await p.waitForFunction(
    () => !window.track.paused && window.track.currentTime > 0,
  );
  console.log(
    "Audio seconds",
    await p.evaluate(() => window.track.currentTime),
  );
  await p.screenshot({ path: "/tmp/heart.jpg" });
  if (
    !(await p.locator("#cam.active").count()) &&
    (await p.locator("#cam").isEnabled())
  )
    await p.click("#cam");
  await p.waitForSelector("#cam.active");
  await p.click("#cam");
  await p.setViewportSize({ width: 390, height: 844 });
  await p.reload();
  await p.screenshot({ path: "/tmp/mobile.jpg" });
  await p.fill("#secret", process.env.GUEST);
  await p.click(".key button");
  await p.waitForSelector("nav");
  await p.waitForTimeout(2700);
  await p.locator("#tip").evaluate((e) => (e.hidden = true));
  await p.screenshot({ path: "/tmp/mobile-tree.jpg" });
  await p.click("#settings");
  await p.fill("#admin", process.env.ADMIN);
  await p.click("#enter");
  await p.waitForSelector("#count");
  console.log(await p.innerText("#count"));
  await p.click("#preview");
  await p.click("#settings");
  await p.click("#exit");
  await p.waitForSelector("dialog", { state: "hidden" });
  assert.deepEqual(errors, []);
  console.log("PASS");
} finally {
  await browser.close();
}
