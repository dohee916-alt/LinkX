import { test, expect } from "@playwright/test";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";
import crypto from "node:crypto";
let isolated;
test.beforeAll(async () => {
  isolated = await fs.mkdtemp(path.join(os.tmpdir(), "linkx-single-"));
  await fs.copyFile(
    "dist/exhibition-preview.html",
    path.join(isolated, "exhibition-preview.html"),
  );
});
test.afterAll(async () => {
  await fs.rm(isolated, { recursive: true, force: true });
});
async function boot(page) {
  const errors = [],
    requests = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("console", (m) => {
    if (m.type() === "error") errors.push(m.text());
  });
  page.on("request", (r) => {
    if (
      !/^(data:|blob:|about:)/.test(r.url()) &&
      r.url() !==
        pathToFileURL(path.join(isolated, "exhibition-preview.html")).href
    )
      requests.push(r.url());
  });
  await page.context().setOffline(true);
  await page.goto(
    pathToFileURL(path.join(isolated, "exhibition-preview.html")).href,
  );
  await page.waitForFunction(
    () => window.__LX && document.querySelector("nav button"),
  );
  await expect(page).toHaveTitle("LinkX · Prototype");
  return { errors, requests };
}
async function phone(page, module) {
  await expect
    .poll(async () =>
      page.evaluate(
        () =>
          document.querySelector("#phone")?.contentWindow.__lxLocation
            ?.pathname,
      ),
    )
    .toBe("/modules/" + module + "/index.html");
  const f = await page.locator("#phone").contentFrame();
  await f.locator("body").waitFor();
  return f;
}
async function route(page, url) {
  await page.evaluate((url) => {
    cancelSplash();
    cancelRoute();
    phone.src = url;
  }, url);
  const module = url.match(/modules\/([^/]+)/)[1];
  const f = await phone(page, module);
  await page.waitForTimeout(400);
  return f;
}
async function health(page) {
  for (const f of page.frames()) {
    await f.evaluate(async () => {
      await Promise.race([
        document.fonts.ready,
        new Promise((resolve) => setTimeout(resolve, 5000)),
      ]);
      await Promise.all(
        [...document.images].map((i) => i.decode().catch(() => {})),
      );
    });
    const broken = await f.evaluate(() =>
      [...document.images]
        .filter(
          (i) => i.getAttribute("src") && (!i.complete || i.naturalWidth === 0),
        )
        .map((i) => ({ id: i.id, src: i.getAttribute("src").slice(0, 100) })),
    );
    expect(broken).toEqual([]);
  }
}

test("all sidebar menus, splash, repeated entry, font and image decode, zero external requests", async ({
  page,
}) => {
  const audit = await boot(page);
  await page.waitForFunction(() => !document.querySelector("#splashOverlay"), {
    timeout: 15000,
  });
  await phone(page, "main");
  const expected = [
    "main",
    "textmode",
    "roleplay",
    "textmode",
    "main",
    "textmode",
    "mission",
    "reward",
    "saved",
  ];
  for (let round = 0; round < 2; round++) {
    for (const i of round
      ? [8, 7, 6, 5, 4, 3, 2, 1, 0]
      : [0, 1, 2, 3, 4, 5, 6, 7, 8]) {
      await page.locator("nav button[data-path]").nth(i).tap();
      await phone(page, expected[i]);
      await page.waitForTimeout(500);
      await health(page);
      expect(await page.locator("#note").innerText()).not.toContain(
        "확인할 수 없습니다",
      );
      expect(page.frames().length).toBeLessThanOrEqual(3);
    }
  }
  expect(audit).toEqual({ errors: [], requests: [] });
});

