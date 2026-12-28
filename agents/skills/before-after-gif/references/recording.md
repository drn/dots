# Playwright recording template

A phone-sized capture. For desktop, replace the device with a `viewport` and use `click()`.

```js
import { chromium, devices } from 'playwright';

const [outDir, url] = process.argv.slice(2);
const phone = { ...devices['Pixel 7'] };

const browser = await chromium.launch();
const context = await browser.newContext({
  ...phone,
  storageState: process.env.STORAGE_STATE,
  recordVideo: { dir: outDir, size: phone.viewport },
});

await context.addInitScript(() => {
  addEventListener('pointerdown', (e) => {
    const dot = document.createElement('div');
    dot.style.cssText = `position:fixed;left:${e.clientX - 18}px;top:${e.clientY - 18}px;
      width:36px;height:36px;border-radius:50%;background:rgba(255,0,0,.4);
      border:2px solid #fff;pointer-events:none;z-index:2147483647`;
    document.body.appendChild(dot);
    setTimeout(() => dot.remove(), 500);
  }, true);
});

const page = await context.newPage();
await page.route('**/api/items', (route) => route.fulfill({ json: [{ id: 1, name: 'Sample item' }] }));
await page.goto(url);
await page.waitForTimeout(1500);
await page.getByText('Sample item').tap();
await page.waitForTimeout(1500);

await context.close(); // flushes the video
await browser.close();
```

- Log in from a separate, unrecorded context, save `context.storageState({ path })` and pass the path as `STORAGE_STATE`. The file holds session credentials: keep it outside the repository and delete it afterwards.
- Stub every API call that could return real data.
- Pace actions: about 1.5 s before the first, 1.2 to 2 s after each tap. Scroll smoothly.
- Use a fresh `outDir` per side and rename each video to `before.webm` or `after.webm`.
