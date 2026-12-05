import fs from "node:fs/promises";
import path from "node:path";
import crypto from "node:crypto";
import { execFileSync } from "node:child_process";
import * as html from "parse5";
import { imageSize } from "image-size";
import * as esbuild from "esbuild";
import { parse } from "@babel/parser";
import traverseModule from "@babel/traverse";
import generatorModule from "@babel/generator";
import * as t from "@babel/types";
import postcss from "postcss";
import valueParser from "postcss-value-parser";
const traverse = traverseModule.default,
  generate = generatorModule.default;
const root = process.cwd(),
  origin = "https://linkx.invalid/";
const raw = new Map(),
  manifest = [],
  assets = {},
  docs = {};
const mime = {
  ".png": "image/png",
  ".svg": "image/svg+xml",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".webp": "image/webp",
  ".gif": "image/gif",
  ".woff2": "font/woff2",
  ".woff": "font/woff",
  ".ttf": "font/ttf",
  ".json": "application/json",
  ".css": "text/css",
  ".js": "text/javascript",
  ".html": "text/html",
  ".mp3": "audio/mpeg",
  ".mp4": "video/mp4",
};
const sha = (b) => crypto.createHash("sha256").update(b).digest("hex");
async function collect(dir) {
  const entries = await fs.readdir(dir, { withFileTypes: true });
  entries.sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0));
  for (const f of entries) {
    const p = path.posix.join(dir, f.name);
    if (f.isDirectory()) await collect(p);
    else raw.set(p, await fs.readFile(p));
  }
}
for (const dir of ["assets", "shared", "modules", "tools/vendor"])
  await collect(dir);