test("bookmarks: all 11 details, emergency records, sorting, scroll, remove/undo and persisted removal", async ({
  page,
}) => {
  test.setTimeout(240000);
  const audit = await boot(page);
  let f = await route(page, "modules/saved/index.html?tab=saved");
  await expect(f.locator(".row-open")).toHaveCount(11);
  const titles = [];
  for (let i = 0; i < 11; i++) {
    await f.locator(".row-open").nth(i).tap();
    await expect(f.locator("#conversation-detail")).toBeVisible();
    titles.push(await f.locator("#detail-title").innerText());
    await expect(f.locator("#detail-copy")).not.toBeEmpty();
    await f.locator("#detail-close").tap();
  }
  expect(new Set(titles).size).toBe(11);
  await f.locator("#sort").tap();
  await f.locator('[data-sort="old"]').tap();
  await expect(f.locator("#frame")).toHaveAttribute("data-sort", "old");
  await f.locator(".bookmark").first().tap();
  await expect(f.locator(".row-open")).toHaveCount(10);
  await f.locator("#undo-action").tap();
  await expect(f.locator(".row-open")).toHaveCount(11);
  await f.locator(".bookmark").first().tap();
  await expect(f.locator(".row-open")).toHaveCount(10);
  f = await route(page, "modules/saved/index.html?tab=saved&repeat=1");
  await expect(f.locator(".row-open")).toHaveCount(10);
  await f.locator("#emergency-tab").tap();
  await expect(f.locator(".row-open")).toHaveCount(3);
  for (let i = 0; i < 3; i++) {
    await f.locator(".row-open").nth(i).tap();
    await expect(f.locator("#detail-copy")).not.toBeEmpty();
    await f.locator("#detail-close").tap();
  }
  await f.locator("#saved-tab").tap();
  await f.locator("#scroll").evaluate((e) => (e.scrollTop = e.scrollHeight));
  await expect(f.locator("#scroll")).toHaveAttribute("data-scroll", "end");
  await health(page);
  expect(audit).toEqual({ errors: [], requests: [] });
});

test("every compiled document, dynamic fetch/import, query/hash and shared storage", async ({
  page,
}) => {
  const audit = await boot(page);
  for (const module of [
    "onboarding",
    "emergency",
    "saved",
    "roleplay",
    "textmode",
    "mission",
    "reward",
    "splash",
    "main",
  ]) {
    const f = await route(page, `modules/${module}/index.html`);
    await health(page);
    await expect(f.locator("body")).not.toBeEmpty();
  }
  await page.evaluate(() => sessionStorage.setItem("lx-test", "shared"));
  let f = await route(page, "modules/emergency/index.html?preview=input");
  expect(
    await f.locator("body").evaluate(() => sessionStorage.getItem("lx-test")),
  ).toBe("shared");
  await expect(f.locator("#keyboard-keys button")).not.toHaveCount(0);
  f = await route(page, "modules/mission/index.html#reward");
  await expect.poll(() => page.frames().length).toBe(3);
  expect(
    await page
      .frames()
      .at(-1)
      .evaluate(() => window.__lxLocation.hash),
  ).toBe("#reward");
  await health(page);
  expect(audit).toEqual({ errors: [], requests: [] });
});

test("all source assets preserved byte-for-byte, including fonts and mission asset scripts", async ({
  page,
}) => {
  await boot(page);
  const manifest = JSON.parse(
    await fs.readFile("tools/asset-manifest.json", "utf8"),
  );
  expect(
    manifest.files.filter((f) =>
      /^modules\/mission\/assets-\d+\.js$/.test(f.path),
    ),
  ).toHaveLength(15);
  const hashes = await page.evaluate(async () => {
    const result = {};
    for (const [p, d] of Object.entries(__LX.data.assets)) {
      const bytes = Uint8Array.from(atob(d.slice(d.indexOf(",") + 1)), (c) =>
        c.charCodeAt(0),
      );
      result[p] = Array.from(
        new Uint8Array(await crypto.subtle.digest("SHA-256", bytes)),
        (n) => n.toString(16).padStart(2, "0"),
      ).join("");
    }
    return result;
  });
  const embeddedHashes = await page.evaluate(async () => {
    const result = [];
    for (const uri of Object.values(__LX.data.pool)) {
      const bytes = Uint8Array.from(
        atob(uri.slice(uri.indexOf(",") + 1)),
        (c) => c.charCodeAt(0),
      );
      result.push(
        Array.from(
          new Uint8Array(await crypto.subtle.digest("SHA-256", bytes)),
          (n) => n.toString(16).padStart(2, "0"),
        ).join(""),
      );
    }
    return result;
  });
  const embeddedSet = new Set(embeddedHashes);
  for (const record of manifest.inlineAssets)
    expect(embeddedSet.has(record.sha256), record.sources.join(",")).toBe(true);
  for (const [p, hash] of Object.entries(hashes)) {
    const source = await fs.readFile(p);
    expect(hash, p).toBe(
      crypto.createHash("sha256").update(source).digest("hex"),
    );
  }
  expect(
    Object.keys(hashes).filter((p) => /\.(ttf|woff2?)$/.test(p)).length,
  ).toBeGreaterThanOrEqual(5);
});

