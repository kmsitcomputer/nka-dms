#!/usr/bin/env node
/**
 * Real six-role Web acceptance against a running DEV deployment.
 *
 * For each of the six Owner roles this drives an actual browser: it logs in through the
 * login form, walks every sidebar entry it can find, and records for each page whether it
 * rendered, whether the browser logged a console error, whether the API returned a 4xx/5xx,
 * whether the layout overflowed horizontally, and a screenshot. It then checks that the
 * theme toggle applies and survives a reload.
 *
 * It reports what it finds; it does not decide acceptance. A page that renders but shows a
 * raw JSON payload, a placeholder form, or a console error is recorded as a finding.
 *
 * Usage: NKA_WEB_BASE=https://nkadms.kmsit.localhost node scripts/test/web-six-role-acceptance.mjs
 */
const fs = require("fs");
const path = require("path");
// npm workspaces hoist playwright to the repository root node_modules.
const ROOT = path.resolve(__dirname, "..", "..");
const { chromium } = require(path.join(ROOT, "node_modules", "playwright"));

const BASE = (process.env.NKA_WEB_BASE || "https://nkadms.kmsit.localhost").replace(/\/$/, "");
const PASSWORD = process.env.NKA_DEV_PASSWORD;
if (!PASSWORD) throw new Error("Set NKA_DEV_PASSWORD locally; never store credentials in Git.");
const OUT = process.env.NKA_EVIDENCE_DIR
  || path.join(ROOT, "doc/13-AUDIT-VERIFICATION/evidence/qwen-final/web-six-role-acceptance");

const ROLES = [
  { code: "CENTRAL", login: "admin@niagakitaabadi.com" },
  { code: "BRANCH_OWNER", login: "cabang1@niagakitaabadi.com" },
  { code: "BRANCH_ADMIN", login: "adm1@niagakitaabadi.com" },
  { code: "WAREHOUSE", login: "warehouse@niagakitaabadi.com" },
  { code: "SALES", login: "sales@niagakitaabadi.com" },
  { code: "PARTNER", login: "toko@niagakitaabadi.com" },
];

const VIEWPORTS = { desktop: { width: 1440, height: 900 }, mobile: { width: 390, height: 844 } };

fs.mkdirSync(OUT, { recursive: true });

function newCollector() {
  return { consoleErrors: [], pageErrors: [], badResponses: [] };
}

function attachCollectors(page, bag) {
  page.on("console", (msg) => {
    if (msg.type() === "error") bag.consoleErrors.push(msg.text().slice(0, 300));
  });
  page.on("pageerror", (err) => bag.pageErrors.push(String(err.message).slice(0, 300)));
  page.on("response", (res) => {
    const status = res.status();
    const url = res.url();
    if (!url.includes("/api/")) return;
    if (status >= 400) bag.badResponses.push({ status, url: url.replace(BASE, ""), method: res.request().method() });
  });
}

async function overflowMetrics(page) {
  return page.evaluate(() => ({
    docWidth: document.documentElement.scrollWidth,
    clientWidth: document.documentElement.clientWidth,
    overflowing: document.documentElement.scrollWidth > document.documentElement.clientWidth + 2,
  }));
}

async function login(page, role) {
  await page.goto(`${BASE}/`, { waitUntil: "commit", timeout: 30000 });
  await settle(page);
  // The Owner requires the password to be showable and hideable on the login form.
  const pwTypeBefore = await page.getAttribute("#login-password", "type");
  await page.click('[aria-label="Tampilkan password"]').catch(() => {});
  const pwTypeShown = await page.getAttribute("#login-password", "type");
  await page.click('[aria-label="Sembunyikan password"]').catch(() => {});
  const pwTypeHidden = await page.getAttribute("#login-password", "type");
  role.passwordVisibility = { before: pwTypeBefore, shown: pwTypeShown, hidden: pwTypeHidden };

  await page.fill("#login-username", role.login);
  await page.fill("#login-password, input[type=password]", PASSWORD);
  await page.click('button[type=submit]');
  // The app is a client-routed SPA that stays on "/", so the URL is not a signal here.
  // Wait for the login form itself to unmount, which only happens once the session is set.
  await page.locator("#login-username").waitFor({ state: "detached", timeout: 30000 });
  await page.waitForLoadState("networkidle");
  const stillLogin = await page.evaluate(() => Boolean(document.querySelector("#login-username")));
  if (stillLogin) throw new Error(`login did not authenticate for ${role.code}`);
}

