import { expect, test } from '@playwright/test';
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { RELEASES_URL } from '../../src/shared/links';
import { PRESETS } from '../../src/shared/themes';
import { blockedRequests, choose, goTo, launch, openedLinks, recordOpenedLinks, setTheme, VERSION } from './helpers';

test('starts on the Start screen, shows About with notices and the releases page, and makes no network requests', async ({}, info) => {
  const { app, win } = await launch(info.project.name);
  await expect(win.getByRole('heading', { name: 'Start a project' })).toBeVisible();
  await expect(win.getByText('Projects you save or open will appear here.')).toBeVisible();
  await expect(win.getByRole('button', { name: 'Project', exact: true })).toBeDisabled();
  // Megalopolis is the first theme anyone sees.
  expect(await win.evaluate(() => document.documentElement.dataset.theme)).toBe('megalopolis');
  // Drag-and-drop needs the file's path from the sandboxed window; the bridge for it works.
  expect(await win.evaluate(() => typeof window.pixelphant.pathForFile(new File(['x'], 'dropped.pphant')))).toBe('string');
  await goTo(win, 'About');
  await expect(win.getByTestId('about-version')).toHaveText(`Version ${VERSION}`);
  await expect(win.getByText('by BC6')).toBeVisible();
  await win.getByText('Third-party notices', { exact: true }).click();
  await expect(win.getByTestId('notices')).toContainText('mediabunny 1.66.2');
  await expect(win.getByTestId('notices')).toContainText('Mozilla Public License');
  // The releases page opens in the web browser, only when asked (stop 4e); the app itself requests nothing.
  await recordOpenedLinks(app);
  await expect(win.getByTestId('releases-address')).toHaveText(RELEASES_URL);
  await win.getByRole('button', { name: 'Open the releases page in your browser' }).click();
  await expect.poll(() => openedLinks(app)).toEqual([RELEASES_URL]);
  expect(await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].getTitle())).toBe('PixelPhantΩ Studio');
  expect(await blockedRequests(app)).toEqual([]);
  await app.close();
});

test('every theme and text size applies at once and is remembered after a restart', async ({}, info) => {
  const first = await launch(info.project.name);
  const { win } = first;
  for (const preset of PRESETS) {
    await setTheme(win, preset.id);
    const bg = await win.evaluate(() => getComputedStyle(document.body).backgroundColor);
    const hex = preset.tokens.bg;
    const rgb = `rgb(${parseInt(hex.slice(1, 3), 16)}, ${parseInt(hex.slice(3, 5), 16)}, ${parseInt(hex.slice(5, 7), 16)})`;
    expect(bg, preset.name).toBe(rgb);
  }
  await setTheme(win, 'system');
  expect(['graphite', 'mask']).toContain(await win.evaluate(() => document.documentElement.dataset.theme));

  await setTheme(win, 'neon-district');
  for (const [size, px] of [['large', '18px'], ['small', '14px'], ['default', '16px']] as const) {
    await choose(win.locator(`input[name="text-size"][value="${size}"]`));
    await expect.poll(() => win.evaluate(() => getComputedStyle(document.documentElement).fontSize)).toBe(px);
  }
  await choose(win.locator('input[name="text-size"][value="large"]'));
  await win.getByTestId('autosave-minutes').selectOption('5');
  await win.getByTestId('cache-limit').selectOption('10');
  await expect(win.getByTestId('cache-limit')).toHaveValue('10');
  await first.app.close();

  const second = await launch(info.project.name, first.userData);
  expect(await second.win.evaluate(() => document.documentElement.dataset.theme)).toBe('neon-district');
  expect(await second.win.evaluate(() => getComputedStyle(document.documentElement).fontSize)).toBe('18px');
  const saved = JSON.parse(readFileSync(path.join(first.userData, 'settings.json'), 'utf8'));
  expect(saved).toMatchObject({ autosaveMinutes: 5, cacheLimitGb: 10 });
  await second.app.close();
});

