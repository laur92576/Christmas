import { randomBytes, scryptSync, timingSafeEqual } from "node:crypto";
export function hash(value, salt = randomBytes(16).toString("hex")) {
  return salt + "." + scryptSync(value, salt, 64).toString("hex");
}
export function check(value, key) {
  return (
    typeof value === "string" &&
    timingSafeEqual(
      Buffer.from(hash(value, key.split(".")[0])),
      Buffer.from(key),
    )
  );
}
