import { test, expect } from "@playwright/test";
import fs from "node:fs/promises";
import http from "node:http";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { PNG } from "pngjs";
import pixelmatch from "pixelmatch";
let server, base;
test.beforeAll(async () => {
  server = http.createServer(async (req, res) => {
    try {
      const p =
        decodeURIComponent(new URL(req.url, "http://localhost").pathname).slice(
          1,
        ) || "index.html";
      if (p.includes("..")) throw Error();
      const bytes = await fs.readFile(p);
      const ext = path.extname(p);
      res.setHeader(
        "Content-Type",
        {
          ".html": "text/html; charset=utf-8",
          ".js": "text/javascript",
          ".css": "text/css",
          ".svg": "image/svg+xml",
          ".json": "application/json",
          ".ttf": "font/ttf",
        }[ext] || "application/octet-stream",
      );
      res.end(bytes);
    } catch {
      res.statusCode = 404;
      res.end();
    }
  });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  base = `http://127.0.0.1:${server.address().port}/`;
});
test.afterAll(async () => {
  await new Promise((resolve) => server.close(resolve));
});

test("4K source versus single-file: full bookmarks, details, emergency text/keyboard, original compositor retained", async ({
  browser,
}, info) => {
  test.setTimeout(180000);
  const contexts = [],
    pages = [],
    audit = [];
  for (const offline of [false, true]) {
    const context = await browser.newContext({
      viewport: { width: 2160, height: 3840 },
      hasTouch: false,
    });
    contexts.push(context);
    const page = await context.newPage();
    pages.push(page);
    if (offline) {
      await context.setOffline(true);
    } else {
      let css = await fs.readFile("tools/vendor/fonts.css", "utf8");
      css = css.replace(
        /url\((?:['"])?\.\/([^)'"\s]+)(?:['"])?\)/g,
        (_, name) => `url(${base}tools/vendor/${name})`,
      );
      await context.route("https://fonts.googleapis.com/**", (r) =>
        r.fulfill({ contentType: "text/css", body: css }),
      );
    }
    await page.addInitScript(() => {
      let seed = 12;
      Math.random = () =>
        (seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296;
    });
    await page.goto(
      offline
        ? pathToFileURL(process.cwd() + "/dist/exhibition-preview.html").href
        : base,
    );
    await page.waitForFunction(() => typeof cancelSplash === "function");
    await page.evaluate(() => {
      cancelSplash();
      cancelRoute();
    });
  }
  async function enter(url) {
    for (const page of pages) {
      await page.evaluate((u) => {
        cancelSplash();
        cancelRoute();
        phone.src = u;
      }, url);
      await page.waitForFunction(
        () =>
          document.querySelector("#phone").contentDocument?.readyState ===
            "complete" &&
          document.querySelector("#phone").contentDocument?.body?.children
            .length > 0,
      );
      await page.waitForTimeout(600);
      await page
        .locator("#phone")
        .contentFrame()
        .locator("body")
        .evaluate(async () => {
          await document.fonts.ready;
          await Promise.all(
            [...document.images].map((i) => i.decode().catch(() => {})),
          );
        });
      await page.addStyleTag({
        content:
          "*,*::before,*::after{animation:none!important;transition:none!important;caret-color:transparent!important}",
      });
      await page
        .locator("#phone")
        .contentFrame()
        .locator("body")
        .evaluate(() => {
          const s = document.createElement("style");
          s.textContent =
            "*,*::before,*::after{animation:none!important;transition:none!important;caret-color:transparent!important}";
          document.head.append(s);
        });
    }
  }
  async function compare(name) {
    const images = [];
    for (let i = 0; i < 2; i++) {
      const p = info.outputPath(`${name}-${i ? "offline" : "source"}.png`);
      await pages[i]
        .locator("#phone")
        .screenshot({ path: p, animations: "disabled" });
      images.push(PNG.sync.read(await fs.readFile(p)));
    }
    expect(images[1].width).toBe(images[0].width);
    expect(images[1].height).toBe(images[0].height);
    const [a, b] = images,
      diff = new PNG({ width: a.width, height: a.height });
    const count = pixelmatch(a.data, b.data, diff.data, a.width, a.height, {
      threshold: 0.15,
    });
    const ratio = count / (a.width * a.height);
    await fs.writeFile(
      info.outputPath(`${name}-diff.png`),
      PNG.sync.write(diff),
    );
    audit.push({
      name,
      width: a.width,
      height: a.height,
      differentPixels: count,
      ratio,
    });
    expect.soft(ratio, name).toBeLessThan(0.01);
  }
  await enter("modules/saved/index.html?tab=saved");
  await compare("saved-all-top");
  for (const p of pages)
    await p
      .locator("#phone")
      .contentFrame()
      .locator("#scroll")
      .evaluate((e) => (e.scrollTop = e.scrollHeight));
  await compare("saved-all-bottom");
  for (let i = 0; i < 11; i++) {
    for (const p of pages) {
      const f = p.locator("#phone").contentFrame();
      await f.locator(".row-open").nth(i).click();
    }
    await compare(`saved-detail-${i + 1}`);
    for (const p of pages)
      await p.locator("#phone").contentFrame().locator("#detail-close").click();
  }
  await enter("modules/emergency/index.html?preview=input");
  for (const p of pages) {
    await p
      .locator("#phone")
      .contentFrame()
      .locator("#message")
      .fill("안녕하세요. 말을 걸기가 조금 떨려요.");
  }
  for (const p of pages)
    await expect(
      p.locator("#phone").contentFrame().locator("#preview-keyboard"),
    ).toBeVisible();
  await compare("emergency-text-keyboard");
  await fs.writeFile(
    info.outputPath("4k-comparison.json"),
    JSON.stringify(audit, null, 2),
  );
  await info.attach("4k-comparison", {
    path: info.outputPath("4k-comparison.json"),
    contentType: "application/json",
  });
  for (const c of contexts) await c.close();
});
