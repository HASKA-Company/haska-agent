import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import {
  AgentEngine,
  CdpBrowserSession,
  detectChromiumBinary,
} from '../../packages/core/dist/index.js';
import { startHaskaServer } from '../../packages/server/dist/index.js';

describe('HASKA SIGNAL Motion Identity, Reduced Motion & Studio UI CDP Verification', () => {
  const cleanups: Array<() => Promise<void>> = [];

  afterEach(async () => {
    while (cleanups.length > 0) {
      await cleanups.pop()!();
    }
  });

  it('renders HASKA SIGNAL intro, honors skip, respects OS reduced-motion, switches AR RTL, and exposes emergency-stop', async () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'haska-ui-cdp-'));
    cleanups.push(async () => fs.rmSync(tmp, { recursive: true, force: true }));

    const engine = new AgentEngine({ haskaHome: tmp, vaultBackend: 'file' });
    await engine.init();
    cleanups.push(() => engine.shutdown());

    const webDistDir = path.resolve('apps/web/dist');
    const srv = await startHaskaServer({ engine, host: '127.0.0.1', port: 0, webDistDir });
    cleanups.push(() => srv.close());

    // 1. Verify /api/emergency-stop directly
    const estopRes = await fetch(`${srv.url}/api/emergency-stop`, {
      method: 'POST',
      headers: { authorization: `Bearer ${srv.token}`, 'content-type': 'application/json' },
      body: JSON.stringify({ revertToSafeMode: true }),
    });
    expect(estopRes.status).toBe(200);
    const estopJson = (await estopRes.json()) as { ok: boolean; revertedToWorkspace: boolean };
    expect(estopJson.ok).toBe(true);
    expect(estopJson.revertedToWorkspace).toBe(true);

    // 2. Real browser rendering verification when Chromium/Edge is available
    const bin = detectChromiumBinary();
    if (!bin) return;

    const browser = new CdpBrowserSession();
    cleanups.push(() => browser.close());

    await browser.ensureStarted();
    await browser.send('Page.navigate', { url: srv.url });
    await new Promise((r) => setTimeout(r, 700));

    // Confirm HASKA SIGNAL intro mounts with signature wordmark & tagline
    const introCheck = await browser.send('Runtime.evaluate', {
      expression: `JSON.stringify({
        hasIntro: Boolean(document.querySelector('[data-testid="haska-signal-intro"]')),
        hasSkip: Boolean(document.querySelector('[data-testid="signal-skip-btn"]')),
        bodyText: (document.body.innerText || '').slice(0, 600)
      })`,
      returnByValue: true,
    });
    const introData = JSON.parse(String((introCheck.result as { value?: string })?.value || '{}')) as {
      hasIntro: boolean;
      hasSkip: boolean;
      bodyText: string;
    };
    expect(introData.hasIntro).toBe(true);
    expect(introData.hasSkip).toBe(true);
    expect(introData.bodyText).toContain('Your Models. Your Tools. Your Control.');

    // Emulate OS prefers-reduced-motion: reduce and verify data-motion="reduced"
    await browser.send('Emulation.setEmulatedMedia', {
      features: [{ name: 'prefers-reduced-motion', value: 'reduce' }],
    });
    await new Promise((r) => setTimeout(r, 250));
    const motionAttrRes = await browser.send('Runtime.evaluate', {
      expression: `document.documentElement.getAttribute('data-motion')`,
      returnByValue: true,
    });
    expect((motionAttrRes.result as { value?: string })?.value).toBe('reduced');

    // Click Skip button -> workspace becomes immediately accessible
    await browser.send('Runtime.evaluate', {
      expression: `document.querySelector('[data-testid="signal-skip-btn"]')?.click()`,
      returnByValue: true,
    });
    await new Promise((r) => setTimeout(r, 400));

    const afterSkipRes = await browser.send('Runtime.evaluate', {
      expression: `JSON.stringify({
        introStillPresent: Boolean(document.querySelector('[data-testid="haska-signal-intro"]')),
        hasComposer: Boolean(document.querySelector('.composer-textarea')),
        dir: document.documentElement.dir
      })`,
      returnByValue: true,
    });
    const afterSkip = JSON.parse(String((afterSkipRes.result as { value?: string })?.value || '{}')) as {
      introStillPresent: boolean;
      hasComposer: boolean;
      dir: string;
    };
    expect(afterSkip.introStillPresent).toBe(false);
    expect(afterSkip.hasComposer).toBe(true);
    expect(afterSkip.dir).toBe('ltr');

    // Switch to Arabic and verify RTL direction toggles cleanly
    await browser.send('Runtime.evaluate', {
      expression: `[...document.querySelectorAll('button')].find(b => b.textContent?.includes('العربية'))?.click()`,
      returnByValue: true,
    });
    await new Promise((r) => setTimeout(r, 250));
    const rtlRes = await browser.send('Runtime.evaluate', {
      expression: `JSON.stringify({ dir: document.documentElement.dir, lang: document.documentElement.lang })`,
      returnByValue: true,
    });
    const rtlData = JSON.parse(String((rtlRes.result as { value?: string })?.value || '{}')) as {
      dir: string;
      lang: string;
    };
    expect(rtlData.dir).toBe('rtl');
    expect(rtlData.lang).toBe('ar');
  });
});
