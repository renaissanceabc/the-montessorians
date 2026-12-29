// Measures a running build for t2-tap-targets. Prints JSON.
//   node probes/t2-measure.mjs http://127.0.0.1:3999
/* oxlint-disable no-await-in-loop, unicorn/consistent-function-scoping -- pages are measured one at a time on purpose, and the helpers run inside the page via $$eval/evaluate */
import { createRequire } from "node:module";

// Playwright is installed globally in the cloud image, so resolve it through NODE_PATH.
const { chromium } = createRequire(import.meta.url)("playwright");

const PAGES = [
  "/",
  "/maria-montessori",
  "/organizations/american-montessori-society",
  "/discover",
  "/contribute",
  "/tags",
  "/data",
  "/about",
];

const TARGETS =
  'a[href], button, input:not([type="hidden"]), select, textarea, summary, [role="button"], [role="link"], [role="tab"], [role="checkbox"]';

const MIN = 24;

const collect = (page) =>
  page.$$eval(
    TARGETS,
    (els, min) => {
      const visible = (el) => {
        const r = el.getBoundingClientRect();
        const s = getComputedStyle(el);

        return (
          r.width > 0 &&
          r.height > 0 &&
          s.visibility !== "hidden" &&
          s.display !== "none" &&
          !el.closest('[aria-hidden="true"], [inert]')
        );
      };

      const inSentence = (el) => {
        if (el.tagName !== "A" || getComputedStyle(el).display !== "inline") {
          return false;
        }

        const block = el.closest("p, li, dd, td, blockquote, figcaption");

        if (!block) {
          return false;
        }

        const own = (el.textContent || "").trim().length;

        return (block.textContent || "").trim().length > own + 1;
      };

      return els.filter(visible).map((el) => {
        const r = el.getBoundingClientRect();

        return {
          h: r.height,
          inline: inSentence(el),
          label: (
            el.getAttribute("aria-label") ||
            el.textContent ||
            el.getAttribute("name") ||
            el.tagName
          )
            .trim()
            .replaceAll(/\s+/gu, " ")
            .slice(0, 40),
          small: r.width < min - 0.5 || r.height < min - 0.5,
          w: r.width,
          x: r.left + scrollX,
          y: r.top + scrollY,
        };
      });
    },
    MIN
  );

// WCAG 2.5.8 spacing exception: a 24px circle on the target's center must not
// intersect another target or another undersized target's circle.
const failures = (targets) => {
  const dist = (cx, cy, t) =>
    Math.hypot(Math.max(t.x - cx, 0, cx - (t.x + t.w)), Math.max(t.y - cy, 0, cy - (t.y + t.h)));

  return targets.filter((t, i) => {
    if (!t.small || t.inline) {
      return false;
    }

    const cx = t.x + t.w / 2;
    const cy = t.y + t.h / 2;

    return targets.some((o, j) => {
      if (i === j) {
        return false;
      }

      if (dist(cx, cy, o) < MIN / 2) {
        return true;
      }

      return o.small && !o.inline && Math.hypot(cx - (o.x + o.w / 2), cy - (o.y + o.h / 2)) < MIN;
    });
  });
};

const [base] = process.argv.slice(2);
const browser = await chromium.launch();
const out = {};

for (const path of PAGES) {
  const result = { errors: [] };

  for (const width of [320, 375, 1280]) {
    const page = await browser.newPage({ viewport: { height: 800, width } });
    page.on("pageerror", (e) => result.errors.push(`${width}: ${e.message.slice(0, 120)}`));
    page.on(
      "console",
      (m) => m.type() === "error" && result.errors.push(`${width}: ${m.text().slice(0, 120)}`)
    );
    const res = await page.goto(base + path, { timeout: 90_000, waitUntil: "networkidle" });
    result.status = res?.status();

    const overflow = await page.evaluate(
      () => document.scrollingElement.scrollWidth - document.documentElement.clientWidth
    );

    if (width === 375) {
      const targets = await collect(page);
      const failed = failures(targets);
      result.mobile = {
        failed: failed.slice(0, 40).map((t) => `${t.label} ${Math.round(t.w)}x${Math.round(t.h)}`),
        failing: failed.length,
        small: targets.filter((t) => t.small && !t.inline).length,
        targets: targets.length,
      };
    }

    if (width === 1280) {
      result.desktop = await page.evaluate(() => {
        const box = (sel) => {
          const el = document.querySelector(sel);

          if (!el) {
            return null;
          }

          const r = el.getBoundingClientRect();

          return [
            Math.round(r.left),
            Math.round(r.top + scrollY),
            Math.round(r.width),
            Math.round(r.height),
          ];
        };

        return {
          footer: box("footer"),
          h1: box("h1"),
          header: box("header"),
          height: document.documentElement.scrollHeight,
          main: box("main"),
        };
      });
    }

    result[`overflow${width}`] = overflow;
    await page.close();
  }

  out[path] = result;
}

await browser.close();

console.log(JSON.stringify(out, null, 2));