test('a damaged settings file is set aside with a message, and the app starts normally', async ({}, info) => {
  const first = await launch(info.project.name);
  await first.app.close();
  mkdirSync(first.userData, { recursive: true });
  writeFileSync(path.join(first.userData, 'settings.json'), '{ "theme": "void", oops');
  const run = await launch(info.project.name, first.userData);
  await expect(run.win.getByTestId('message')).toContainText("Your settings file couldn't be read");
  // A status message, not an alert: only form errors are alerts.
  await expect(run.win.getByTestId('message')).toHaveAttribute('role', 'status');
  expect(readdirSync(first.userData).some((f) => f.startsWith('settings.damaged-'))).toBe(true);
  await expect(run.win.getByRole('heading', { name: 'Start a project' })).toBeVisible();
  await run.app.close();
});

test('the network guard cancels and records any attempt, from either side of the app', async ({}, info) => {
  const { app, win } = await launch(info.project.name);
  const fromWindow = await win.evaluate(() =>
    fetch('https://example.com/pixelphant-guard-window').then(
      () => 'reached',
      () => 'refused',
    ),
  );
  expect(fromWindow).toBe('refused');
  const fromMain = await app.evaluate(({ net }) =>
    net.fetch('https://example.com/pixelphant-guard-main').then(
      () => 'reached',
      () => 'refused',
    ),
  );
  expect(fromMain).toBe('refused');
  expect(await blockedRequests(app)).toEqual(['https://example.com/pixelphant-guard-main']);
  await app.close();
});

test('video works in the window: WebCodecs is there, and H.264 decodes and encodes', async ({}, info) => {
  // The engine stops 1b-1e build on (Phase 0 plan, section 1). Checked here so a change to the
  // window's security settings can't quietly switch it off.
  const { app, win } = await launch(info.project.name);
  const result = await win.evaluate(async () => ({
    secure: window.isSecureContext,
    decode: (await VideoDecoder.isConfigSupported({ codec: 'avc1.640028', codedWidth: 1920, codedHeight: 1080 })).supported,
    encode: (await VideoEncoder.isConfigSupported({ codec: 'avc1.640028', width: 1920, height: 1080, bitrate: 8e6, framerate: 30 })).supported,
    aac: (await AudioEncoder.isConfigSupported({ codec: 'mp4a.40.2', sampleRate: 48000, numberOfChannels: 2, bitrate: 192000 })).supported,
  }));
  expect(result).toEqual({ secure: true, decode: true, encode: true, aac: true });
  await app.close();
});

test('trial mode says so in the title bar and the navigation, and uses its own data', async ({}, info) => {
  const { app, win, userData } = await launch(info.project.name, undefined, { PIXELPHANT_TRIAL: '1' });
  await expect(win.getByTestId('trial-badge')).toHaveText('Trial mode: separate test data');
  expect(await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].getTitle())).toBe('PixelPhantΩ Studio (trial)');
  await goTo(win, 'About');
  await expect(win.getByTestId('about-version')).toHaveText(`Version ${VERSION} (trial mode)`);
  expect(path.resolve(await app.evaluate(({ app: a }) => a.getPath('userData')))).toBe(path.resolve(userData));
  expect(existsSync(userData)).toBe(true);
  await app.close();
});

test('About reports the graphics card and processor, and on an AMD card, that video runs on it', async ({}, info) => {
  const { app, win } = await launch(info.project.name);
  const gpu = await win.evaluate(() => window.pixelphant.gpuInfo());
  console.log(`Graphics: ${gpu.device} (${gpu.vendor}), driver ${gpu.driver}; decode ${gpu.videoDecode}, encode ${gpu.videoEncode}; ${gpu.processorName}, ${gpu.processors} threads`);
  await goTo(win, 'About');
  await expect(win.getByTestId('gpu-name')).not.toHaveText('Checking…');
  await expect(win.getByTestId('gpu-decode')).not.toHaveText('checking…');
  expect(gpu.processors).toBeGreaterThan(0);
  if (gpu.vendor === 'AMD') {
    // The build PC (Ryzen 9 5900X, Radeon RX 7900 XTX): decoding and encoding on the Radeon.
    await expect(win.getByTestId('gpu-name')).toContainText('AMD Radeon');
    expect(gpu.videoDecode).toMatch(/^enabled/);
    expect(gpu.videoEncode).toMatch(/^enabled/);
    await expect(win.getByTestId('gpu-decode')).toHaveText('on the graphics card');
    await expect(win.getByTestId('gpu-encode')).toHaveText('on the graphics card, including HEVC');
    await expect(win.getByTestId('hardware')).toBeVisible();
    await expect(win.getByText('AMD graphics card found')).toBeVisible();
  }
  await app.close();
});
