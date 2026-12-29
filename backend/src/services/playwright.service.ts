import {
  chromium,
  type Browser,
  type BrowserContext,
  type Page,
} from "playwright";
import type { PersonaId } from "../types/synthux.js";

export interface InteractiveElementInfo {
  index: number;
  tag: string;
  role: string;
  text: string;
  href?: string;
  hasAccessibleName: boolean;
}

export interface PageInspectionResult {
  url: string;
  title: string;
  hasHorizontalOverflow: boolean;
  missingAltImagesCount: number;
  interactiveElements: InteractiveElementInfo[];
}

export interface RuntimeIssue {
  type: "console_error" | "page_error" | "network_error";
  message: string;
}

const PERSONA_CONTEXT_OPTIONS: Record<
  PersonaId,
  {
    viewport: { width: number; height: number };
    isMobile?: boolean;
    hasTouch?: boolean;
  }
> = {
  first_time_visitor: { viewport: { width: 1280, height: 800 } },
  accessibility_user: { viewport: { width: 1280, height: 800 } },
  mobile_user: {
    viewport: { width: 390, height: 844 },
    isMobile: true,
    hasTouch: true,
  },
  ecommerce_customer: { viewport: { width: 1440, height: 900 } },
  experienced_user: { viewport: { width: 1440, height: 900 } },
};

let sharedBrowser: Browser | null = null;
let browserLaunchPromise: Promise<Browser> | null = null;

export async function getBrowser(): Promise<Browser> {
  if (sharedBrowser && sharedBrowser.isConnected()) {
    return sharedBrowser;
  }

  if (!browserLaunchPromise) {
    browserLaunchPromise = chromium
      .launch({
        headless: true,
        args: ["--no-sandbox", "--disable-dev-shm-usage"],
      })
      .then((browser) => {
        sharedBrowser = browser;
        browser.on("disconnected", () => {
          sharedBrowser = null;
          browserLaunchPromise = null;
        });
        return browser;
      })
      .finally(() => {
        browserLaunchPromise = null;
      });
  }

  return browserLaunchPromise;
}

export async function closeBrowser(): Promise<void> {
  if (sharedBrowser) {
    await sharedBrowser.close();
    sharedBrowser = null;
  }
}

export async function createIsolatedContext(
  persona: PersonaId,
): Promise<{ context: BrowserContext; page: Page; viewport: { width: number; height: number } }> {
  const browser = await getBrowser();
  const preset = PERSONA_CONTEXT_OPTIONS[persona];

  const context = await browser.newContext({
    viewport: preset.viewport,
    ...(preset.isMobile !== undefined ? { isMobile: preset.isMobile } : {}),
    ...(preset.hasTouch !== undefined ? { hasTouch: preset.hasTouch } : {}),
  });

  context.setDefaultTimeout(15_000);
  context.setDefaultNavigationTimeout(20_000);

  const page = await context.newPage();
  return { context, page, viewport: preset.viewport };
}

export function attachRuntimeListeners(
  page: Page,
  issues: RuntimeIssue[],
): void {
  page.on("console", (msg) => {
    if (msg.type() === "error") {
      issues.push({
        type: "console_error",
        message: msg.text().slice(0, 300),
      });
    }
  });

  page.on("pageerror", (err) => {
    issues.push({
      type: "page_error",
      message: err.message.slice(0, 300),
    });
  });

  page.on("response", (res) => {
    if (res.status() >= 400) {
      issues.push({
        type: "network_error",
        message: `HTTP ${res.status()} on ${res.url().slice(0, 200)}`,
      });
    }
  });
}

