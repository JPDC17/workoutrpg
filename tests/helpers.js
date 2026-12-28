// Shared test helper: opens index.html in a phone-sized browser with fresh storage.
const { after } = require('node:test');
const fs = require('node:fs');
const path = require('node:path');
const { chromium, devices } = require('playwright');

const APP_FILE = path.join(__dirname, '..', 'index.html');
// Served from a fake http origin: on file:// headless Chromium often loses localStorage across a reload.
const APP_URL = 'http://app.test/index.html';
const STORAGE_KEY = 'workoutRpg';
const OLD_KEYS = { plan: 'workoutPlan', log: 'workoutLog', bodyweight: 'workoutBodyweight' };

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
// timezoneId: e.g. 'Europe/London', pins the browser's local time zone
// clock:      a time, installs Playwright's fake clock at it before the page loads
// quests:     omens and bounties depend on today's date and pay extra rewards, so they are
//             switched off unless this is true
// oldApp:     { plan, log, bodyweight } stored under the old workout app's keys (strings as given)
async function openApp({ state, rawStorage, seed, viewport, timezoneId, clock, quests = false, oldApp } = {}) {
  const stored = rawStorage !== undefined ? rawStorage : JSON.stringify({ hero: defaultHero(), ...state });
  const browser = await chromium.launch();
  browsers.push(browser);
  const context = await browser.newContext({ ...devices['iPhone 13'], ...(viewport && { viewport }), ...(timezoneId && { timezoneId }) });
  // The app must work offline (web fonts are optional), so tests never touch the network.
  // Only the app itself is served.
  await context.route(/^https?:/, route => route.request().url() === APP_URL
    ? route.fulfill({ contentType: 'text/html; charset=utf-8', body: fs.readFileSync(APP_FILE) })
    : route.abort());
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  // Write storage once, before the page script runs; a reload keeps whatever the app saved.
  const entries = [[STORAGE_KEY, stored], ...Object.entries(oldApp || {}).map(([name, value]) =>
    [OLD_KEYS[name], typeof value === 'string' ? value : JSON.stringify(value)])];
  await page.addInitScript(entries => {
    if (window.name === 'seeded') return;   // window.name survives a reload
    for (const [key, value] of entries) localStorage.setItem(key, value);
    window.name = 'seeded';
  }, entries);
  if (!quests) await page.addInitScript(() => document.addEventListener('DOMContentLoaded', () => {
    window.omenFor = () => NO_OMEN;
    window.ensureWeek = () => false;
    state.quests.bounties = [];
    renderDungeons();
  }));
  if (clock !== undefined) await page.clock.install({ time: new Date(clock) });
  await page.goto(APP_URL);
  if (seed !== undefined) await page.evaluate(n => setSeed(n), seed);
  return { browser, page, errors };
}

module.exports = { openApp };
