import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { CdpBrowserSession, detectChromiumBinary } from '../../packages/core/dist/index.js';

describe('Real Browser CDP & Standalone CLI Install/Uninstall Tests', () => {
  const cleanups: Array<() => Promise<void>> = [];

  afterEach(async () => {
    while (cleanups.length > 0) {
      await cleanups.pop()!();
    }
  });

  it('automates a real local page via Chromium CDP (navigate, snapshot, click, screenshot)', async () => {
    const bin = detectChromiumBinary();
    if (!bin) {
      // Skip cleanly on headless CI runners without Chromium installed.
      return;
    }

    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'haska-cdp-'));
    cleanups.push(async () => fs.rmSync(tmp, { recursive: true, force: true }));

    const pageServer = http.createServer((_req, res) => {
      res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
      res.end(`
        <!doctype html>
        <html>
          <head><title>HASKA CDP Test</title></head>
          <body>
            <h1>Hello HASKA Browser</h1>
            <button id="btn" onclick="document.getElementById('out').textContent='CLICKED_OK'">Run Action</button>
            <div id="out">IDLE</div>
          </body>
        </html>
      `);
    });
    await new Promise<void>((resolve) => pageServer.listen(0, '127.0.0.1', () => resolve()));
    cleanups.push(() => new Promise<void>((resolve) => pageServer.close(() => resolve())));
    const port = (pageServer.address() as { port: number }).port;

    const browser = new CdpBrowserSession();
    cleanups.push(() => browser.close());

    const nav = await browser.navigate(`http://127.0.0.1:${port}/`);
    expect(nav.title).toBe('HASKA CDP Test');

    const snap1 = await browser.snapshot();
    expect(snap1).toContain('Hello HASKA Browser');
    expect(snap1).toContain('[1] <button> Run Action');

    const actRes = await browser.act('click', 1);
    expect(actRes).toContain('Clicked ref 1');

    const snap2 = await browser.snapshot();
    expect(snap2).toContain('CLICKED_OK');

    const shotPath = path.join(tmp, 'page.png');
    await browser.screenshot(shotPath);
    expect(fs.existsSync(shotPath)).toBe(true);
    expect(fs.statSync(shotPath).size).toBeGreaterThan(500);
  });

  it('packages, installs, verifies, and cleanly uninstalls standalone CLI bundle in isolation', () => {
    if (process.platform === 'win32') return;
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'haska-pkg-test-'));
    cleanups.push(async () => fs.rmSync(tmp, { recursive: true, force: true }));

    const stage = path.join(tmp, 'stage');
    const installHome = path.join(tmp, 'installed-haska-home');
    const installBin = path.join(tmp, 'installed-bin');
    fs.mkdirSync(path.join(stage, 'packages/core'), { recursive: true });
    fs.mkdirSync(path.join(stage, 'packages/server'), { recursive: true });
    fs.mkdirSync(path.join(stage, 'packages/cli'), { recursive: true });
    fs.mkdirSync(path.join(stage, 'apps/web'), { recursive: true });
    fs.mkdirSync(path.join(stage, 'node_modules/@haska-agent'), { recursive: true });

    fs.cpSync('packages/core/dist', path.join(stage, 'packages/core/dist'), { recursive: true });
    fs.cpSync('packages/core/package.json', path.join(stage, 'packages/core/package.json'));
    fs.cpSync('packages/server/dist', path.join(stage, 'packages/server/dist'), { recursive: true });
    fs.cpSync('packages/server/package.json', path.join(stage, 'packages/server/package.json'));
    fs.cpSync('packages/cli/dist', path.join(stage, 'packages/cli/dist'), { recursive: true });
    fs.cpSync('packages/cli/package.json', path.join(stage, 'packages/cli/package.json'));
    fs.cpSync('apps/web/dist', path.join(stage, 'apps/web/dist'), { recursive: true });
    fs.symlinkSync('../../packages/core', path.join(stage, 'node_modules/@haska-agent/core'));
    fs.symlinkSync('../../packages/server', path.join(stage, 'node_modules/@haska-agent/server'));

    const tarPath = path.join(tmp, 'haska-agent-cli.tar.gz');
    execFileSync('tar', ['-czf', tarPath, '-C', stage, '.']);

    // Extract into isolated install dir and symlink binary
    const cliDir = path.join(installHome, 'cli');
    fs.mkdirSync(cliDir, { recursive: true });
    fs.mkdirSync(installBin, { recursive: true });
    execFileSync('tar', ['-xzf', tarPath, '-C', cliDir]);
    const binLink = path.join(installBin, 'haska');
    fs.symlinkSync(path.join(cliDir, 'packages/cli/dist/index.js'), binLink);
    fs.chmodSync(path.join(cliDir, 'packages/cli/dist/index.js'), 0o755);

    const env = { ...process.env, HASKA_HOME: installHome, HASKA_BIN_DIR: installBin, HASKA_VAULT_BACKEND: 'file' };
    const doctorOut = execFileSync(binLink, ['doctor'], { encoding: 'utf8', env });
    expect(JSON.parse(doctorOut).version).toBe('0.1.0');

    // Run real uninstall.sh script with --purge-data
    execFileSync('bash', ['scripts/uninstall.sh', '--purge-data'], { encoding: 'utf8', env });
    expect(fs.existsSync(binLink)).toBe(false);
    expect(fs.existsSync(installHome)).toBe(false);
  });
});
