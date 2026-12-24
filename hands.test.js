import test from "node:test";
import assert from "node:assert/strict";
import { singleHandPose, createTracker } from "./public/hands.js";
test("pinching with curled fingers, fist, palm and victory sign", () => {
  const hand = Array.from({ length: 21 }, () => ({ x: 0.5, y: 0.5 }));
  hand[0].y = 0.8;
  hand[6].y = 0.32;
  hand[8].y = hand[4].y = 0.36;
  assert.equal(singleHandPose(hand, ""), "pinch");
  hand[4].x = 0.62;
  assert.equal(singleHandPose(hand, "pinch"), "pinch");
  hand[8].y = hand[4].y = 0.56;
  hand[4].x = 0.5;
  assert.equal(singleHandPose(hand, "pinch"), "tree");
  hand[8].y = hand[12].y = 0.18;
  assert.equal(singleHandPose(hand, ""), "fire");
  hand[16].y = hand[20].y = 0.2;
  assert.equal(singleHandPose(hand, ""), "space");
});

test("retry after a miss, tolerate brief tracking loss, rearm after release", () => {
  let tries = 0,
    releases = 0;
  const track = createTracker({
    aim() {},
    grab() {
      return ++tries >= 2;
    },
    release() {
      releases++;
    },
    switchTo() {},
  });
  const a = Array.from({ length: 21 }, () => ({ x: 0.5, y: 0.5 }));
  a[0].y = 0.8;
  a[6].y = 0.34;
  a[4].y = a[8].y = 0.37;
  a[4].x = 0.615;
  const frame = (t) => track([a], t, 390, 844);
  frame(0);
  assert.equal(tries, 0);
  frame(50);
  assert.equal(tries, 1);
  frame(100);
  track([], 150, 390, 844);
  frame(200);
  frame(250);
  assert.equal(tries, 2);
  assert.equal(releases, 0);
  a[4].x = 0.85;
  frame(300);
  frame(500);
  assert.equal(releases, 1);
  a[4].x = 0.5;
  frame(550);
  frame(600);
  assert.equal(tries, 3);
});

import { openCamera, cameraMessage } from "./public/hands.js";
test("recover a busy stream with default video only", async () => {
  const calls = [];
  const stream = await openCamera({
    async getUserMedia(options) {
      calls.push(options);
      if (calls.length === 1)
        throw new DOMException("busy", "NotReadableError");
      return "connected";
    },
  });
  assert.equal(stream, "connected");
  assert.deepEqual(calls[1], { video: true, audio: false });
});
test("do not repeat permission prompts or confuse model loading with permission", async () => {
  let calls = 0;
  const denied = new DOMException("blocked", "NotAllowedError");
  await assert.rejects(
    openCamera({
      async getUserMedia() {
        calls++;
        throw denied;
      },
    }),
    { name: "NotAllowedError" },
  );
  assert.equal(calls, 1);
  assert.match(cameraMessage("camera", denied), /C1/);
  assert.match(cameraMessage("model", denied), /M1/);
});