raw.set("index.html", await fs.readFile("index.html"));
function key(url, base) {
  return decodeURIComponent(
    new URL(url, new URL(base, origin)).pathname.slice(1),
  );
}
function asset(url, base) {
  if (
    url?.startsWith("data:") &&
    !url.slice(0, url.indexOf(",")).includes(";base64")
  ) {
    const comma = url.indexOf(","),
      type = url.slice(5, comma).split(";")[0];
    return `data:${type};base64,${Buffer.from(decodeURIComponent(url.slice(comma + 1))).toString("base64")}`;
  }
  if (!url || /^(data:|blob:|#)/.test(url)) return url;
  const k = key(url, base);
  if (!raw.has(k)) throw Error(`Missing asset ${url} in ${base}`);
  const b = raw.get(k);
  return `data:${mime[path.extname(k)] || "application/octet-stream"};base64,${b.toString("base64")}`;
}
function css(src, base) {
  const ast = postcss.parse(src);
  ast.walkAtRules("import", (r) => {
    if (r.params.includes("fonts.googleapis.com")) r.remove();
    else throw Error(`Unsupported CSS import ${r.params}`);
  });
  ast.walkDecls((d) => {
    const v = valueParser(d.value);
    v.walk((n) => {
      if (n.type === "function" && n.value === "url") {
        const c = n.nodes[0];
        if (c && c.value && !/^(blob:|#)/.test(c.value))
          c.value = asset(c.value, base);
      }
    });
    d.value = v.toString();
  });
  return ast.toString();
}
function embeddedReferences(value, file) {
  return value
    .replace(/url\(\s*(['"]?)([^)]+?)\1\s*\)/g, (all, q, u) =>
      /^(data:|blob:|#)/.test(u) ? all : "url(" + q + asset(u, file) + q + ")",
    )
    .replace(/(\bsrc=["'])([^"']+)(["'])/g, (all, a, u, b) =>
      /^(data:|blob:|about:|#)/.test(u)
        ? all
        : raw.has(key(u, file)) && !u.includes(".html")
          ? a + asset(u, file) + b
          : all,
    );
}
function js(src, file) {
  const ast = parse(src, {
    sourceType: "unambiguous",
    allowReturnOutsideFunction: true,
  });
  traverse(ast, {
    MemberExpression(p) {
      const n = p.node;
      if (
        !n.computed &&
        t.isIdentifier(n.property, { name: "url" }) &&
        t.isMetaProperty(n.object)
      ) {
        p.replaceWith(t.stringLiteral(origin + file));
        return;
      }
      if (!n.computed && t.isIdentifier(n.property, { name: "location" })) {
        n.property = t.identifier("__lxLocation");
      }
      if (
        t.isIdentifier(n.object, { name: "document" }) &&
        t.isIdentifier(n.property, { name: "referrer" })
      )
        n.property = t.identifier("__lxReferrer");
    },
    StringLiteral(p) {
      if (
        !p.parentPath.isImportDeclaration() &&
        !p.parentPath.isExportNamedDeclaration()
      )
        p.node.value = embeddedReferences(p.node.value, file);
    },
    TemplateElement(p) {
      const v = p.node.value;
      if (v.cooked && v.cooked.includes("url(")) {
        v.cooked = embeddedReferences(v.cooked, file);
        v.raw = v.cooked.replace(/`/g, "\\`");
      }
    },
    ReferencedIdentifier(p) {
      if (p.node.name === "location" && !p.scope.hasBinding("location"))
        p.replaceWith(
          t.memberExpression(
            t.identifier("window"),
            t.identifier("__lxLocation"),
          ),
        );
      if (p.node.name === "history" && !p.scope.hasBinding("history"))
        p.replaceWith(
          t.memberExpression(
            t.identifier("window"),
            t.identifier("__lxHistory"),
          ),
        );
    },
  });
  return generate(ast, { compact: false, comments: true }).code;
}
const plugin = {
  name: "offline-source",
  setup(b) {
    b.onResolve({ filter: /\.(?:js)(?:\?.*)?$/ }, (args) => ({
      path: path.resolve(args.resolveDir, args.path.split("?")[0]),
    }));
    b.onLoad({ filter: /\.js$/ }, async (args) => ({
      contents: js(
        await fs.readFile(args.path, "utf8"),
        path.relative(root, args.path),
      ),
      loader: "js",
      resolveDir: path.dirname(args.path),
    }));
  },
};
async function bundle(src, file) {
  return (
    await esbuild.build({
      stdin: {
        contents: js(src, file),
        resolveDir: path.dirname(path.resolve(file)),
        sourcefile: file,
      },
      bundle: true,
      write: false,
      format: "esm",
      target: "es2022",
      treeShaking: false,
      legalComments: "inline",
      plugins: [plugin],
      logLevel: "silent",
    })
  ).outputFiles[0].text;
}
const fonts = css(
  await fs.readFile("tools/vendor/fonts.css", "utf8"),
  "tools/vendor/fonts.css",
);
for (const [file, bytes] of raw) {
  const ext = path.extname(file);
  let dimensions;
  if (mime[ext]?.startsWith("image/")) {
    try {
      const d = imageSize(bytes);
      dimensions = { width: d.width, height: d.height, type: d.type };
    } catch (e) {
      throw Error("Invalid image " + file + ": " + e.message);
    }
  }
  manifest.push({
    path: file,
    bytes: bytes.length,
    sha256: sha(bytes),
    mime: mime[ext] || "text/plain",
    ...(dimensions ? { dimensions } : {}),
  });
  if (![".html", ".js", ".css", ".md", ".txt"].includes(ext))
    assets[file] = asset(file, "index.html");
}
for (const [file, bytes] of raw) {
  if (!file.endsWith(".html")) continue;
  const doc = html.parse(bytes.toString());
  async function visit(n) {
    if (n.tagName) {
      const get = (k) => n.attrs.find((a) => a.name === k)?.value;
      const set = (k, v) => {
        const a = n.attrs.find((a) => a.name === k);
        if (a) a.value = v;
        else n.attrs.push({ name: k, value: v });
      };
      if (n.tagName === "link") {
        if (["preconnect", "dns-prefetch"].includes(get("rel"))) {
          n.tagName = n.nodeName = "meta";
          n.attrs = [];
        } else if (get("rel") === "stylesheet") {
          const u = get("href");
          n.tagName = n.nodeName = "style";
          n.attrs = [];
          n.childNodes = [
            {
              nodeName: "#text",
              value: u.includes("fonts.googleapis.com")
                ? ""
                : css(raw.get(key(u, file)).toString(), key(u, file)),
              parentNode: n,
            },
          ];
        }
      }
      if (n.tagName === "style" && n.childNodes?.[0])
        n.childNodes[0].value = css(n.childNodes[0].value, file);
      if (get("style"))
        set("style", css("x{" + get("style") + "}", file).slice(2, -1));
      if (
        n.tagName === "script" &&
        (!get("type") ||
          get("type") === "module" ||
          get("type") === "text/javascript")
      ) {
        const u = get("src"),
          f = u ? key(u, file) : file;
        const src = u
          ? raw.get(f)?.toString()
          : n.childNodes.map((c) => c.value || "").join("");
        if (src === undefined) throw Error("Missing script " + f);
        const code = await bundle(src, f);
        if (n.attrs.some((a) => a.name === "defer") && get("type") !== "module")
          set("type", "module");
        n.attrs = n.attrs.filter(
          (a) => !["src", "defer", "async"].includes(a.name),
        );
        n.childNodes = [
          {
            nodeName: "#text",
            value: code.replace(/<\/script/gi, "<\\/script"),
            parentNode: n,
          },
        ];
      }
      for (const a of n.attrs) {
        if (
          ["src", "poster"].includes(a.name) &&
          n.tagName !== "iframe" &&
          n.tagName !== "script" &&
          !/^(data:|blob:|about:|#)/.test(a.value)
        )
          a.value = asset(a.value, file);
        if (a.name === "srcset")
          throw Error("srcset needs explicit implementation: " + file);
      }
    }
    for (const c of [...(n.childNodes || [])]) await visit(c);
  }
  await visit(doc);
  const head = doc.childNodes
    .find((n) => n.tagName === "html")
    .childNodes.find((n) => n.tagName === "head");
  head.childNodes.unshift({
    nodeName: "style",
    tagName: "style",
    attrs: [{ name: "id", value: "lx-offline-fonts" }],
    namespaceURI: "http://www.w3.org/1999/xhtml",
    childNodes: [{ nodeName: "#text", value: fonts }],
    parentNode: head,
  });
  docs[file] = html.serialize(doc);
  console.log("Bundled", file);
}
const runtime = await fs.readFile("tools/offline-runtime.js", "utf8");
const pool = {};
const inlineAssets = new Map();
for (const [file, bytes] of raw) {
  if (!/\.(html|css|js)$/.test(file)) continue;
  for (const match of bytes
    .toString()
    .matchAll(/data:([a-zA-Z0-9.+\/-]+);base64,([A-Za-z0-9+/=]+)/g)) {
    const binary = Buffer.from(match[2], "base64"),
      hash = sha(binary);
    let record = inlineAssets.get(hash);
    if (!record) {
      let dimensions;
      if (match[1].startsWith("image/")) {
        const d = imageSize(binary);
        dimensions = { width: d.width, height: d.height, type: d.type };
      }
      record = {
        sha256: hash,
        bytes: binary.length,
        mime: match[1],
        dimensions,
        sources: [],
      };
      inlineAssets.set(hash, record);
    }
    if (!record.sources.includes(file)) record.sources.push(file);
  }
}
for (const k of Object.keys(docs))
  docs[k] = docs[k].replace(
    /data:[a-zA-Z0-9.+\/-]+;base64,[A-Za-z0-9+/=]+/g,
    (data) => {
      const id = sha(data);
      pool[id] = data;
      return "LX_ASSET_" + id + "_END";
    },
  );
const licenses = {};
for (const name of ["OFL-IBM-Plex-Sans-KR.txt", "OFL-IBM-Plex-Sans.txt"])
  licenses[name] = await fs.readFile("tools/vendor/" + name, "utf8");
const payload = JSON.stringify({
  assets,
  docs,
  manifest,
  pool,
  licenses,
}).replace(/</g, "\\u003c");
const out = `<!doctype html><html lang="ko"><head><meta charset="utf-8"><title>LinkX · 임시 검증 빌드</title></head><body><script>window.__LX_DATA=${payload};\n${runtime}\nsetTimeout(() => window.__LX.start(), 0);<\/script></body></html>`;
await fs.mkdir("dist", { recursive: true });
await fs.writeFile("dist/exhibition-preview.html", out);
await fs.writeFile(
  "tools/asset-manifest.json",
  JSON.stringify(
    {
      sourceBaseCommit: execFileSync("git", [
        "merge-base",
        "HEAD",
        "origin/main",
      ])
        .toString()
        .trim(),
      sourceContentSha256: sha(JSON.stringify(manifest)),
      builderSha256: sha(await fs.readFile("tools/build.mjs")),
      runtimeSha256: sha(runtime),
      files: manifest,
      inlineAssets: [...inlineAssets.values()],
    },
    null,
    2,
  ) + "\n",
);
console.log(
  `exhibition-preview.html: ${Buffer.byteLength(out)} bytes; ${Object.keys(docs).length} documents; ${manifest.length} files`,
);
