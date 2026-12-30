"use strict";
const assert = require("node:assert/strict");
const path = require("node:path");
const { pathToFileURL } = require("node:url");
const fs = require("node:fs");
const { chromium } = require("playwright");
const AxeBuilder = require("@axe-core/playwright").default;
const root = path.join(__dirname, "..");
const local = pathToFileURL(path.join(root, "web", "index.html")).href;
async function main() {
  const browser = await chromium.launch(
    process.env.REVOKEREADY_SYSTEM_CHROME === "1"
      ? { channel: "chrome", headless: true }
      : { headless: true },
  );
  const errors = [],
    network = [];
  const context = await browser.newContext({
    viewport: { width: 1440, height: 1100 },
    acceptDownloads: true,
    colorScheme: "light",
  });
  async function wire(page) {
    page.on("pageerror", (e) => errors.push(e.message));
    page.on("request", (req) => {
      if (/^https?:/.test(req.url())) network.push(req.url());
    });
    page.on("dialog", (dialog) => dialog.accept());
    await page.goto(local);
    await page
      .getByRole("heading", { name: "Disconnect is not revocation." })
      .waitFor();
    assert.equal(await page.locator("#actor-count").innerText(), "0");
  }
  try {
    const page = await context.newPage();
    await wire(page);
    await page.getByRole("button", { name: "Load sample drill" }).click();
    assert.equal(await page.locator("#actor-count").innerText(), "2");
    assert.equal(await page.locator("#plan-count").innerText(), "3");
    assert.ok(
      (await page.locator("#plan").innerText()).includes(
        "Other declared consumers: Build Worker",
      ),
    );
    assert.ok(
      (await page.locator("#plan").innerText()).includes("Unknown mapping"),
    );
    const beforeTargets = await page.locator("#targets input:checked").count();
    assert.equal(beforeTargets, 1);
    await page.locator("#targets-all").click();
    assert.equal(
      await page.locator("#targets input:checked").count(),
      await page.locator("#targets input").count(),
    );
    await page.locator("#targets-clear").click();
    assert.equal(await page.locator("#targets input:checked").count(), 0);
    await page.locator("#targets input[value=A001]").check();
    assert.equal(await page.locator("#targets input:checked").count(), 1);
    const accessibility = await new AxeBuilder({ page })
      .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"])
      .analyze();
    assert.deepEqual(
      accessibility.violations.map((v) => ({
        id: v.id,
        targets: v.nodes.map((n) => n.target),
      })),
      [],
    );
    if (process.env.CAPTURE_DOCS === "1") {
      await page.screenshot({
        path: path.join(root, "docs", "images", "revokeready-demo.png"),
        fullPage: false,
      });
      await page.locator("#plan").screenshot({
        path: path.join(root, "docs", "images", "revokeready-plan.png"),
      });
    }
    await page.locator("#obs-grant").selectOption("G002");
    await page.locator("#obs-kind").selectOption("client-disconnected");
    await page.locator("#attest").check();
    await page.locator("#obs-submit").click();
    assert.ok(
      (await page.locator("#plan").innerText()).includes(
        "Client disconnected only",
      ),
    );
    assert.equal(await page.locator("#report-count").innerText(), "0");
    await page.locator("#obs-kind").selectOption("issuer-absence-observed");
    assert.equal(await page.locator("#attest").isChecked(), false);
    await page.locator("#attest").check();
    await page.locator("#obs-submit").click();
    assert.equal(await page.locator("#report-count").innerText(), "1");
    assert.ok(
      (await page.locator("#plan-summary").innerText()).includes(
        "Coverage gap",
      ),
    );
    const grantItem = page
      .locator("#grants li")
      .filter({ hasText: "Research project key" });
    assert.equal(
      await grantItem.getByRole("button", { name: "Edit" }).isDisabled(),
      true,
    );
    assert.equal(
      await grantItem.getByRole("button", { name: "Remove" }).isDisabled(),
      true,
    );
    await page.locator("#obs-kind").selectOption("reauthorized");
    await page.locator("#attest").check();
    await page.locator("#obs-submit").click();
    assert.equal(await page.locator("#report-count").innerText(), "0");
    assert.ok(
      (await page.locator("#plan").innerText()).includes("Reauthorized"),
    );
    const [download] = await Promise.all([
      page.waitForEvent("download"),
      page.getByRole("button", { name: "Export redacted plan" }).click(),
    ]);
    const json = JSON.parse(fs.readFileSync(await download.path(), "utf8"));
    assert.equal(json.attestation, "user-reported-only");
    assert.ok(!JSON.stringify(json).includes("Research Agent"));
    assert.ok(!JSON.stringify(json).includes("G002"));
    assert.equal(json.unknownCoverage, true);
    const [saved] = await Promise.all([
      page.waitForEvent("download"),
      page.getByRole("button", { name: "Save private JSON" }).click(),
    ]);
    const privatePath = await saved.path();
    assert.ok(
      JSON.parse(fs.readFileSync(privatePath, "utf8")).observations.length ===
        3,
    );
    await page.getByRole("button", { name: "New tabletop" }).click();
    assert.equal(await page.locator("#actor-count").innerText(), "0");
    await page.locator("#import").setInputFiles(privatePath);
    await page.getByText("Imported validated inventory.").waitFor();
    assert.equal(await page.locator("#actor-count").innerText(), "2");
    assert.equal(await page.locator("#ledger tr").count(), 3);
    await page.locator("#import").setInputFiles({
      name: "invalid.json",
      mimeType: "application/json",
      buffer: Buffer.from('{"x":1,"x":2}'),
    });
    await page
      .getByText("Input contains duplicate or reserved JSON keys.")
      .waitFor();
    assert.equal(await page.locator("#actor-count").innerText(), "2");
    await page
      .getByRole("button", { name: "Start new incident workspace" })
      .click();
    assert.equal(await page.locator("#mode-display").innerText(), "INCIDENT");
    assert.equal(await page.locator("#owner").inputValue(), "unknown");
    assert.equal(await page.locator("#scope").inputValue(), "unknown");
    await page.locator("#actor-alias").fill("Pilot Worker");
    await page.locator("#actor-submit").click();
    await page.locator("#grant-alias").fill("Pilot Git access");
    await page.locator("#kind").selectOption("github-pat");
    await page.locator("#coverage").selectOption("known-as-reported");
    await page.locator("#consumers input").check();
    await page.locator("#grant-submit").click();
    await page.locator("#targets input").check();
    assert.equal(await page.locator("#plan-count").innerText(), "1");
    assert.equal(await page.locator("#report-count").innerText(), "0");
    await page.locator("#actor-alias").fill("ghp_EXAMPLECAUTION123456789");
    await page.locator("#actor-submit").click();
    await page
      .getByText("Choose a short, unique alias", { exact: false })
      .waitFor();
    assert.equal(await page.locator("#actor-count").innerText(), "1");
    const mobile = await context.newPage();
    await mobile.setViewportSize({ width: 390, height: 844 });
    await wire(mobile);
    await mobile.getByRole("button", { name: "Load sample drill" }).click();
    const dims = await mobile.evaluate(() => ({
      screen: window.innerWidth,
      body: document.documentElement.scrollWidth,
    }));
    assert.ok(
      dims.body <= dims.screen + 1,
      `mobile overflow ${dims.body}/${dims.screen}`,
    );
    if (process.env.CAPTURE_DOCS === "1")
      await mobile.screenshot({
        path: path.join(root, "docs", "images", "revokeready-mobile.png"),
        fullPage: false,
      });
    assert.deepEqual(errors, []);
    assert.deepEqual(network, []);
    console.log(
      "Browser workflow PASS: local file, synthetic drill, shared impact, observation gating, redaction, save/import, malformed import, mode reset, manual inventory, 390px layout; axe WCAG 2.1 A/AA automated checks; zero HTTP requests.",
    );
  } finally {
    await context.close();
    await browser.close();
  }
}
main().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
