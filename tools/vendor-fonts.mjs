// Explicit preparation step, never run by the offline build.
import fs from "node:fs/promises";
import crypto from "node:crypto";
let css = await fs.readFile("tools/vendor/fonts.remote.css", "utf8");
const urls = [
  ...new Set([...css.matchAll(/url\((https[^)]+)\)/g)].map((m) => m[1])),
];
for (const url of urls) {
  const name =
    crypto.createHash("sha256").update(url).digest("hex").slice(0, 16) +
    new URL(url).pathname.match(/\.[^.]+$/)[0];
  const r = await fetch(url);
  if (!r.ok) throw Error(url);
  await fs.writeFile(
    "tools/vendor/" + name,
    Buffer.from(await r.arrayBuffer()),
  );
  css = css.split(url).join("./" + name);
}
await fs.writeFile("tools/vendor/fonts.css", css);
console.log("Vendored font files:", urls.length);