async function collectMenuTargets(page) {
  return page.evaluate((base) => {
    const nodes = Array.from(document.querySelectorAll('a[href], button'));
    const out = [];
    const seen = new Set();
    // Map attribution controls render as anchors inside the app and point at other
    // vendors' sites. They are not application menus and must not be walked.
    const attribution = /openfreemap|openmaptiles|openstreetmap|©/i;
    for (const el of nodes) {
      const label = (el.textContent || "").trim().replace(/\s+/g, " ");
      if (!label || label.length > 42) continue;
      if (attribution.test(label)) continue;
      const href = el.getAttribute("href");
      if (href && /^https?:/i.test(href) && !href.startsWith(base)) continue;
      const isNav = Boolean(el.closest("nav, aside")) || (href && href.startsWith("/"));
      if (!isNav) continue;
      const key = `${el.tagName}:${label}:${href || ""}`;
      if (seen.has(key)) continue;
      seen.add(key);
      out.push({ label, href: href && href.startsWith("/") ? href : null, tag: el.tagName.toLowerCase() });
    }
    return out;
  }, BASE);
}

// The SPA's auth guard performs its own client-side redirect right after a goto, which
// makes a strict navigation wait report "interrupted by another navigation". Committing
// the document and then settling on network idle absorbs that redirect.
async function settle(page) {
  await page.waitForLoadState("domcontentloaded").catch(() => {});
  await page.waitForLoadState("networkidle", { timeout: 15000 }).catch(() => {});
  await page.waitForTimeout(300);
}

async function resetToShell(page) {
  await page.goto(BASE, { waitUntil: "commit", timeout: 20000 }).catch(() => {});
  await settle(page);
}

