import { expect, test, type Page } from "@playwright/test";

interface ViewerWindow extends Window {
  viewer: { isReady(): boolean; state: { toJSON(): Record<string, any> } };
}

const viewerState = async (page: Page) => {
  const frame = page.frame({ url: /\/viewer\// })!;
  // Over a real network the frame exists before its script has arrived and the scene is set.
  await frame.waitForFunction(() => !!(window as unknown as ViewerWindow).viewer?.state.toJSON().layers?.length);
  return frame.evaluate(() => (window as unknown as ViewerWindow).viewer.state.toJSON());
};

const neurons = async (page: Page): Promise<string[]> =>
  (await viewerState(page)).layers.find((l: { name: string }) => l.name === "neurons").segments;

test.beforeEach(({ page }) => {
  page.on("pageerror", (e) => {
    throw e;
  });
});

test("search the worm, open AVAL, and show its partners in 3D", async ({ page }) => {
  await page.goto("/d/worm-hermaphrodite");
  await expect(page.getByText("302 cells")).toBeVisible();
  await page.getByLabel("Find a neuron").fill("aval");
  await page.getByRole("link", { name: /^AVAL/ }).click();
  await expect(page.getByRole("heading", { name: "AVAL" })).toBeVisible();

  await page.getByRole("tab", { name: /Outputs/ }).click();
  await expect(page.getByRole("link", { name: "VA08", exact: true })).toBeVisible();
  await expect(page.getByText("Loading shapes…")).toBeHidden({ timeout: 20_000 });
  expect(await neurons(page)).toHaveLength(1);
  await page.getByRole("button", { name: /Show the strongest 10/ }).click();
  await expect.poll(async () => (await neurons(page)).length).toBe(11);
  await page.getByRole("button", { name: "Clear partners from 3D" }).click();
  await expect.poll(async () => (await neurons(page)).length).toBe(1);
});

test("the camera stays where the person left it when partners are added", async ({ page }) => {
  await page.goto("/d/worm-hermaphrodite/AVAL");
  await expect(page.getByText("Loading shapes…")).toBeHidden({ timeout: 20_000 });
  const box = (await page.locator("iframe").boundingBox())!;
  // Without a GPU a drag can start before the viewer has drawn the frame under the pointer,
  // and is then ignored. Repeat the drag until the view has turned.
  await expect(async () => {
    await page.mouse.move(box.x + 300, box.y + 300);
    await page.waitForTimeout(300);
    await page.mouse.down();
    for (let i = 1; i <= 8; i++) {
      await page.mouse.move(box.x + 300 + 15 * i, box.y + 300 + 10 * i);
      await page.waitForTimeout(30);
    }
    await page.mouse.up();
    expect((await viewerState(page)).projectionOrientation[0]).not.toBeCloseTo(-0.5, 2);
  }).toPass({ timeout: 25_000 });
  const turned = (await viewerState(page)).projectionOrientation;
  await page.getByRole("button", { name: /Show the strongest 10/ }).click();
  await expect.poll(async () => (await neurons(page)).length).toBe(11);
  expect((await viewerState(page)).projectionOrientation).toEqual(turned);
});

test("the drawing on the home page leads to a neuron", async ({ page }) => {
  await page.goto("/");
  const worm = page.getByRole("img", { name: /302 neurons/ });
  await expect(page.getByText("100 µm")).toBeVisible();
  const box = (await worm.boundingBox())!;
  await worm.hover({ position: { x: box.width * 0.35, y: box.height * 0.9 } });
  const name = await page.locator(".tip b").textContent();
  await worm.click({ position: { x: box.width * 0.35, y: box.height * 0.9 } });
  await expect(page).toHaveURL(`/d/worm-hermaphrodite/${name}`);
});

test("follow the fly's giant fiber through its partner table", async ({ page }) => {
  await page.goto("/d/fly-male");
  await page.getByLabel("Find a neuron").fill("DNp01");
  await expect(page.getByText(/^2 cells/)).toBeVisible();
  await page.getByRole("link", { name: /DNp01\(GF\)_R/ }).click();
  await expect(page.getByRole("tab", { name: "Inputs 422" })).toBeVisible();
  await page.getByLabel("Group by type").check();
  await page.getByRole("link", { name: "LC4", exact: true }).click();
  await expect(page.getByLabel("Find a neuron")).toHaveValue("LC4");
  await expect(page.getByText(/^126 cells named exactly/)).toBeVisible();
});

test("download a partner table", async ({ page }) => {
  await page.goto("/d/worm-male/AVAL");
  const [file] = await Promise.all([page.waitForEvent("download"), page.getByRole("button", { name: "Download CSV" }).click()]);
  expect(file.suggestedFilename()).toBe("worm-male_AVAL.csv");
  const { readFile } = await import("node:fs/promises");
  const lines = (await readFile(await file.path(), "utf8")).trim().split("\n");
  expect(lines[0]).toBe("direction,neuron,id,type,group,weight_sections");
  expect(lines.length).toBeGreaterThan(50);
});

test("find routes in the worm and between fly cell types", async ({ page }) => {
  await page.goto("/routes?in=worm-hermaphrodite&from=ASHL&to=VA05");
  await expect(page.getByText("2 steps")).toBeVisible();
  await expect(page.locator(".routes li").first()).toContainText("AVAL");
  await page.getByLabel("From", { exact: true }).fill("nonsense");
  await expect(page.getByRole("alert")).toContainText("“nonsense” is not a neuron");
  await page.getByLabel("Animal").selectOption("fly-male");
  await expect(page.locator(".routes li").first()).toContainText("LC4");
  await expect(page.locator(".routes li").first()).toContainText("%");
});

test("comparison figures and their tables", async ({ page }) => {
  await page.goto("/compare");
  await expect(page.getByRole("row", { name: /^Neurons/ })).toContainText("166,694");
  await expect(page.locator(".chart svg")).toHaveCount(4);
  await page.getByText("Show the numbers").last().click();
  await expect(page.getByRole("row", { name: /Feed-forward/ })).toContainText("2,281");
});

test("unknown addresses explain themselves", async ({ page }) => {
  await page.goto("/d/worm-hermaphrodite/XYZ");
  await expect(page.getByRole("alert")).toContainText("no neuron “XYZ”");
  await page.goto("/d/dodo");
  await expect(page.getByRole("heading")).toContainText("No dataset has this address");
});

test("no page scrolls sideways on a phone", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  for (const path of ["/", "/d/fly-male/10001", "/compare", "/routes", "/about"]) {
    await page.goto(path);
    await page.waitForLoadState("networkidle").catch(() => {});
    expect(await page.evaluate(() => document.documentElement.scrollWidth), path).toBeLessThanOrEqual(390);
  }
});

test("every page opens from its own address, and a missing data file is a 404", async ({ request }) => {
  for (const path of ["/", "/d/fly-male", "/d/worm-hermaphrodite/AVAL", "/routes", "/compare", "/about"]) {
    const page = await request.get(path, { maxRedirects: 0 });
    expect(page.status(), path).toBe(200);
    expect(await page.text(), path).toContain('<div id="root">');
  }
  for (const path of ["/data/fly-male/missing.bin", "/assets/missing.js", "/viewer/missing.js"])
    expect((await request.get(path)).status(), path).toBe(404);
});