export async function inspectVisiblePage(
  page: Page,
): Promise<PageInspectionResult> {
  const title = await page.title();
  const url = page.url();

  const domSummary = await page.evaluate(() => {
    const hasHorizontalOverflow =
      document.documentElement.scrollWidth > window.innerWidth + 1;

    const images = Array.from(document.querySelectorAll("img"));
    const missingAltImagesCount = images.filter((img) => {
      const alt = img.getAttribute("alt");
      return alt === null || alt.trim().length === 0;
    }).length;

    const candidates = Array.from(
      document.querySelectorAll<HTMLElement>(
        'a, button, input, select, textarea, [role="button"]',
      ),
    );

    const interactiveElements: InteractiveElementInfo[] = [];

    for (const el of candidates) {
      if (interactiveElements.length >= 25) break;
      const rect = el.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) continue;

      const text = (
        el.innerText ||
        el.getAttribute("aria-label") ||
        el.getAttribute("placeholder") ||
        el.getAttribute("value") ||
        ""
      )
        .trim()
        .slice(0, 100);

      const href = el.getAttribute("href") ?? undefined;
      const item: InteractiveElementInfo = {
        index: interactiveElements.length,
        tag: el.tagName.toLowerCase(),
        role: el.getAttribute("role") ?? el.tagName.toLowerCase(),
        text,
        hasAccessibleName: text.length > 0,
      };
      if (href) item.href = href;
      interactiveElements.push(item);
    }

    return {
      hasHorizontalOverflow,
      missingAltImagesCount,
      interactiveElements,
    };
  });

  return {
    url,
    title,
    ...domSummary,
  };
}

export async function capturePageScreenshot(page: Page): Promise<Buffer> {
  return page.screenshot({
    type: "png",
    fullPage: false,
  });
}

const UNSAFE_TEXT_PATTERN = /delete|remove|logout|sign out|purchase|pay|submit/i;

export async function performSafeScrollAndInspect(
  page: Page,
): Promise<string> {
  await page.evaluate(() => {
    window.scrollBy({ top: Math.round(window.innerHeight * 0.6), behavior: "instant" });
  });
  await page.waitForTimeout(400);
  return "Scrolled viewport to inspect below-the-fold layout";
}

export async function performSafeLinkVisit(
  page: Page,
  elements: InteractiveElementInfo[],
): Promise<string | null> {
  const safeLink = elements.find(
    (el) =>
      el.tag === "a" &&
      el.href &&
      !el.href.startsWith("mailto:") &&
      !el.href.startsWith("tel:") &&
      !UNSAFE_TEXT_PATTERN.test(el.text),
  );

  if (!safeLink) return null;

  const locator = page.locator("a", { hasText: safeLink.text }).first();
  if ((await locator.count()) === 0) return null;

  await locator.click({ timeout: 8000 });
  await page.waitForLoadState("domcontentloaded", { timeout: 10_000 });
  return `Clicked safe link "${safeLink.text || safeLink.href}" -> ${page.url()}`;
}

export async function executeVisionAction(
  page: Page,
  action: { type: "click" | "scroll" | "back" | "done"; targetIndex?: number | undefined; reason: string },
  elements: InteractiveElementInfo[],
): Promise<string> {
  if (action.type === "done") {
    return `Completed: ${action.reason}`;
  }

  if (action.type === "scroll") {
    return performSafeScrollAndInspect(page);
  }

  if (action.type === "back") {
    await page.goBack({ waitUntil: "domcontentloaded", timeout: 10_000 }).catch(() => {});
    return `Navigated back -> ${page.url()}`;
  }

  const target =
    action.targetIndex !== undefined ? elements[action.targetIndex] : undefined;

  if (!target) {
    return "Skipped click: target element index not found";
  }

  if (
    UNSAFE_TEXT_PATTERN.test(target.text) ||
    target.href?.startsWith("mailto:") ||
    target.href?.startsWith("tel:")
  ) {
    return `Blocked unsafe click on "${target.text || target.href}"`;
  }

  if (target.text) {
    const locator = page.locator(target.tag, { hasText: target.text }).first();
    if ((await locator.count()) > 0) {
      await locator.click({ timeout: 8000 });
      await page.waitForLoadState("domcontentloaded", { timeout: 10_000 }).catch(() => {});
      return `Clicked <${target.tag}> "${target.text}" -> ${page.url()}`;
    }
  }

  return `Could not safely locate <${target.tag}> at index ${target.index}`;
}