test("connected practice flow: home, roleplay pause/resume/bookmark return, feedback, second home", async ({
  page,
}) => {
  test.setTimeout(180000);
  const audit = await boot(page);
  await page.locator("nav button[data-path]").first().tap();
  let f = await phone(page, "main");
  await f.locator("#practice").tap();
  f = await phone(page, "textmode");
  await f.locator(".pr-face .stk").tap();
  f = await phone(page, "roleplay");
  await f.locator("#mic").tap();
  await f.locator("#btnClose").tap();
  await f.locator('[data-act="save"]').tap();
  f = await phone(page, "textmode");
  await f.getByText("롤플레잉 일시중지", { exact: false }).first().tap();
  f = await phone(page, "roleplay");
  await f.locator("#btnStar").tap();
  f = await phone(page, "saved");
  expect(
    await f
      .locator("body")
      .evaluate(() =>
        new URL(window.__lxLocation.href).searchParams.get("returnTo"),
      ),
  ).toContain("resume=1");
  await f.locator("#back").tap();
  f = await phone(page, "roleplay");
  await f.locator("#mic").tap();
  await page.waitForFunction(
    () =>
      document
        .querySelector("#phone")
        .contentWindow.__lxLocation.pathname.includes("/textmode/"),
    null,
    { timeout: 45000 },
  );
  await phone(page, "textmode");
  f = await phone(page, "textmode");
  await expect(f.locator(".fbk")).toBeVisible({ timeout: 40000 });
  await f.getByRole("button", { name: "뒤로가기", exact: true }).tap();
  f = await phone(page, "main");
  await expect(f.locator("#phone")).toHaveAttribute("data-stage", "second");
  await health(page);
  expect(audit).toEqual({ errors: [], requests: [] });
});

test("emergency automatic conversation, bookmark resume, exit modal, departure, certification and reward collection", async ({
  page,
}) => {
  test.setTimeout(240000);
  const audit = await boot(page);
  await page.locator('nav button[data-group="긴급대화"]').tap();
  let f = await phone(page, "main");
  await f.locator("#emergency").tap();
  f = await phone(page, "emergency");
  await f.locator("#saved").tap();
  f = await phone(page, "saved");
  await f.locator("#back").tap();
  f = await phone(page, "emergency");
  await f.locator("#back").tap();
  await expect(f.locator("#confirm")).toBeVisible();
  await f.locator("#continue").tap();
  await expect(f.locator("#confirm")).toBeHidden();
  await expect(f.locator("#departure")).toBeVisible({ timeout: 120000 });
  await f.locator("#returned").tap();
  f = await phone(page, "textmode");
  await f.getByText("미션 인증 시작하기", { exact: true }).tap();
  await expect(f.locator(".rbtn")).toBeVisible({ timeout: 60000 });
  await f.locator(".rbtn").tap();
  f = await phone(page, "mission");
  await expect.poll(() => page.frames().length).toBe(3);
  const nested = f.locator("iframe").contentFrame();
  await nested.locator("#rewardOrb").tap();
  await expect(nested.locator("#seeReward")).toBeEnabled({ timeout: 15000 });
  await nested.locator("#seeReward").tap();
  f = await phone(page, "reward");
  await f.locator('.node[data-id="5"]').tap();
  await expect(f.locator("#modal-overlay")).toBeVisible();
  await expect(f.locator("#earned-modal")).toBeVisible();
  if (await f.locator("#show-history").isVisible()) {
    await f.locator("#show-history").tap();
    await expect(f.locator("#history-view")).toBeVisible();
    await f.locator("#return-to-detail").tap();
  }
  await f.locator("#close-detail:visible, #em-done:visible").tap();
  const initialZoom = await f
    .locator("body")
    .evaluate(() => LinkXReward.view().s);
  await f.locator("#zoom-in").tap();
  expect(
    await f.locator("body").evaluate(() => LinkXReward.view().s),
  ).toBeGreaterThan(initialZoom);
  await f.locator("#zoom-out").tap();
  const mapBox = await f.locator("#map").boundingBox();
  const beforePan = await f
    .locator("body")
    .evaluate(() => LinkXReward.view().tx);
  await page.mouse.move(mapBox.x + 100, mapBox.y + 200);
  await page.mouse.down();
  await page.mouse.move(mapBox.x + 180, mapBox.y + 250, { steps: 8 });
  await page.mouse.up();
  expect(
    await f.locator("body").evaluate(() => LinkXReward.view().tx),
  ).not.toBe(beforePan);
  await f.locator("#back").tap();
  f = await phone(page, "mission");
  expect(
    await f
      .locator("body")
      .evaluate(() =>
        new URL(window.__lxLocation.href).searchParams.get("view"),
      ),
  ).toBe("reward-3");
  await health(page);
  expect(audit).toEqual({ errors: [], requests: [] });
});

