// Owner decision 2026-12-01 (ratifies ffba17c, supersedes UX-038's 2026-08-21 ruling):
// the right rail is visible by default and the topbar toggle's choice survives a restart.
// Deep links (artifact chips) force-show transiently without overwriting the stored
// preference. Probe: the rail's `.right-rail` aside, rendered only while the rail is shown.
import { expect } from "@playwright/test";
import { test } from "./fixtures";

async function setRailPref(page: import("@playwright/test").Page, hidden: boolean | null) {
  await page.goto("/");
  await page.evaluate((h) => {
    localStorage.setItem("ocw-e2e-rail-default", "1"); // opt out of the fixture seed
    if (h === null) localStorage.removeItem("coworker:rail-hidden:v1");
    else localStorage.setItem("coworker:rail-hidden:v1", h ? "1" : "0");
  }, hidden);
  await page.reload();
}

// "Rail absent" only means something once the session has rendered: until then nothing
// is on the page, so wait for the composer and the toggle's hidden-state label first.
async function expectRailHidden(page: import("@playwright/test").Page) {
  await expect(page.getByPlaceholder(/Ask the coworker/)).toBeVisible();
  await expect(page.getByRole("button", { name: "Show side panel", exact: true })).toBeVisible();
  await expect(page.locator(".right-rail")).toHaveCount(0);
}

test("rail is visible by default; the toggle persists across restarts", async ({ page }) => {
  await setRailPref(page, null);
  await expect(page.locator(".right-rail")).toBeVisible();

  // Hide it: the choice must survive a reload ("restart").
  await page.getByRole("button", { name: "Hide side panel", exact: true }).click();
  await expectRailHidden(page);
  await page.reload();
  await expectRailHidden(page);

  // Show it: that persists too.
  await page.getByRole("button", { name: "Show side panel", exact: true }).click();
  await expect(page.locator(".right-rail")).toBeVisible();
  await page.reload();
  await expect(page.locator(".right-rail")).toBeVisible();
});

test("an artifact chip force-shows the rail without overwriting the hidden preference", async ({ page }) => {
  await setRailPref(page, true);
  await expectRailHidden(page);
  // "show the report" makes the fixture echo carry an [artifact:] chip.
  await page.getByPlaceholder(/Ask the coworker/).fill("show the report");
  await page.getByRole("button", { name: "Send" }).click();

  // The transcript's artifact chip opens the viewer in the rail even though it is hidden.
  await page.getByTestId("artifact-chip").click();
  await expect(page.locator(".right-rail")).toBeVisible();
  await expect(page.getByTestId("artifact-frame")).toBeVisible();

  // The stored preference is untouched: a reload has the rail hidden again.
  await page.reload();
  await expectRailHidden(page);
});
