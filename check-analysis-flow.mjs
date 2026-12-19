import { chromium } from "playwright";
import { createServer } from "vite";
const s = await createServer({ server: { host: "127.0.0.1", port: 5297 } });
await s.listen();
const b = await chromium.launch({
  channel: "chrome",args:["--enable-unsafe-swiftshader"],
  args: ["--enable-unsafe-swiftshader"],
});
try {
  const p = await b.newPage({
    viewport: { width: 1440, height: 910 },
    reducedMotion: "reduce",
  });
  p.setDefaultTimeout(4500);
  p.on("console", (m) => {
    if (m.type() === "error") console.log(m.text());
  });
  await p.goto(s.resolvedUrls.local[0]);
  const click = (name) => p.getByRole("button", { name, exact: true }).click();
  await click("Start Screening");
  await click("Continue");
  await p.fill("[name=name]", "Test Person");
  await p.fill("[name=age]", "32");
  await p.selectOption("[name=language]", "English");
  await click("Continue");
  await p.waitForSelector("[name=diabetes]");
  await p.waitForTimeout(550);
  await p.screenshot({ path: "screening.jpg" });
  await p.selectOption("[name=diabetes]", "Unsure");
  await p.selectOption("[name=duration]", "Unsure");
  await p.locator(".rx-radios label").last().click();
  await p.selectOption("[name=previous]", "Never");
  await click("Continue");
  await p.locator("input[type=file]").first().setInputFiles("hero.jpg");
  await p.waitForSelector(".rx-photo img");
  await click("Back");
  await click("Continue");

  await p.locator("input[type=file]").last().setInputFiles("hero.jpg");
  await click("Continue");
  await p.waitForSelector(".ws-summary");
  await p.waitForFunction(
    () => document.querySelectorAll(".ws-scan img").length === 2,
  );
  await p.screenshot({ path: "dashboard-check.jpg" });
  await click("View analysis");
  await p.waitForSelector(".retinal-stage canvas")
  if(await p.locator(".lab-atlas").count()) throw Error("Demo mixed with local preview")
  await p.locator(".lab-switch button").first().click()
  await p.getByRole("button",{name:"View demo"}).click()
  await p.waitForSelector(".lab-atlas")
  await p.getByRole("button",{name:"My images"}).click()
  await p.getByRole("button",{name:"Dashboard",exact:true}).click()
  await click("AI Studio");
  await p.waitForSelector(".vc-compose");
  await click("Navigation menu");
  await p.waitForSelector("#studio-links:popover-open");
  await p.keyboard.press("Escape");
  await p.waitForSelector("#studio-links", { state: "hidden" });
  await click("Navigation menu");
  await p.waitForTimeout(600);
  await p.screenshot({ path: "studio-menu.jpg" });
  await click("Dashboard");
  await click("Upload fundus images");
  await p.waitForSelector(".rx-photo img");
  await click("Continue");
  await p.waitForSelector(".ws-summary");
  await p.setViewportSize({ width: 390, height: 844 });
  await p.screenshot({ path: "dashboard-mobile.jpg", fullPage: true });
  console.log(
    "Completed",
    p.url(),
    await p.locator(".ws-summary h1").innerText(),
  );
} finally {
  await b.close();
  await s.close();
}
