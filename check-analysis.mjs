import { chromium } from "playwright";
import { createServer } from "vite";
const s = await createServer({ server: { host: "127.0.0.1", port: 5298 } });
await s.listen();
const b = await chromium.launch({ channel: "chrome",args:["--enable-unsafe-swiftshader"] });
try {
  const p = await b.newPage({ viewport: { width: 1440, height: 810 } });
  p.on("pageerror", console.error);
  p.setDefaultTimeout(5000);
  await p.goto(s.resolvedUrls.local[0] + "analysis");
  await p.waitForSelector(".lab-detail .lab-atlas");
  await p.waitForSelector(".retinal-stage canvas");
  await p.waitForTimeout(900);
  await p.screenshot({ path: "analysis-3d.jpg" });
  await p.getByRole("button", { name: "Zoom in" }).click();
  await p.getByRole("button", { name: "Reset view" }).click();
  await p.locator(".lab-surfaces button").last().click();
  await p.getByRole("button", { name: "View diagram" }).click();
  await p.waitForTimeout(500);
  await p.screenshot({ path: "analysis.jpg", fullPage: true });
  await p.getByRole("switch", { name: "Exudates" }).click();
  await p.getByRole("button", { name: "View enhanced image" }).click();
  await p.getByRole("button", { name: /Left eye/ }).click();
  await p.getByRole("button", { name: "View diagram" }).click();
  await p.setViewportSize({ width: 390, height: 844 });
  await p.screenshot({ path: "analysis-mobile.jpg", fullPage: true });
  await p.locator(".lab-node.vessel").click();
  await p.keyboard.press("Escape");
  await p.getByRole("button", { name: "Dashboard", exact: true }).click();
  await p.waitForSelector(".ws-summary");
  await p.getByRole("button", { name: "View analysis" }).click();
  await p.waitForSelector(".lab-detail .lab-atlas");
} finally {
  await b.close();
  await s.close();
}