test("storage unavailable: shared in-memory fallback and same-document hash events", async ({
  page,
}) => {
  await page.addInitScript(() => {
    for (const key of ["localStorage", "sessionStorage"])
      Object.defineProperty(window, key, {
        configurable: true,
        get() {
          throw new DOMException("Denied", "SecurityError");
        },
      });
  });
  const audit = await boot(page);
  await page.evaluate(() => {
    localStorage.setItem("persist", "yes");
    sessionStorage.setItem("session", "yes");
  });
  let f = await route(page, "modules/saved/index.html?tab=saved");
  expect(
    await f
      .locator("body")
      .evaluate(() => [
        localStorage.getItem("persist"),
        sessionStorage.getItem("session"),
      ]),
  ).toEqual(["yes", "yes"]);
  await f.locator("body").evaluate(() => {
    window.hashEvents = 0;
    addEventListener("hashchange", () => hashEvents++);
    window.__lxLocation.hash = "test";
  });
  expect(
    await f
      .locator("body")
      .evaluate(() => [window.__lxLocation.hash, window.hashEvents]),
  ).toEqual(["#test", 1]);
  expect(audit).toEqual({ errors: [], requests: [] });
});

test("all text/feedback states and roleplay inspection states retain initialized APIs and assets", async ({
  page,
}) => {
  const audit = await boot(page);
  let f = await route(page, "modules/textmode/index.html");
  for (let state = 1; state <= 24; state++) {
    await f
      .locator("body")
      .evaluate((_, n) => window.LinkXFeedback.go(n), state);
    await page.waitForTimeout(80);
    await expect(f.locator("#phone")).toBeVisible();
  }
  await health(page);
  f = await route(page, "modules/roleplay/index.html");
  for (const state of ["start", "regen", "input", "gen", "out", "done"]) {
    await f
      .locator("body")
      .evaluate((_, n) => window.LinkXRoleplay.go(n), state);
    expect(
      await f.locator("body").evaluate(() => LinkXRoleplay.current()),
    ).toBe(state);
    await page.waitForTimeout(80);
  }
  await health(page);
  expect(audit).toEqual({ errors: [], requests: [] });
});

test("emergency preview and error states, empty bookmarks, font weights and missing resource failure", async ({
  page,
}) => {
  test.setTimeout(180000);
  const audit = await boot(page);
  for (const state of [
    "greeting",
    "input",
    "loading",
    "regenerate",
    "long",
    "scroll",
    "confirm",
    "transition",
    "departure",
    "error&error=prepare",
    "error&error=network",
    "error&error=response",
    "error&error=general",
  ]) {
    const f = await route(
      page,
      "modules/emergency/index.html?preview=" + state,
    );
    await expect(f.locator("#emergency")).toBeVisible();
    await health(page);
  }
  const f = await route(
    page,
    "modules/saved/index.html?tab=saved&preview=empty",
  );
  await expect(f.locator("#empty")).toBeVisible();
  const fontCounts = await f.locator("body").evaluate(async () => {
    const result = [];
    for (const weight of [400, 500, 600, 700])
      result.push(
        (await document.fonts.load(`${weight} 16px "IBM Plex Sans KR"`, "한글"))
          .length,
      );
    return result;
  });
  expect(fontCounts.every((n) => n > 0)).toBe(true);
  expect(
    await f.locator("body").evaluate(async () => {
      try {
        await fetch("./does-not-exist.json");
        return false;
      } catch (e) {
        return e.message.includes("Offline fetch missing");
      }
    }),
  ).toBe(true);
  expect(audit).toEqual({ errors: [], requests: [] });
});

test("new-window link retains virtual module query/hash while opening the same local preview file", async ({
  page,
}) => {
  const audit = await boot(page);
  const pending = page.waitForEvent("popup");
  await page.evaluate(() => {
    const link = document.createElement("a");
    link.href = "https://linkx.invalid/modules/saved/index.html?tab=saved#list";
    link.target = "_blank";
    document.body.append(link);
    link.click();
    link.remove();
  });
  const popup = await pending;
  await popup.waitForLoadState();
  await expect(popup.locator(".row-open")).toHaveCount(11);
  expect(await popup.evaluate(() => window.__lxLocation.href)).toBe(
    "https://linkx.invalid/modules/saved/index.html?tab=saved#list",
  );
  expect(new URL(popup.url()).pathname).toBe(new URL(page.url()).pathname);
  await health(popup);
  await popup.locator("#back").click();
  await expect(popup.locator("#lx-wrap")).toBeVisible();
  await popup.reload();
  await expect(popup.locator("#lx-wrap")).toBeVisible();
  await popup.close();
  expect(audit).toEqual({ errors: [], requests: [] });
});
