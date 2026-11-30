// Screenshots of every screen in every theme, combined into a contact sheet
// (test-results/screens/contact-sheet.png) for checking layout, colours and the logo. The sheet
// is drawn in the app's own window, so no image package is needed.
import { expect, test } from '@playwright/test';
import { copyFileSync, mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { newProject as blankProject } from '../../src/shared/project';
import { serializeRecovery } from '../../src/shared/recovery';
import { THEME_CHOICES } from '../../src/shared/themes';
import { answerDialogs, choose, FIXTURES, goTo, importFiles, launch, menu, newProject, SCREENS, setTheme, tempDir } from './helpers';

const SCREEN_NAMES = ['Start', 'Project', 'Settings', 'About'] as const;
const COLUMNS = SCREEN_NAMES.length + 5; // plus the Explorer tab, the Mixer tab with the clip menu, the shortcuts list, the New project dialog and a message

test('screenshots of every screen in every theme', async ({}, info) => {
  test.setTimeout(300_000);
  mkdirSync(SCREENS, { recursive: true });
  // The Explorer tab shows a made-up folder, never this PC's own.
  const folder = tempDir();
  for (const n of ['a-1080p30.mp4', 'g-tone.wav', 'i-still.png']) copyFileSync(path.join(FIXTURES, n), path.join(folder, n));
  mkdirSync(path.join(folder, 'Holiday 2026'));
  mkdirSync(path.join(folder, 'Interviews'));
  const userData = tempDir();
  writeFileSync(path.join(userData, 'settings.json'), JSON.stringify({ explorerFolder: folder }));
  const { app, win } = await launch(info.project.name, userData);
  await win.setViewportSize({ width: 1280, height: 800 });
  await newProject(win);
  await win.getByTestId('project-preset').selectOption('4k30');
  await importFiles(app, win, ['a-1080p30.mp4', 'd-4k30.mp4', 'g-tone.wav', 'i-still.png'].map((n) => path.join(FIXTURES, n)));
  await expect(win.getByTestId('media-list').getByTestId('thumb')).toHaveCount(3, { timeout: 30_000 });
  await expect(win.getByTestId('media-list').getByTestId('wave')).toHaveCount(1, { timeout: 30_000 });
  // Clips on the timeline: a video with its sound, a picture, and a sound file; one selected.
  const row = (n: string) => win.getByTestId('media-list').locator(`[data-name="${n}"]`).locator('.pp-media-main');
  const tl = win.getByTestId('timeline');
  await row('a-1080p30.mp4').dragTo(tl, { targetPosition: { x: 1, y: 60 } });
  await row('i-still.png').dragTo(tl, { targetPosition: { x: 600, y: 60 } });
  await row('g-tone.wav').dragTo(tl, { targetPosition: { x: 760, y: 110 } });
  await expect(tl.getByTestId('clip')).toHaveCount(4);
  await win.getByTestId('message').getByRole('button', { name: 'Dismiss the message' }).click();
  // A fade-in and a lower level on the first clip, by keyboard.
  await tl.locator('[data-testid="clip"][data-name="a-1080p30.mp4"]').first().click({ position: { x: 40, y: 40 } });
  await win.getByLabel('Position').fill('45');
  await expect(win.getByTestId('timeline-screen')).toHaveAttribute('data-frame', '45');
  await tl.locator('[data-testid="clip"][data-name="a-1080p30.mp4"]').first().click({ position: { x: 40, y: 40 } });
  await win.keyboard.press('Shift+BracketLeft');
  for (let i = 0; i < 6; i++) await win.keyboard.press('Control+ArrowDown');
  await win.getByTestId('message').getByRole('button', { name: 'Dismiss the message' }).click();
  // The sound starting after its picture (Alt+[ on the sound alone): a mark on the picture's start.
  await win.getByLabel('Position').fill('20');
  await expect(win.getByTestId('timeline-screen')).toHaveAttribute('data-frame', '20');
  await win.getByTestId('track-audio').locator('[data-testid="clip"][data-name="a-1080p30.mp4"]').click({ position: { x: 120, y: 40 } });
  await win.keyboard.press('Alt+BracketLeft');
  await expect(tl.getByTestId('split-mark')).toHaveCount(1);
  await tl.locator('[data-testid="clip"][data-name="i-still.png"]').click();
  await win.getByLabel('Position').fill('100');
  await expect(win.getByTestId('timeline-screen')).toHaveAttribute('data-frame', '100');
  await win.getByRole('tab', { name: 'Explorer' }).click();
  await expect(win.getByTestId('explorer-folder')).not.toHaveText('');
  await win.getByRole('tab', { name: /Project media/ }).click();

  const shots: { theme: string; screen: string; png: Buffer }[] = [];
  for (const theme of THEME_CHOICES.map((t) => t.id).filter((t) => t !== 'system')) {
    await setTheme(win, theme);
    for (const screen of SCREEN_NAMES) {
      await goTo(win, screen);
      const png = await win.screenshot();
      writeFileSync(path.join(SCREENS, `${theme}-${screen.toLowerCase()}.png`), png);
      shots.push({ theme, screen, png });
    }
    // The Explorer tab.
    await goTo(win, 'Project');
    await win.getByRole('tab', { name: 'Explorer' }).click();
    const explorerShot = await win.screenshot();
    shots.push({ theme, screen: 'explorer', png: explorerShot });
    writeFileSync(path.join(SCREENS, `${theme}-explorer.png`), explorerShot);
    // The Mixer tab, with the clip menu open.
    await win.getByRole('tab', { name: 'Mixer' }).click();
    await win.getByTestId('track-audio').getByTestId('clip').first().focus();
    await win.keyboard.press('Shift+F10');
    await expect(win.getByTestId('clip-menu')).toBeVisible();
    const mixerShot = await win.screenshot();
    shots.push({ theme, screen: 'mixer', png: mixerShot });
    writeFileSync(path.join(SCREENS, `${theme}-mixer.png`), mixerShot);
    await win.keyboard.press('Escape');
    await expect(win.getByTestId('clip-menu')).toHaveCount(0);
    await win.getByRole('tab', { name: /Project media/ }).click();
    // The keyboard shortcuts.
    await menu(app, 'show-shortcuts');
    await expect(win.getByTestId('shortcuts-dialog')).toBeVisible();
    const keysShot = await win.screenshot();
    shots.push({ theme, screen: 'shortcuts', png: keysShot });
    writeFileSync(path.join(SCREENS, `${theme}-shortcuts.png`), keysShot);
    await win.keyboard.press('Escape');
    // The New project dialog (after "Continue without saving").
    await answerDialogs(app, { messageResponse: 0 });
    await goTo(win, 'Start');
    await win.getByRole('button', { name: 'New project…' }).click();
    const dialogShot = await win.screenshot();
    shots.push({ theme, screen: 'new-project', png: dialogShot });
    writeFileSync(path.join(SCREENS, `${theme}-new-project.png`), dialogShot);
    await win.keyboard.press('Escape');
    // A message with details.
    await answerDialogs(app, { open: [path.join(info.outputDir, 'missing.pphant')], messageResponse: 0 });
    await win.getByRole('button', { name: 'Open a project…' }).click();
    await expect(win.getByTestId('message')).toBeVisible();
    const messageShot = await win.screenshot();
    shots.push({ theme, screen: 'message', png: messageShot });
    writeFileSync(path.join(SCREENS, `${theme}-message.png`), messageShot);
    await win.getByRole('button', { name: 'Dismiss the message' }).click();
  }
  // The largest text size, on the busiest screen.
  await setTheme(win, 'megalopolis');
  await choose(win.locator('input[name="text-size"][value="large"]'));
  writeFileSync(path.join(SCREENS, 'megalopolis-settings-large.png'), await win.screenshot({ fullPage: true }));

  // Contact sheet: one row per theme, one column per screen, at a quarter size.
  const sheet = await win.evaluate(
    async ({ images, columns }) => {
      const W = 320;
      const H = 200;
      const c = document.createElement('canvas');
      c.width = W * columns;
      c.height = H * (images.length / columns);
      const g = c.getContext('2d')!;
      for (const [i, src] of images.entries()) {
        const img = new Image();
        img.src = src;
        await img.decode();
        g.drawImage(img, (i % columns) * W, Math.floor(i / columns) * H, W, H);
      }
      return c.toDataURL('image/png');
    },
    { images: shots.map((s) => `data:image/png;base64,${s.png.toString('base64')}`), columns: COLUMNS },
  );
  writeFileSync(path.join(SCREENS, 'contact-sheet.png'), Buffer.from(sheet.split(',')[1], 'base64'));
  expect(shots.length).toBe(9 * COLUMNS);
  await answerDialogs(app, { messageResponse: 0 });
  await app.close();
});

// Recovering work (stop 1d): the dialog when the app opens, the list on Start, and the question
// before discarding, in every theme (test-results/screens/recover-sheet.png).
test('screenshots of recovering work in every theme', async ({}, info) => {
  test.setTimeout(180_000);
  mkdirSync(SCREENS, { recursive: true });
  const shots: Buffer[] = [];
  const themes = THEME_CHOICES.map((t) => t.id).filter((t) => t !== 'system');
  const project = { ...blankProject(), media: [] };
  for (const theme of themes) {
    const userData = tempDir();
    writeFileSync(path.join(userData, 'settings.json'), JSON.stringify({ theme }));
    const dir = path.join(userData, 'Recovery');
    mkdirSync(dir);
    const savedAt = new Date().toISOString();
    writeFileSync(path.join(dir, '11111111-2222-4333-8444-555555555555.recovery'), serializeRecovery({ savedAt, projectPath: 'D:\\Videos\\Summer trip Ω.pphant', project }));
    writeFileSync(path.join(dir, '22222222-3333-4444-8555-666666666666.recovery'), serializeRecovery({ savedAt, projectPath: null, project }));
    writeFileSync(path.join(dir, '33333333-4444-4555-8666-777777777777.recovery'), '{"format":"pixelphant-recovery"');
    const { app, win } = await launch(info.project.name, userData);
    await win.setViewportSize({ width: 1280, height: 800 });
    await expect(win.getByTestId('recover-dialog')).toBeVisible();
    await win.waitForFunction((t) => document.documentElement.dataset.theme === t, theme);
    shots.push(await win.screenshot());
    await win.getByRole('button', { name: 'Decide later' }).click();
    shots.push(await win.screenshot());
    await win.getByTestId('recovery-list').locator('li').first().getByRole('button', { name: 'Discard' }).click();
    await expect(win.getByTestId('discard-recovery-dialog')).toBeVisible();
    shots.push(await win.screenshot());
    for (const [i, name] of ['recover', 'recover-start', 'recover-discard'].entries()) writeFileSync(path.join(SCREENS, `${theme}-${name}.png`), shots[shots.length - 3 + i]);
    await app.close();
  }
  const { app, win } = await launch(info.project.name);
  const sheet = await win.evaluate(
    async ({ images, columns }) => {
      const W = 320;
      const H = 200;
      const c = document.createElement('canvas');
      c.width = W * columns;
      c.height = H * (images.length / columns);
      const g = c.getContext('2d')!;
      for (const [i, src] of images.entries()) {
        const img = new Image();
        img.src = src;
        await img.decode();
        g.drawImage(img, (i % columns) * W, Math.floor(i / columns) * H, W, H);
      }
      return c.toDataURL('image/png');
    },
    { images: shots.map((s) => `data:image/png;base64,${s.toString('base64')}`), columns: 3 },
  );
  writeFileSync(path.join(SCREENS, 'recover-sheet.png'), Buffer.from(sheet.split(',')[1], 'base64'));
  expect(shots.length).toBe(themes.length * 3);
  await app.close();
});

// Several tracks (stop 2a): track headers (renamed, locked, hidden, muted, solo), the track menu,
// and the Mixer with two sound tracks and pan, in every theme (test-results/screens/tracks-sheet.png).
test('screenshots of several tracks in every theme', async ({}, info) => {
  test.setTimeout(300_000);
  mkdirSync(SCREENS, { recursive: true });
  const { app, win } = await launch(info.project.name);
  await win.setViewportSize({ width: 1280, height: 800 });
  await newProject(win);
  await importFiles(app, win, ['a-1080p30.mp4', 'g-tone.wav', 'i-still.png'].map((n) => path.join(FIXTURES, n)));
  await expect(win.getByTestId('media-list').locator('[data-state="ready"]')).toHaveCount(3, { timeout: 30_000 });
  const row = (n: string) => win.getByTestId('media-list').locator(`[data-name="${n}"]`).locator('.pp-media-main');
  const tl = win.getByTestId('timeline');
  const addTrack = async (kind: 'video' | 'sound') => {
    await win.getByTestId('add-track').click();
    await win.getByTestId('track-menu').getByTestId(`menu-add-${kind}-track`).click();
  };
  await addTrack('video');
  await addTrack('video');
  await addTrack('sound');
  const at = async (track: string) => {
    await tl.locator(`[data-track="${track}"]`).scrollIntoViewIfNeeded();
    const r = (await tl.locator(`[data-track="${track}"]`).boundingBox())!;
    const t = (await tl.boundingBox())!;
    return r.y - t.y + r.height / 2;
  };
  await row('a-1080p30.mp4').dragTo(tl, { targetPosition: { x: 1, y: await at('v1') } });
  await row('i-still.png').dragTo(tl, { targetPosition: { x: 200, y: await at('v3') } });
  await row('g-tone.wav').dragTo(tl, { targetPosition: { x: 300, y: await at('a2') } });
  await expect(tl.getByTestId('clip')).toHaveCount(4);
  const head = (id: string) => win.locator(`[data-track-head="${id}"]`);
  await head('v3').getByTestId('track-name').dblclick();
  await win.getByTestId('track-rename').fill('Logos and titles');
  await win.keyboard.press('Enter');
  await head('v2').getByTestId('track-hidden').click();
  await head('v1').getByTestId('track-lock').click();
  await head('a1').getByTestId('track-mute').click();
  await head('a2').getByTestId('track-solo').click();
  await win.getByRole('tab', { name: 'Mixer' }).click();
  await win.getByTestId('pan-a2').focus();
  for (let i = 0; i < 8; i++) await win.keyboard.press('ArrowLeft');
  await expect(win.getByTestId('pan-value-a2')).toHaveText('Left 40');
  const dismiss = win.getByTestId('message').getByRole('button', { name: 'Dismiss the message' });
  if (await dismiss.isVisible()) await dismiss.click();
  const shots: Buffer[] = [];
  const themes = THEME_CHOICES.map((t) => t.id).filter((t) => t !== 'system');
  for (const theme of themes) {
    await setTheme(win, theme);
    await goTo(win, 'Project');
    await head('a2').focus();
    await win.keyboard.press('Shift+F10');
    await expect(win.getByTestId('track-menu')).toBeVisible();
    shots.push(await win.screenshot());
    await win.keyboard.press('Escape');
    await expect(win.getByTestId('track-menu')).toHaveCount(0);
    for (const [i, name] of ['tracks'].entries()) writeFileSync(path.join(SCREENS, `${theme}-${name}.png`), shots[shots.length - 1 + i]);
  }
  const sheet = await win.evaluate(
    async ({ images, columns }) => {
      const W = 640;
      const H = 400;
      const c = document.createElement('canvas');
      c.width = W * columns;
      c.height = H * Math.ceil(images.length / columns);
      const g = c.getContext('2d')!;
      for (const [i, src] of images.entries()) {
        const img = new Image();
        img.src = src;
        await img.decode();
        g.drawImage(img, (i % columns) * W, Math.floor(i / columns) * H, W, H);
      }
      return c.toDataURL('image/png');
    },
    { images: shots.map((s) => `data:image/png;base64,${s.toString('base64')}`), columns: 3 },
  );
  writeFileSync(path.join(SCREENS, 'tracks-sheet.png'), Buffer.from(sheet.split(',')[1], 'base64'));
  expect(shots.length).toBe(themes.length);
  await answerDialogs(app, { messageResponse: 0 });
  await app.close();
});

// Picture layers (stop 2b): the Clip tab and the picture's outline in the preview, in every theme
// (test-results/screens/layers-sheet.png).
test('screenshots of picture layers in every theme', async ({}, info) => {
  test.setTimeout(300_000);
  mkdirSync(SCREENS, { recursive: true });
  const { app, win } = await launch(info.project.name);
  await win.setViewportSize({ width: 1280, height: 800 });
  await newProject(win);
  await importFiles(app, win, ['a-1080p30.mp4', 'i-still.png'].map((n) => path.join(FIXTURES, n)));
  await expect(win.getByTestId('media-list').locator('[data-state="ready"]')).toHaveCount(2, { timeout: 30_000 });
  const tl = win.getByTestId('timeline');
  const media = (n: string) => win.getByTestId('media-list').locator(`[data-name="${n}"]`).locator('.pp-media-main');
  await win.getByTestId('add-track').click();
  await win.getByTestId('track-menu').getByTestId('menu-add-video-track').click();
  const y = async (track: string) => {
    const r = (await tl.locator(`[data-track="${track}"]`).boundingBox())!;
    return r.y - (await tl.boundingBox())!.y + r.height / 2;
  };
  await media('a-1080p30.mp4').dragTo(tl, { targetPosition: { x: 1, y: await y('v1') } });
  await media('i-still.png').dragTo(tl, { targetPosition: { x: 1, y: await y('v2') } });
  await expect(tl.getByTestId('clip')).toHaveCount(3);
  await win.getByLabel('Position').fill('20');
  await win.getByTestId('tab-clip').click();
  await tl.locator('[data-track="v2"] [data-testid="clip"]').click({ position: { x: 40, y: 30 } });
  for (const [id, v] of [
    ['layer-size', '40'],
    ['layer-x', '1400'],
    ['layer-y', '700'],
    ['layer-crop-left', '120'],
  ] as const) {
    await win.getByTestId(id).fill(v);
    await win.getByTestId(id).press('Tab');
  }
  await win.getByTestId('track-blend').selectOption('screen');
  await expect(win.getByTestId('layer-box')).toBeVisible();
  const dismiss = win.getByTestId('message').getByRole('button', { name: 'Dismiss the message' });
  if (await dismiss.isVisible()) await dismiss.click();
  const shots: Buffer[] = [];
  const themes = THEME_CHOICES.map((t) => t.id).filter((t) => t !== 'system');
  for (const theme of themes) {
    await setTheme(win, theme);
    await goTo(win, 'Project');
    await expect(win.getByTestId('layer-box')).toBeVisible();
    const png = await win.screenshot();
    shots.push(png);
    writeFileSync(path.join(SCREENS, `${theme}-layers.png`), png);
  }
  const sheet = await win.evaluate(
    async ({ images, columns }) => {
      const W = 640;
      const H = 400;
      const c = document.createElement('canvas');
      c.width = W * columns;
      c.height = H * Math.ceil(images.length / columns);
      const g = c.getContext('2d')!;
      for (const [i, src] of images.entries()) {
        const img = new Image();
        img.src = src;
        await img.decode();
        g.drawImage(img, (i % columns) * W, Math.floor(i / columns) * H, W, H);
      }
      return c.toDataURL('image/png');
    },
    { images: shots.map((s) => `data:image/png;base64,${s.toString('base64')}`), columns: 3 },
  );
  writeFileSync(path.join(SCREENS, 'layers-sheet.png'), Buffer.from(sheet.split(',')[1], 'base64'));
  expect(shots.length).toBe(themes.length);
  await answerDialogs(app, { messageResponse: 0 });
  await app.close();
});

// Position and crop (stop 2b2): the view's Position and Crop tabs in every theme, and at the three
// text sizes (test-results/screens/pancrop-sheet.png).
test('screenshots of Position and crop in every theme and text size', async ({}, info) => {
  test.setTimeout(300_000);
  mkdirSync(SCREENS, { recursive: true });
  const { app, win } = await launch(info.project.name);
  await win.setViewportSize({ width: 1280, height: 800 });
  await newProject(win);
  await importFiles(app, win, ['a-1080p30.mp4', 'i-still.png'].map((n) => path.join(FIXTURES, n)));
  await expect(win.getByTestId('media-list').locator('[data-state="ready"]')).toHaveCount(2, { timeout: 30_000 });
  const tl = win.getByTestId('timeline');
  const media = (n: string) => win.getByTestId('media-list').locator(`[data-name="${n}"]`).locator('.pp-media-main');
  await win.getByTestId('add-track').click();
  await win.getByTestId('track-menu').getByTestId('menu-add-video-track').click();
  const y = async (track: string) => {
    const r = (await tl.locator(`[data-track="${track}"]`).boundingBox())!;
    return r.y - (await tl.boundingBox())!.y + r.height / 2;
  };
  await media('a-1080p30.mp4').dragTo(tl, { targetPosition: { x: 1, y: await y('v1') } });
  await media('i-still.png').dragTo(tl, { targetPosition: { x: 1, y: await y('v2') } });
  await expect(tl.getByTestId('clip')).toHaveCount(3);
  await win.getByLabel('Position').fill('20');
  await tl.locator('[data-track="v2"] [data-testid="clip"]').click({ position: { x: 40, y: 30 } });
  await win.getByTestId('tab-clip').click();
  for (const [id, v] of [
    ['layer-size', '70'],
    ['layer-x', '1500'],
    ['layer-crop-right', '300'],
  ] as const) {
    await win.getByTestId(id).click();
    await win.getByTestId(id).fill(v);
    await win.getByTestId(id).press('Tab');
  }
  // A taller preview, so the view has room, as someone working in it would set it.
  await win.getByTestId('timeline-splitter').focus();
  await win.keyboard.press('End');
  await win.getByTestId('open-pancrop').click();
  await expect(win.getByTestId('pancrop')).toBeVisible();
  await win.getByTestId('pancrop-thirds').click();
  const dismiss = win.getByTestId('message').getByRole('button', { name: 'Dismiss the message' });
  if (await dismiss.isVisible()) await dismiss.click();
  const shots: Buffer[] = [];
  const shoot = async (name: string) => {
    await win.waitForTimeout(250);
    const png = await win.screenshot();
    shots.push(png);
    writeFileSync(path.join(SCREENS, `${name}.png`), png);
  };
  const themes = THEME_CHOICES.map((t) => t.id).filter((t) => t !== 'system');
  for (const theme of themes) {
    await setTheme(win, theme);
    await goTo(win, 'Project');
    await expect(win.getByTestId('pancrop')).toBeVisible();
    await win.getByTestId('pancrop-tab-position').click();
    await shoot(`${theme}-pancrop-position`);
    await win.getByTestId('pancrop-tab-crop').click();
    await shoot(`${theme}-pancrop-crop`);
  }
  // The three text sizes, in Megalopolis.
  for (const size of ['small', 'default', 'large']) {
    await setTheme(win, 'megalopolis');
    await choose(win.locator(`input[name="text-size"][value="${size}"]`));
    await goTo(win, 'Project');
    await win.getByTestId('pancrop-tab-position').click();
    await shoot(`megalopolis-pancrop-text-${size}`);
  }
  await choose(win.locator('input[name="text-size"][value="default"]')).catch(() => {});
  const sheet = await win.evaluate(
    async ({ images, columns }) => {
      const W = 640;
      const H = 400;
      const c = document.createElement('canvas');
      c.width = W * columns;
      c.height = H * Math.ceil(images.length / columns);
      const g = c.getContext('2d')!;
      for (const [i, src] of images.entries()) {
        const img = new Image();
        img.src = src;
        await img.decode();
        g.drawImage(img, (i % columns) * W, Math.floor(i / columns) * H, W, H);
      }
      return c.toDataURL('image/png');
    },
    { images: shots.map((s) => `data:image/png;base64,${s.toString('base64')}`), columns: 4 },
  );
  writeFileSync(path.join(SCREENS, 'pancrop-sheet.png'), Buffer.from(sheet.split(',')[1], 'base64'));
  expect(shots.length).toBe(themes.length * 2 + 3);
  await answerDialogs(app, { messageResponse: 0 });
  await app.close();
});

// Envelopes (stop 2c): volume points on a sound clip with curved sections, a dragged point's value,
// the mark on a clip with a hidden envelope, opacity points on a picture, and a section's shape menu,
// in every theme (test-results/screens/envelopes-sheet.png).
test('screenshots of envelopes in every theme', async ({}, info) => {
  test.setTimeout(300_000);
  mkdirSync(SCREENS, { recursive: true });
  const { app, win } = await launch(info.project.name);
  await win.setViewportSize({ width: 1280, height: 800 });
  await newProject(win);
  await importFiles(app, win, [path.join(FIXTURES, 'a-1080p30.mp4')]);
  await expect(win.getByTestId('media-list').locator('[data-state="ready"]')).toHaveCount(1, { timeout: 30_000 });
  const tl = win.getByTestId('timeline');
  await win.getByTestId('media-list').locator('.pp-media-main').first().dragTo(tl, { targetPosition: { x: 1, y: 60 } });
  await expect(tl.getByTestId('clip')).toHaveCount(2);
  const sound = tl.locator('[data-testid="track-audio"] [data-testid="clip"]');
  const picture = tl.locator('[data-testid="track-video"] [data-testid="clip"]');
  const dbl = async (clip: typeof sound, x: number) => {
    const b = (await clip.boundingBox())!;
    await win.mouse.dblclick(b.x + x, b.y + b.height * 0.6);
  };
  // Opacity: a fade-in over the first second.
  await win.getByTestId('envelope-choice').selectOption('opacity');
  await dbl(picture, 2);
  await dbl(picture, 60);
  await picture.getByTestId('env-point').first().focus();
  for (let i = 0; i < 10; i++) await win.keyboard.press('Shift+ArrowDown');
  // Volume: down and back up.
  await win.getByTestId('envelope-choice').selectOption('volume');
  for (const x of [80, 180, 300, 420]) await dbl(sound, x);
  for (const i of [1, 2]) {
    await sound.getByTestId('env-point').nth(i).focus();
    for (let k = 0; k < 3; k++) await win.keyboard.press('Shift+ArrowDown');
  }
  // Curved sections: Smooth down, then Slow back up (C on the point the section starts at).
  await sound.getByTestId('env-point').nth(0).focus();
  await win.keyboard.press('c');
  await sound.getByTestId('env-point').nth(2).focus();
  for (let k = 0; k < 3; k++) await win.keyboard.press('c');
  await expect(sound.getByTestId('envelope')).toHaveAttribute('data-shapes', 'smooth straight slow');
  await win.getByLabel('Position').fill('45');
  const dismiss = win.getByTestId('message').getByRole('button', { name: 'Dismiss the message' });
  if (await dismiss.isVisible()) await dismiss.click();
  const shots: Buffer[] = [];
  const themes = THEME_CHOICES.map((t) => t.id).filter((t) => t !== 'system');
  for (const theme of themes) {
    await setTheme(win, theme);
    await goTo(win, 'Project');
    await win.getByTestId('envelope-choice').selectOption('volume');
    // A point held while dragging shows its value.
    const p = (await sound.getByTestId('env-point').nth(2).boundingBox())!;
    await win.mouse.move(p.x + 5, p.y + 5);
    await win.mouse.down();
    await win.mouse.move(p.x + 5, p.y + 1, { steps: 2 });
    shots.push(await win.screenshot());
    await win.mouse.up();
    await win.keyboard.press('Control+z');
    await win.getByTestId('envelope-choice').selectOption('opacity');
    shots.push(await win.screenshot());
    // The shape menu of the opacity line's section.
    const q = (await picture.getByTestId('env-point').first().boundingBox())!;
    await win.mouse.click(q.x + 7, q.y + 5, { button: 'right' });
    await expect(win.getByTestId('section-menu')).toBeVisible();
    shots.push(await win.screenshot());
    await win.keyboard.press('Escape');
    for (const [i, name] of ['envelope-volume', 'envelope-opacity', 'envelope-shape-menu'].entries()) writeFileSync(path.join(SCREENS, `${theme}-${name}.png`), shots[shots.length - 3 + i]);
  }
  const sheet = await win.evaluate(
    async ({ images, columns }) => {
      const W = 640;
      const H = 400;
      const c = document.createElement('canvas');
      c.width = W * columns;
      c.height = H * Math.ceil(images.length / columns);
      const g = c.getContext('2d')!;
      for (const [i, src] of images.entries()) {
        const img = new Image();
        img.src = src;
        await img.decode();
        g.drawImage(img, (i % columns) * W, Math.floor(i / columns) * H, W, H);
      }
      return c.toDataURL('image/png');
    },
    { images: shots.map((s) => `data:image/png;base64,${s.toString('base64')}`), columns: 3 },
  );
  writeFileSync(path.join(SCREENS, 'envelopes-sheet.png'), Buffer.from(sheet.split(',')[1], 'base64'));
  expect(shots.length).toBe(themes.length * 3);
  await answerDialogs(app, { messageResponse: 0 });
  await app.close();
});

// Exporting (stop 1e): the Export dialog before, during and after, in every theme
// (test-results/screens/export-sheet.png).
test('screenshots of exporting in every theme', async ({}, info) => {
  test.setTimeout(300_000);
  mkdirSync(SCREENS, { recursive: true });
  const { app, win } = await launch(info.project.name);
  await win.setViewportSize({ width: 1280, height: 800 });
  await newProject(win);
  await importFiles(app, win, [path.join(FIXTURES, 'a-1080p30.mp4')]);
  await expect(win.getByTestId('media-list').locator('[data-state="ready"]')).toHaveCount(1, { timeout: 30_000 });
  await win.getByTestId('media-list').locator('.pp-media-main').first().dragTo(win.getByTestId('timeline'), { targetPosition: { x: 1, y: 60 } });
  const dir = tempDir();
  await answerDialogs(app, { saveAs: path.join(dir, 'Summer trip Ω.pphant'), messageResponse: 0 });
  await menu(app, 'save-project');
  await expect(win.getByTestId('save-state')).toHaveText('All changes saved');
  const shots: Buffer[] = [];
  const themes = THEME_CHOICES.map((t) => t.id).filter((t) => t !== 'system');
  for (const theme of themes) {
    await setTheme(win, theme);
    await goTo(win, 'Project');
    await answerDialogs(app, { messageResponse: 0 });
    await menu(app, 'export');
    const dialog = win.getByTestId('export-dialog');
    await expect(dialog.getByRole('button', { name: 'Export', exact: true })).toBeEnabled({ timeout: 10_000 });
    shots.push(await win.screenshot());
    await dialog.locator('input[name="export-preset"][value="4k30"]').check();
    await dialog.getByRole('button', { name: 'Export', exact: true }).click();
    await expect(dialog.getByTestId('export-time-left')).toHaveText(/^(About|A few seconds)/, { timeout: 30_000 });
    shots.push(await win.screenshot());
    await expect(dialog.getByTestId('export-done')).toBeVisible({ timeout: 120_000 });
    shots.push(await win.screenshot());
    for (const [i, name] of ['export', 'export-running', 'export-done'].entries()) writeFileSync(path.join(SCREENS, `${theme}-${name}.png`), shots[shots.length - 3 + i]);
    await dialog.getByRole('button', { name: 'Close' }).click();
  }
  const sheet = await win.evaluate(
    async ({ images, columns }) => {
      const W = 320;
      const H = 200;
      const c = document.createElement('canvas');
      c.width = W * columns;
      c.height = H * (images.length / columns);
      const g = c.getContext('2d')!;
      for (const [i, src] of images.entries()) {
        const img = new Image();
        img.src = src;
        await img.decode();
        g.drawImage(img, (i % columns) * W, Math.floor(i / columns) * H, W, H);
      }
      return c.toDataURL('image/png');
    },
    { images: shots.map((s) => `data:image/png;base64,${s.toString('base64')}`), columns: 3 },
  );
  writeFileSync(path.join(SCREENS, 'export-sheet.png'), Buffer.from(sheet.split(',')[1], 'base64'));
  expect(shots.length).toBe(themes.length * 3);
  await answerDialogs(app, { messageResponse: 0 });
  await app.close();
});
// Crossfades and transitions (stop 2d): two videos with a crossfade on the picture and the sound,
// the Transitions tab, the preview halfway through a Wipe, and a crossfade's menu, in every theme
// (test-results/screens/transitions-sheet.png).
test('screenshots of crossfades and transitions in every theme', async ({}, info) => {
  test.setTimeout(300_000);
  mkdirSync(SCREENS, { recursive: true });
  const { app, win } = await launch(info.project.name);
  await win.setViewportSize({ width: 1280, height: 800 });
  await newProject(win);
  await importFiles(app, win, [path.join(FIXTURES, 'a-1080p30.mp4'), path.join(FIXTURES, 'b-1080p60.mp4')]);
  await expect(win.getByTestId('media-list').locator('[data-state="ready"]')).toHaveCount(2, { timeout: 30_000 });
  const tl = win.getByTestId('timeline');
  const zoom = Number(await tl.getAttribute('data-zoom'));
  await win.getByTestId('media-list').locator('.pp-media-main').nth(0).dragTo(tl, { targetPosition: { x: 1, y: 60 } });
  await win.getByTestId('media-list').locator('.pp-media-main').nth(1).dragTo(tl, { targetPosition: { x: 300 * zoom + 1, y: 60 } });
  await expect(tl.getByTestId('clip')).toHaveCount(4);
  await win.getByLabel('Position').fill('300');
  await win.getByTestId('timeline-screen').click();
  await win.keyboard.press('Control+t');
  await expect(tl.getByTestId('crossfade')).toHaveCount(2);
  const xfade = tl.locator('[data-testid="track-video"] [data-testid="crossfade"]');
  await xfade.click({ button: 'right' });
  await win.getByTestId('crossfade-menu').getByTestId('xfade-wipe').click();
  await win.getByLabel('Position').fill('285');
  await win.getByTestId('tab-transitions').click();
  const dismiss = win.getByTestId('message').getByRole('button', { name: 'Dismiss the message' });
  if (await dismiss.isVisible()) await dismiss.click();
  const shots: Buffer[] = [];
  const themes = THEME_CHOICES.map((t) => t.id).filter((t) => t !== 'system');
  for (const theme of themes) {
    await setTheme(win, theme);
    await goTo(win, 'Project');
    await win.getByTestId('tab-transitions').click();
    await expect(win.getByTestId('transitions-panel')).toBeVisible();
    shots.push(await win.screenshot());
    await xfade.click({ button: 'right' });
    await expect(win.getByTestId('crossfade-menu')).toBeVisible();
    shots.push(await win.screenshot());
    await win.keyboard.press('Escape');
    for (const [i, name] of ['transitions', 'crossfade-menu'].entries()) writeFileSync(path.join(SCREENS, `${theme}-${name}.png`), shots[shots.length - 2 + i]);
  }
  const sheet = await win.evaluate(
    async ({ images, columns }) => {
      const W = 640;
      const H = 400;
      const c = document.createElement('canvas');
      c.width = W * columns;
      c.height = H * Math.ceil(images.length / columns);
      const g = c.getContext('2d')!;
      for (const [i, src] of images.entries()) {
        const img = new Image();
        img.src = src;
        await img.decode();
        g.drawImage(img, (i % columns) * W, Math.floor(i / columns) * H, W, H);
      }
      return c.toDataURL('image/png');
    },
    { images: shots.map((s) => `data:image/png;base64,${s.toString('base64')}`), columns: 4 },
  );
  writeFileSync(path.join(SCREENS, 'transitions-sheet.png'), Buffer.from(sheet.split(',')[1], 'base64'));
  expect(shots.length).toBe(themes.length * 2);
  await answerDialogs(app, { messageResponse: 0 });
  await app.close();
});

// Titles (stop 2e): a title over a video with the safe areas showing, its look in the Clip tab, and
// the Titles tab, in every theme (test-results/screens/titles-sheet.png).
test('screenshots of titles in every theme', async ({}, info) => {
  test.setTimeout(300_000);
  mkdirSync(SCREENS, { recursive: true });
  const { app, win } = await launch(info.project.name);
  await win.setViewportSize({ width: 1280, height: 800 });
  await newProject(win);
  await importFiles(app, win, [path.join(FIXTURES, 'a-1080p30.mp4')]);
  await expect(win.getByTestId('media-list').locator('[data-state="ready"]')).toHaveCount(1, { timeout: 30_000 });
  const tl = win.getByTestId('timeline');
  await win.getByTestId('media-list').locator('.pp-media-main').first().dragTo(tl, { targetPosition: { x: 1, y: 60 } });
  await win.getByLabel('Position').fill('30');
  await win.getByTestId('timeline-screen').click();
  await win.keyboard.press('Control+Shift+T');
  await expect(win.getByTestId('title-text')).toBeFocused();
  await win.keyboard.press('Control+a');
  await win.keyboard.type('Zoë Ωmega — café 🍎');
  await win.getByTestId('title-outline').check();
  await win.getByTestId('safe-areas').click();
  const dismiss = win.getByTestId('message').getByRole('button', { name: 'Dismiss the message' });
  if (await dismiss.isVisible()) await dismiss.click();
  const shots: Buffer[] = [];
  const themes = THEME_CHOICES.map((t) => t.id).filter((t) => t !== 'system');
  for (const theme of themes) {
    await setTheme(win, theme);
    await goTo(win, 'Project');
    await win.getByTestId('tab-clip').click();
    await win.getByTestId('title-text').scrollIntoViewIfNeeded();
    shots.push(await win.screenshot());
    await win.getByTestId('tab-titles').click();
    shots.push(await win.screenshot());
    for (const [i, name] of ['title-clip-tab', 'titles-tab'].entries()) writeFileSync(path.join(SCREENS, `${theme}-${name}.png`), shots[shots.length - 2 + i]);
  }
  const sheet = await win.evaluate(
    async ({ images, columns }) => {
      const W = 640;
      const H = 400;
      const c = document.createElement('canvas');
      c.width = W * columns;
      c.height = H * Math.ceil(images.length / columns);
      const g = c.getContext('2d')!;
      for (const [i, src] of images.entries()) {
        const img = new Image();
        img.src = src;
        await img.decode();
        g.drawImage(img, (i % columns) * W, Math.floor(i / columns) * H, W, H);
      }
      return c.toDataURL('image/png');
    },
    { images: shots.map((s) => `data:image/png;base64,${s.toString('base64')}`), columns: 4 },
  );
  writeFileSync(path.join(SCREENS, 'titles-sheet.png'), Buffer.from(sheet.split(',')[1], 'base64'));
  expect(shots.length).toBe(themes.length * 2);
  await answerDialogs(app, { messageResponse: 0 });
  await app.close();
});

// Speed (stop 2f): a video at 50% with its mark on the timeline, and Speed in the Clip tab, in every
// theme (test-results/screens/speed-sheet.png).
test('screenshots of speed in every theme', async ({}, info) => {
  test.setTimeout(300_000);
  mkdirSync(SCREENS, { recursive: true });
  const { app, win } = await launch(info.project.name);
  await win.setViewportSize({ width: 1280, height: 800 });
  await newProject(win);
  await importFiles(app, win, [path.join(FIXTURES, 'a-1080p30.mp4')]);
  await expect(win.getByTestId('media-list').locator('[data-state="ready"]')).toHaveCount(1, { timeout: 30_000 });
  const tl = win.getByTestId('timeline');
  await win.getByTestId('media-list').locator('.pp-media-main').first().dragTo(tl, { targetPosition: { x: 1, y: 60 } });
  await tl.locator('[data-testid="track-video"] [data-testid="clip"]').click({ position: { x: 80, y: 30 } });
  await win.getByTestId('tab-clip').click();
  await win.getByTestId('clip-speed').fill('50');
  await win.getByTestId('clip-speed').press('Tab');
  await win.getByTestId('speed-fields').scrollIntoViewIfNeeded();
  const shots: Buffer[] = [];
  const themes = THEME_CHOICES.map((t) => t.id).filter((t) => t !== 'system');
  for (const theme of themes) {
    await setTheme(win, theme);
    await goTo(win, 'Project');
    await win.getByTestId('tab-clip').click();
    await win.getByTestId('speed-fields').scrollIntoViewIfNeeded();
    shots.push(await win.screenshot());
    writeFileSync(path.join(SCREENS, `${theme}-speed.png`), shots[shots.length - 1]);
  }
  const sheet = await win.evaluate(
    async ({ images, columns }) => {
      const W = 640;
      const H = 400;
      const c = document.createElement('canvas');
      c.width = W * columns;
      c.height = H * Math.ceil(images.length / columns);
      const g = c.getContext('2d')!;
      for (const [i, src] of images.entries()) {
        const img = new Image();
        img.src = src;
        await img.decode();
        g.drawImage(img, (i % columns) * W, Math.floor(i / columns) * H, W, H);
      }
      return c.toDataURL('image/png');
    },
    { images: shots.map((s) => `data:image/png;base64,${s.toString('base64')}`), columns: 4 },
  );
  writeFileSync(path.join(SCREENS, 'speed-sheet.png'), Buffer.from(sheet.split(',')[1], 'base64'));
  expect(shots.length).toBe(themes.length);
  await answerDialogs(app, { messageResponse: 0 });
  await app.close();
});

// Preview copies (stop 2g): "Preview copy ready" and Make preview copy in Project media, the preview
// quality choice, and the Settings switch, in every theme (test-results/screens/copies-sheet.png).
test('screenshots of preview copies in every theme', async ({}, info) => {
  test.setTimeout(300_000);
  mkdirSync(SCREENS, { recursive: true });
  const { app, win } = await launch(info.project.name);
  await win.setViewportSize({ width: 1280, height: 800 });
  await newProject(win);
  await importFiles(app, win, [path.join(FIXTURES, 'd-4k30.mp4'), path.join(FIXTURES, 'a-1080p30.mp4')]);
  const d = win.getByTestId('media-list').locator('[data-name="d-4k30.mp4"]');
  await expect(d.getByTestId('media-copy')).toHaveAttribute('data-copy', 'ready', { timeout: 60_000 });
  const tl = win.getByTestId('timeline');
  await d.locator('.pp-media-main').dragTo(tl, { targetPosition: { x: 1, y: 60 } });
  await win.getByTestId('preview-quality').selectOption('half');
  const dismiss = win.getByTestId('message').getByRole('button', { name: 'Dismiss the message' });
  if (await dismiss.isVisible()) await dismiss.click();
  const shots: Buffer[] = [];
  const themes = THEME_CHOICES.map((t) => t.id).filter((t) => t !== 'system');
  for (const theme of themes) {
    await setTheme(win, theme);
    await goTo(win, 'Project');
    shots.push(await win.screenshot());
    await goTo(win, 'Settings');
    await win.getByTestId('preview-copies').scrollIntoViewIfNeeded();
    shots.push(await win.screenshot());
    for (const [i, name] of ['copies-media', 'copies-settings'].entries()) writeFileSync(path.join(SCREENS, `${theme}-${name}.png`), shots[shots.length - 2 + i]);
  }
  const sheet = await win.evaluate(
    async ({ images, columns }) => {
      const W = 640;
      const H = 400;
      const c = document.createElement('canvas');
      c.width = W * columns;
      c.height = H * Math.ceil(images.length / columns);
      const g = c.getContext('2d')!;
      for (const [i, src] of images.entries()) {
        const img = new Image();
        img.src = src;
        await img.decode();
        g.drawImage(img, (i % columns) * W, Math.floor(i / columns) * H, W, H);
      }
      return c.toDataURL('image/png');
    },
    { images: shots.map((s) => `data:image/png;base64,${s.toString('base64')}`), columns: 4 },
  );
  writeFileSync(path.join(SCREENS, 'copies-sheet.png'), Buffer.from(sheet.split(',')[1], 'base64'));
  expect(shots.length).toBe(themes.length * 2);
  await answerDialogs(app, { messageResponse: 0 });
  await app.close();
});

// Colour (stop 3a): the Black and white look on a video with before and after showing, the colour numbers and
// the wheels in the Clip tab, in every theme (test-results/screens/colour-sheet.png).
test('screenshots of colour in every theme', async ({}, info) => {
  test.setTimeout(300_000);
  mkdirSync(SCREENS, { recursive: true });
  const { app, win } = await launch(info.project.name);
  await win.setViewportSize({ width: 1280, height: 800 });
  await newProject(win);
  await importFiles(app, win, [path.join(FIXTURES, 'a-1080p30.mp4'), path.join(FIXTURES, 'n-warm.cube'), path.join(FIXTURES, 'o-curve-1d.cube')]);
  await expect(win.getByTestId('media-list').locator('[data-state="ready"]')).toHaveCount(1, { timeout: 30_000 });
  await expect(win.getByTestId('lut-list').locator('[data-state="ready"]')).toHaveCount(2, { timeout: 30_000 });
  const tl = win.getByTestId('timeline');
  await win.getByTestId('media-list').locator('.pp-media-main').first().dragTo(tl, { targetPosition: { x: 1, y: 60 } });
  await win.getByLabel('Position').fill('30');
  await tl.locator('[data-testid="track-video"] [data-testid="clip"]').click({ position: { x: 80, y: 30 } });
  await win.getByTestId('tab-clip').click();
  await win.getByTestId('colour-look-black-and-white').click();
  await win.getByTestId('colour-midtones-amount').fill('40');
  await win.getByTestId('colour-midtones-amount').press('Tab');
  // A LUT (stop 3b), at 70%.
  await win.getByTestId('colour-lut').selectOption({ label: 'n-warm.cube' });
  await win.getByTestId('colour-lut-strength').fill('70');
  await win.getByTestId('colour-lut-strength').press('Tab');
  await win.getByTestId('compare').click();
  const shots: Buffer[] = [];
  const themes = THEME_CHOICES.map((t) => t.id).filter((t) => t !== 'system');
  for (const theme of themes) {
    await setTheme(win, theme);
    await goTo(win, 'Project');
    await win.getByTestId('tab-clip').click();
    await win.getByTestId('colour').evaluate((el) => el.scrollIntoView({ block: 'start' }));
    shots.push(await win.screenshot());
    await win.getByTestId('colour-midtones-wheel').evaluate((el) => el.scrollIntoView({ block: 'center' }));
    shots.push(await win.screenshot());
    await win.getByTestId('colour-lut').evaluate((el) => el.scrollIntoView({ block: 'center' }));
    shots.push(await win.screenshot());
    await win.getByRole('tab', { name: /Project media/ }).click();
    shots.push(await win.screenshot());
    for (const [i, name] of ['colour', 'colour-wheels', 'colour-lut', 'media-luts'].entries()) writeFileSync(path.join(SCREENS, `${theme}-${name}.png`), shots[shots.length - 4 + i]);
  }
  const sheet = await win.evaluate(
    async ({ images, columns }) => {
      const W = 640;
      const H = 400;
      const c = document.createElement('canvas');
      c.width = W * columns;
      c.height = H * Math.ceil(images.length / columns);
      const g = c.getContext('2d')!;
      for (const [i, src] of images.entries()) {
        const img = new Image();
        img.src = src;
        await img.decode();
        g.drawImage(img, (i % columns) * W, Math.floor(i / columns) * H, W, H);
      }
      return c.toDataURL('image/png');
    },
    { images: shots.map((s) => `data:image/png;base64,${s.toString('base64')}`), columns: 4 },
  );
  writeFileSync(path.join(SCREENS, 'colour-sheet.png'), Buffer.from(sheet.split(',')[1], 'base64'));
  expect(shots.length).toBe(themes.length * 4);
  await answerDialogs(app, { messageResponse: 0 });
  await app.close();
});

test('screenshots of the scopes in every theme', async ({}, info) => {
  test.setTimeout(300_000);
  mkdirSync(SCREENS, { recursive: true });
  const { app, win } = await launch(info.project.name);
  await win.setViewportSize({ width: 1280, height: 800 });
  await newProject(win);
  await importFiles(app, win, [path.join(FIXTURES, 'a-1080p30.mp4')]);
  await expect(win.getByTestId('media-list').locator('[data-state="ready"]')).toHaveCount(1, { timeout: 30_000 });
  const tl = win.getByTestId('timeline');
  await win.getByTestId('media-list').locator('.pp-media-main').first().dragTo(tl, { targetPosition: { x: 1, y: 60 } });
  await win.getByLabel('Position').fill('30');
  await tl.locator('[data-testid="track-video"] [data-testid="clip"]').click({ position: { x: 80, y: 30 } });
  await win.getByTestId('tab-clip').click();
  await win.getByTestId('colour-look-warm').click();
  const shots: Buffer[] = [];
  const themes = THEME_CHOICES.map((t) => t.id).filter((t) => t !== 'system');
  for (const theme of themes) {
    await setTheme(win, theme);
    await goTo(win, 'Project');
    await win.getByTestId('tab-scopes').click();
    await expect.poll(async () => Number(await win.getByTestId('scopes').getAttribute('data-updates'))).toBeGreaterThan(0);
    await win.getByTestId('scopes').evaluate((el) => el.scrollTo(0, 0));
    await win.waitForTimeout(200);
    shots.push(await win.screenshot());
    await win.getByTestId('scope-vectorscope').evaluate((el) => el.scrollIntoView({ block: 'center' }));
    shots.push(await win.screenshot());
    await win.getByTestId('scope-histogram').evaluate((el) => el.scrollIntoView({ block: 'end' }));
    shots.push(await win.screenshot());
    for (const [i, name] of ['scopes', 'scopes-vectorscope', 'scopes-histogram'].entries()) writeFileSync(path.join(SCREENS, `${theme}-${name}.png`), shots[shots.length - 3 + i]);
  }
  expect(shots.length).toBe(themes.length * 3);
  await answerDialogs(app, { messageResponse: 0 });
  await app.close();
});

test('screenshots of caption tracks in every theme', async ({}, info) => {
  test.setTimeout(300_000);
  mkdirSync(SCREENS, { recursive: true });
  const srt = path.join(tempDir(), 'Film.en.srt');
  writeFileSync(
    srt,
    '1\n00:00:00,500 --> 00:00:02,500\nPixelPhantΩ Studio <i>captions</i>\nwith <b>two</b> lines\n\n2\n00:00:03,000 --> 00:00:03,500\nThis one is on screen far too briefly to read\n\n3\n00:00:04,000 --> 00:00:06,000\nThe last one\n',
  );
  const { app, win } = await launch(info.project.name);
  await win.setViewportSize({ width: 1280, height: 800 });
  await newProject(win);
  await importFiles(app, win, [path.join(FIXTURES, 'a-1080p30.mp4')]);
  await expect(win.getByTestId('media-list').locator('[data-state="ready"]')).toHaveCount(1, { timeout: 30_000 });
  const tl = win.getByTestId('timeline');
  await win.getByTestId('media-list').locator('.pp-media-main').first().dragTo(tl, { targetPosition: { x: 1, y: 60 } });
  await answerDialogs(app, { open: [srt], messageResponse: 0 });
  await menu(app, 'import-captions');
  await win.getByTestId('caption-import').click();
  await win.getByLabel('Position').fill('40');
  await tl.locator('[data-track="cc1"] [data-testid="clip"]').first().click();
  await win.getByTestId('tab-clip').click();
  const shots: Buffer[] = [];
  const themes = THEME_CHOICES.map((t) => t.id).filter((t) => t !== 'system');
  for (const theme of themes) {
    await setTheme(win, theme);
    await goTo(win, 'Project');
    await tl.locator('[data-track="cc1"] [data-testid="clip"]').nth(1).click();
    await win.getByTestId('clip-panel-name').evaluate((el) => el.scrollIntoView({ block: 'start' }));
    await win.waitForTimeout(300);
    shots.push(await win.screenshot());
    await win.getByTestId('caption-box').scrollIntoViewIfNeeded();
    shots.push(await win.screenshot());
    await answerDialogs(app, { open: [srt], messageResponse: 0 });
    await menu(app, 'import-captions');
    await expect(win.getByTestId('caption-import-dialog')).toBeVisible();
    shots.push(await win.screenshot());
    await win.getByTestId('caption-import-dialog').getByRole('button', { name: 'Cancel' }).click();
    for (const [i, name] of ['captions', 'captions-style', 'captions-import'].entries()) writeFileSync(path.join(SCREENS, `${theme}-${name}.png`), shots[shots.length - 3 + i]);
  }
  expect(shots.length).toBe(themes.length * 3);
  await answerDialogs(app, { messageResponse: 0 });
  await app.close();
});

// Exporting captions (stop 3e): the Export dialog's Captions part, with two caption tracks, and
// File > Export captions, in every theme (test-results/screens/caption-export-sheet.png).
test('screenshots of exporting captions in every theme', async ({}, info) => {
  test.setTimeout(300_000);
  mkdirSync(SCREENS, { recursive: true });
  const dir = tempDir();
  const en = path.join(dir, 'Film.en.srt');
  writeFileSync(en, '1\n00:00:00,500 --> 00:00:02,500\nPixelPhantΩ Studio <i>captions</i>\n');
  const fr = path.join(dir, 'Film.fr.srt');
  writeFileSync(fr, '1\n00:00:00,500 --> 00:00:02,500\nSous-titres\n');
  const { app, win } = await launch(info.project.name);
  await win.setViewportSize({ width: 1280, height: 800 });
  await newProject(win);
  await importFiles(app, win, [path.join(FIXTURES, 'a-1080p30.mp4')]);
  await expect(win.getByTestId('media-list').locator('[data-state="ready"]')).toHaveCount(1, { timeout: 30_000 });
  await win.getByTestId('media-list').locator('.pp-media-main').first().dragTo(win.getByTestId('timeline'), { targetPosition: { x: 1, y: 60 } });
  for (const f of [en, fr]) {
    await answerDialogs(app, { open: [f], messageResponse: 0 });
    await menu(app, 'import-captions');
    await win.getByTestId('caption-import').click();
  }
  await answerDialogs(app, { saveAs: path.join(dir, 'Summer trip Ω.pphant'), messageResponse: 0 });
  await menu(app, 'save-project');
  await expect(win.getByTestId('save-state')).toHaveText('All changes saved');
  const shots: Buffer[] = [];
  const themes = THEME_CHOICES.map((t) => t.id).filter((t) => t !== 'system');
  for (const theme of themes) {
    await setTheme(win, theme);
    await goTo(win, 'Project');
    await menu(app, 'export');
    const dialog = win.getByTestId('export-dialog');
    await expect(dialog.getByRole('button', { name: 'Export', exact: true })).toBeEnabled({ timeout: 10_000 });
    await dialog.getByTestId('export-burn-captions').check();
    await dialog.getByTestId('export-captions').scrollIntoViewIfNeeded();
    shots.push(await win.screenshot());
    await dialog.getByRole('button', { name: 'Cancel' }).click();
    await menu(app, 'export-captions');
    await expect(win.getByTestId('caption-export-dialog')).toBeVisible();
    shots.push(await win.screenshot());
    await win.getByTestId('caption-export-dialog').getByRole('button', { name: 'Cancel' }).click();
    for (const [i, name] of ['export-captions', 'caption-export'].entries()) writeFileSync(path.join(SCREENS, `${theme}-${name}.png`), shots[shots.length - 2 + i]);
  }
  const sheet = await win.evaluate(
    async ({ images, columns }) => {
      const W = 480;
      const H = 300;
      const c = document.createElement('canvas');
      c.width = W * columns;
      c.height = H * Math.ceil(images.length / columns);
      const g = c.getContext('2d')!;
      for (const [i, src] of images.entries()) {
        const img = new Image();
        img.src = src;
        await img.decode();
        g.drawImage(img, (i % columns) * W, Math.floor(i / columns) * H, W, H);
      }
      return c.toDataURL('image/png');
    },
    { images: shots.map((x) => `data:image/png;base64,${x.toString('base64')}`), columns: 4 },
  );
  writeFileSync(path.join(SCREENS, 'caption-export-sheet.png'), Buffer.from(sheet.split(',')[1], 'base64'));
  expect(shots.length).toBe(themes.length * 2);
  await answerDialogs(app, { messageResponse: 0 });
  await app.close();
});

// Captions from speech (stop 3f): the Make captions from speech window, and the progress strip
// under the timeline while it listens, in every theme (test-results/screens/speech-sheet.png).
test('screenshots of captions from speech in every theme', async ({}, info) => {
  test.setTimeout(300_000);
  mkdirSync(SCREENS, { recursive: true });
  const { app, win } = await launch(info.project.name);
  await win.setViewportSize({ width: 1280, height: 800 });
  await newProject(win);
  await importFiles(app, win, [path.join(FIXTURES, 'w-speech.wav')]);
  await expect(win.getByTestId('media-list').locator('[data-state="ready"]')).toHaveCount(1, { timeout: 30_000 });
  const lane = win.getByTestId('timeline').locator('[data-track="a1"]');
  const r = (await lane.boundingBox())!;
  const t = (await win.getByTestId('timeline').boundingBox())!;
  await win.getByTestId('media-list').locator('.pp-media-main').first().dragTo(win.getByTestId('timeline'), { targetPosition: { x: 1, y: r.y - t.y + r.height / 2 } });
  const clip = lane.locator('[data-testid="clip"]').first();
  await expect(clip).toBeVisible();
  const shots: Buffer[] = [];
  const themes = THEME_CHOICES.map((t) => t.id).filter((t) => t !== 'system');
  for (const theme of themes) {
    await setTheme(win, theme);
    await goTo(win, 'Project');
    await clip.click({ button: 'right' });
    await win.getByTestId('clip-menu').getByTestId('menu-speech-clip').click();
    const dialog = win.getByTestId('speech-dialog');
    await expect(dialog).toBeVisible();
    shots.push(await win.screenshot());
    await dialog.getByTestId('speech-start').click();
    const strip = win.getByTestId('speech-strip');
    await expect(strip).toHaveAttribute('data-stage', 'listening', { timeout: 60_000 });
    shots.push(await win.screenshot());
    await strip.getByTestId('speech-cancel').click();
    await expect(strip).toBeHidden();
    for (const [i, name] of ['speech-dialog', 'speech-strip'].entries()) writeFileSync(path.join(SCREENS, `${theme}-${name}.png`), shots[shots.length - 2 + i]);
  }
  const sheet = await win.evaluate(
    async ({ images, columns }) => {
      const W = 480;
      const H = 300;
      const c = document.createElement('canvas');
      c.width = W * columns;
      c.height = H * Math.ceil(images.length / columns);
      const g = c.getContext('2d')!;
      for (const [i, src] of images.entries()) {
        const img = new Image();
        img.src = src;
        await img.decode();
        g.drawImage(img, (i % columns) * W, Math.floor(i / columns) * H, W, H);
      }
      return c.toDataURL('image/png');
    },
    { images: shots.map((x) => `data:image/png;base64,${x.toString('base64')}`), columns: 4 },
  );
  writeFileSync(path.join(SCREENS, 'speech-sheet.png'), Buffer.from(sheet.split(',')[1], 'base64'));
  expect(shots.length).toBe(themes.length * 2);
  await answerDialogs(app, { messageResponse: 0 });
  await app.close();
});

// Backups (stop 4a): the Backups part of Settings, and File > Open a backup…, in every theme
// (test-results/screens/backups-sheet.png).
test('screenshots of backups in every theme', async ({}, info) => {
  test.setTimeout(300_000);
  mkdirSync(SCREENS, { recursive: true });
  const folder = tempDir();
  const work = tempDir();
  const { app, win } = await launch(info.project.name);
  await win.setViewportSize({ width: 1280, height: 800 });
  await goTo(win, 'Settings');
  await answerDialogs(app, { open: [folder] });
  await win.getByTestId('backup-choose').click();
  await expect(win.getByTestId('backups-on')).toBeChecked();
  await newProject(win);
  await importFiles(app, win, [path.join(FIXTURES, 'a-1080p30.mp4')]);
  await expect(win.getByTestId('media-list').locator('[data-state="ready"]')).toHaveCount(1, { timeout: 30_000 });
  await answerDialogs(app, { saveAs: path.join(work, 'Summer trip Ω.pphant'), messageResponse: 0 });
  await menu(app, 'save-project');
  await expect(win.getByTestId('save-state')).toHaveText('All changes saved');
  await win.waitForTimeout(1100);
  await win.getByTestId('media-list').locator('.pp-media-main').first().dragTo(win.getByTestId('timeline'), { targetPosition: { x: 1, y: 60 } });
  await menu(app, 'save-project');
  await expect(win.getByTestId('save-state')).toHaveText('All changes saved');
  const shots: Buffer[] = [];
  const themes = THEME_CHOICES.map((t) => t.id).filter((t) => t !== 'system');
  for (const theme of themes) {
    await setTheme(win, theme);
    await goTo(win, 'Settings');
    await win.getByTestId('backups-settings').scrollIntoViewIfNeeded();
    shots.push(await win.screenshot());
    await goTo(win, 'Project');
    await menu(app, 'open-backup');
    await expect(win.getByTestId('backup-item')).toHaveCount(2);
    shots.push(await win.screenshot());
    await win.getByTestId('backups-dialog').getByRole('button', { name: 'Cancel' }).click();
    for (const [i, name] of ['backups-settings', 'backups-dialog'].entries()) writeFileSync(path.join(SCREENS, `${theme}-${name}.png`), shots[shots.length - 2 + i]);
  }
  const sheet = await win.evaluate(
    async ({ images, columns }) => {
      const W = 480;
      const H = 300;
      const c = document.createElement('canvas');
      c.width = W * columns;
      c.height = H * Math.ceil(images.length / columns);
      const g = c.getContext('2d')!;
      for (const [i, src] of images.entries()) {
        const img = new Image();
        img.src = src;
        await img.decode();
        g.drawImage(img, (i % columns) * W, Math.floor(i / columns) * H, W, H);
      }
      return c.toDataURL('image/png');
    },
    { images: shots.map((x) => `data:image/png;base64,${x.toString('base64')}`), columns: 4 },
  );
  writeFileSync(path.join(SCREENS, 'backups-sheet.png'), Buffer.from(sheet.split(',')[1], 'base64'));
  expect(shots.length).toBe(themes.length * 2);
  await answerDialogs(app, { messageResponse: 0 });
  await app.close();
});
