// Records the scenes frame by frame on a virtual clock and encodes the GIFs with gifski (a palette per frame).
// Usage: node build.mjs [--keep-frames] [width ...]     (default widths: 1280 1440; the stage is 960×540 CSS px)
import { execFileSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { chromium } from 'playwright-core';

const root = path.dirname(fileURLToPath(import.meta.url));
const args = process.argv.slice(2);
const keep = args.includes('--keep-frames');
const widths = args.filter((a) => /^\d+$/.test(a)).map(Number);
if (widths.length === 0) widths.push(1280, 1440);
const RECOMMENDED = 1440;
const FPS = 20;
const QUALITY = 100;
const STAGE = { width: 960, height: 540 };
// gifski: $GIFSKI, or vendor/gifski next to this file, or the one on PATH.
const vendored = path.join(root, 'vendor', 'gifski');
const gifski = process.env.GIFSKI || (existsSync(vendored) ? vendored : 'gifski');
const out = path.join(root, 'out');
mkdirSync(out, { recursive: true });

// Greyscale antialiasing and no hinting: text keeps its shape at any scale and gets no colour fringes.
const browser = await chromium.launch({ args: ['--disable-lcd-text', '--font-render-hinting=none', '--force-color-profile=srgb'] });
try {
  for (const width of widths) {
    const height = (width * STAGE.height) / STAGE.width;
    const frames = path.join(root, 'work', `frames-${width}`);
    rmSync(frames, { recursive: true, force: true });
    mkdirSync(frames, { recursive: true });
    const context = await browser.newContext({ viewport: STAGE, deviceScaleFactor: width / STAGE.width, colorScheme: 'dark', locale: 'en-US', offline: true });
    const page = await context.newPage();
    page.on('pageerror', (error) => { throw error; });
    await page.goto(pathToFileURL(path.join(root, 'src', 'scene.html')).href);
    await page.evaluate(() => document.fonts.ready);
    const duration = await page.evaluate(() => window.demo.DURATION);
    const count = Math.round(duration * FPS);
    const files = [];
    for (let i = 0; i < count; i++) {
      await page.evaluate((t) => window.demo.render(t), i / FPS);
      const file = path.join(frames, `f${String(i).padStart(4, '0')}.png`);
      await page.screenshot({ path: file, type: 'png', animations: 'allow', caret: 'initial' });
      files.push(file);
    }
    if (width === widths[0]) writeFileSync(path.join(out, 'probes.json'), JSON.stringify(await page.evaluate(() => window.demo.probes()), null, 1));
    const background = await page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue('--bg').trim().slice(1));
    await context.close();
    const gif = path.join(out, `demo-${width}x${height}.gif`);
    // gifski does not write a change it finds too small, which leaves a ghost of a scene that faded out: settle.py
    // rewrites the frames so that every pixel reaches its resting value in a step large enough to be written.
    execFileSync('python3', [path.join(root, 'tools', 'settle.py'), frames, background], { stdio: 'inherit' });
    // gifski merges identical frames into one with a longer delay and writes a local palette for every frame.
    execFileSync(gifski, ['--fps', String(FPS), '--quality', String(QUALITY), '--width', String(width), '--height', String(height), '--no-sort', '--quiet', '-o', gif, ...files]);
    if (!keep) rmSync(frames, { recursive: true, force: true });
    console.log(`${path.relative(root, gif)}: ${count} frames rendered, ${(statSync(gif).size / 1048576).toFixed(2)} MiB`);
    if (width === RECOMMENDED) copyFileSync(gif, path.join(out, 'demo.gif'));
  }
} finally {
  await browser.close();
}
