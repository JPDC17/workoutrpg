// Shared test helper: opens index.html in a phone-sized browser with fresh storage.
const { after } = require('node:test');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { chromium, devices } = require('playwright');

const APP_URL = pathToFileURL(path.join(__dirname, '..', 'index.html')).href;
const STORAGE_KEY = 'workoutRpg';

// A failed assertion skips the test's own browser.close(); close leftovers so the run can't hang.
const browsers = [];
after(() => Promise.all(browsers.map(b => b.close())));

function defaultHero() {
  return { name: 'Tester', archetype: 'warden', createdAt: new Date().toISOString() };
}

// state:      object written to storage; gets a default hero unless it sets `hero: null`
// rawStorage: string written to storage exactly as given
// seed:       passed to setSeed() after load
// viewport:   { width, height }, overrides the phone's size
async function openApp({ state, rawStorage, seed, viewport } = {}) {
  const stored = rawStorage !== undefined ? rawStorage : JSON.stringify({ hero: defaultHero(), ...state });
  const browser = await chromium.launch();
  browsers.push(browser);
  const context = await browser.newContext({ ...devices['iPhone 13'], ...(viewport && { viewport }) });
  // The app must work offline (web fonts are optional), so tests never touch the network.
  await context.route(/^https?:/, route => route.abort());
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  // Write storage once, before the page script runs; a reload keeps whatever the app saved.
  await page.addInitScript(([key, value]) => {
    if (window.name === 'seeded') return;   // window.name survives a reload; sessionStorage is flaky on file://
    localStorage.setItem(key, value);
    window.name = 'seeded';
  }, [STORAGE_KEY, stored]);
  await page.goto(APP_URL);
  if (seed !== undefined) await page.evaluate(n => setSeed(n), seed);
  return { browser, page, errors };
}

module.exports = { openApp };