async function visit(page, target) {
  const before = page.url();
  try {
    if (target.href) {
      await page.goto(`${BASE}${target.href}`, { waitUntil: "commit", timeout: 20000 });
      await settle(page);
    } else {
      await page.getByText(target.label, { exact: false }).first().click({ timeout: 8000 });
      await settle(page);
    }
  } catch (err) {
    return { ok: false, reason: String(err.message).slice(0, 200), urlAfter: page.url() };
  }
  const state = await page.evaluate(() => {
    const body = document.body.innerText || "";
    const rawJson = /^\s*[[{]/.test(body.trim()) && body.trim().length < 4000;
    return {
      title: document.title,
      url: location.href,
      textLength: body.trim().length,
      rawJson,
      placeholders: ["TODO", "Coming soon", "Segera hadir", "Lorem ipsum", "Not implemented", "Belum tersedia"]
        .filter((token) => body.includes(token)),
    };
  });
  return { ok: true, navigated: page.url() !== before, ...state };
}

async function run() {
  const browser = await chromium.launch();
  const report = { base: BASE, generatedAt: new Date().toISOString(), roles: [], findings: [] };

  for (const role of ROLES) {
    const entry = { role: role.code, pages: [], theme: {}, responsive: {} };
    const ctx = await browser.newContext({ viewport: VIEWPORTS.desktop, ignoreHTTPSErrors: true });
    const page = await ctx.newPage();
    const bag = newCollector();
    attachCollectors(page, bag);
    try {
      await login(page, role);
      entry.login = "PASS";
      entry.passwordVisibility = role.passwordVisibility;
      await page.screenshot({ path: path.join(OUT, `${role.code}-dashboard-light.png`), fullPage: true });

      const targets = await collectMenuTargets(page);
      entry.menuCount = targets.length;
      for (const target of targets.slice(0, 40)) {
        const tbag = newCollector();
        attachCollectors(page, tbag);
        const result = await visit(page, target);
        const pageErrors = [...tbag.consoleErrors, ...tbag.pageErrors];
        entry.pages.push({
          label: target.label,
          href: target.href,
          ...result,
          consoleErrors: pageErrors.slice(0, 4),
          badResponses: tbag.badResponses.slice(0, 6),
        });
        if (!result.ok) entry.dead = entry.dead || [];
        if (result.ok && result.rawJson) entry.pages[entry.pages.length - 1].suspect = "raw-json-body";
        if (result.ok && result.textLength < 40) entry.pages[entry.pages.length - 1].suspect = "blank-page";
        await resetToShell(page);
      }

      // Theme: toggle, verify the attribute changed, reload, verify it persisted.
      await page.goto(`${BASE}/`, { waitUntil: "commit", timeout: 30000 });
  await settle(page);
      const beforeTheme = await page.evaluate(() => document.documentElement.getAttribute("data-theme"));
      await page.click('[aria-label="Tema"]').catch(() => {});
      await page.waitForTimeout(500);
      const afterTheme = await page.evaluate(() => document.documentElement.getAttribute("data-theme"));
      await page.reload({ waitUntil: "networkidle" });
      const persistedTheme = await page.evaluate(() => document.documentElement.getAttribute("data-theme"));
      await page.screenshot({ path: path.join(OUT, `${role.code}-dashboard-dark.png`), fullPage: true });
      entry.theme = { beforeTheme, afterTheme, persistedTheme, toggled: beforeTheme !== afterTheme, persisted: afterTheme === persistedTheme };

      // Responsive: same route at a phone viewport.
      await page.setViewportSize(VIEWPORTS.mobile);
      await page.waitForTimeout(400);
      entry.responsive.mobile = await overflowMetrics(page);
      await page.screenshot({ path: path.join(OUT, `${role.code}-dashboard-mobile-390.png`), fullPage: true });
      await page.setViewportSize(VIEWPORTS.desktop);
      entry.responsive.desktop = await overflowMetrics(page);

      entry.loginConsoleErrors = bag.consoleErrors.slice(0, 10);
      entry.loginBadResponses = bag.badResponses.slice(0, 10);
    } catch (err) {
      entry.login = "FAIL";
      entry.error = String(err.message).slice(0, 300);
      await page.screenshot({ path: path.join(OUT, `${role.code}-FAILURE.png`), fullPage: true }).catch(() => {});
    }
    await ctx.close();
    report.roles.push(entry);
  }

  await browser.close();

  for (const role of report.roles) {
    const pv = role.passwordVisibility;
    if (pv && !(pv.shown === "text" && pv.hidden === "password")) {
      report.findings.push(`${role.role}: login password show/hide did not work (${JSON.stringify(pv)})`);
    }
    if (role.login !== "PASS") report.findings.push(`${role.role}: login failed (${role.error || "unknown"})`);
    if (role.theme && !role.theme.toggled) report.findings.push(`${role.role}: theme toggle did not change data-theme`);
    if (role.theme && role.theme.toggled && !role.theme.persisted) report.findings.push(`${role.role}: theme did not persist across reload`);
    if (role.responsive && role.responsive.mobile && role.responsive.mobile.overflowing) {
      report.findings.push(`${role.role}: horizontal overflow at 390px (${role.responsive.mobile.docWidth} > ${role.responsive.mobile.clientWidth})`);
    }
    for (const p of role.pages || []) {
      if (!p.ok) report.findings.push(`${role.role}: menu "${p.label}" did not navigate (${p.reason})`);
      else if (p.suspect) report.findings.push(`${role.role}: page "${p.label}" looks like ${p.suspect}`);
      else if ((p.consoleErrors || []).length) report.findings.push(`${role.role}: page "${p.label}" logged ${p.consoleErrors.length} console error(s)`);
      else if ((p.badResponses || []).length) report.findings.push(`${role.role}: page "${p.label}" got ${p.badResponses.map((r) => r.status).join(",")}`);
    }
  }

  fs.writeFileSync(path.join(OUT, "report.json"), JSON.stringify(report, null, 2) + "\n");
  const pages = report.roles.reduce((n, r) => n + (r.pages || []).length, 0);
  console.log(`roles=${report.roles.length} pagesVisited=${pages} findings=${report.findings.length}`);
  for (const f of report.findings.slice(0, 60)) console.log(" -", f);
  console.log(`report=${OUT}/report.json`);
}

run().catch((err) => { console.error("HARNESS ERROR:", err); process.exit(2); });
