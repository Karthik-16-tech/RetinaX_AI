import { chromium } from "playwright";
import { createServer } from "vite";
const s = await createServer({ server: { host: "127.0.0.1", port: 5279 } });
await s.listen();
const b = await chromium.launch({
  channel: "chrome",
  args: ["--enable-unsafe-swiftshader"],
});
try {
  const p = await b.newPage({
    viewport: { width: 1280, height: 720 },
    reducedMotion: "reduce",
  });
  p.on("console", (m) => {
    if (m.type() === "error") console.error(m.text());
  });
  p.on("pageerror", console.error);
  for (const path of process.argv
    .slice(2)
    .map((x) => (x === "hero" ? "" : x))) {
    await p.goto(s.resolvedUrls.local[0] + path);
    await p.waitForSelector("canvas");
    if (path === "studio") {
      await p.waitForTimeout(650);
      await p.screenshot({ path: "eye.jpg" });
      await p.getByLabel("Next step").click();
      await p.getByLabel("Next step").click();
    }
    await p.waitForTimeout(1300);
    await p.screenshot({ path: (path || "hero") + ".jpg" });
  }
} finally {
  await b.close();
  await s.close();
}
