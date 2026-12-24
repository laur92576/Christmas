import fs from "node:fs";
import { hash } from "./auth.js";
const [guest, admin, owner] = fs.readFileSync(0, "utf8").trimEnd().split("\n");
if (!guest || !admin || !owner) throw Error("需要三行口令");
fs.mkdirSync("data", { recursive: true });
const texts = fs.existsSync("data/texts.json")
  ? JSON.parse(fs.readFileSync("data/texts.json", "utf8"))
  : Array.from({ length: 30 }, (_, i) => "星光 " + (i + 1));
fs.writeFileSync(
  "data/db.json",
  JSON.stringify({
    guest: hash(guest),
    admin: hash(admin),
    owner: hash(owner),
    content: {
      texts,
      photos: fs.readdirSync("data").filter((x) => /\.jpg$/i.test(x)),
      music: fs.existsSync("data/song.mp3") ? "song.mp3" : "",
      message: "Merry Christmas!",
      rev: 1,
    },
  }),
  { flag: "wx", mode: 0o600 },
);
