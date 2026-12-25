import type { Page } from '@playwright/test';

/** Settling normally takes well under a second, so a longer wait means the game has stalled. */
const STALLED_MS = 30_000;

/** Wait for Phaser's display sizing as well as the browser viewport change. */
export async function settleCanvas(page: Page) {
  try {
    await page.waitForFunction(() => {
      const b = document.querySelector('canvas')?.getBoundingClientRect();
      return b && b.width > 0 && b.height > 0 && b.left >= -1 && b.top >= -1
        && b.right <= innerWidth + 1 && b.bottom <= innerHeight + 1;
    }, undefined, { timeout: STALLED_MS });
    const frame = await page.evaluate(() => (window as any).__birdSquadGame.loop.frame);
    await page.waitForFunction(frame => (window as any).__birdSquadGame.loop.frame >= frame + 2, frame, { timeout: STALLED_MS });
  } catch (error) {
    throw new Error(`The canvas did not settle. ${await describeStall(page)}\n${error instanceof Error ? error.message : error}`);
  }
}

/**
 * Tell the possible stalls apart: a frame that throws ends Phaser's loop for good
 * (browser frames continue, game frames do not), while drawing that cannot keep up
 * starves both. Stepping a stopped loop once more surfaces the error that ended it.
 */
async function describeStall(page: Page) {
  const report = page.evaluate(async () => {
    const loop = (window as any).__birdSquadGame.loop, from = loop.frame;
    let browserFrames = 0, watching = true;
    const tick = () => { browserFrames += 1; if (watching) requestAnimationFrame(tick); };
    requestAnimationFrame(tick);
    await new Promise(resolve => setTimeout(resolve, 3000));
    watching = false;
    const gameFrames = loop.frame - from;
    let step = 'not tried';
    if (!gameFrames) {
      try { loop.step(performance.now()); step = 'ran without an error'; }
      catch (error) { step = error instanceof Error ? `${error.message}\n${error.stack}` : String(error); }
    }
    const b = document.querySelector('canvas')?.getBoundingClientRect();
    return `In 3 s: ${gameFrames} game frames, ${browserFrames} browser frames. Loop running: ${loop.running}. `
      + `Page: ${document.visibilityState}, ${innerWidth}x${innerHeight}. Canvas: ${b && [b.left, b.top, b.width, b.height].map(Math.round)}. Next step: ${step}`;
  }).catch(error => `The page could not be read: ${error}`);
  return Promise.race([report, new Promise<string>(resolve => setTimeout(() => resolve('The page did not answer within 15 s.'), 15_000))]);
}
