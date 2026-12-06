/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

// Cached settings. Storage stays the source of truth; this is just a read
// cache, refreshed whenever storage changes. The rule model, validation and
// transform all live in common.js.
let rules = [];
let notificationsEnabled = true;

const loadSettings = () =>
  browser.storage.local.get(["rules", "notificationsEnabled"]).then(data => {
    rules = compileRules(data.rules);
    notificationsEnabled = data.notificationsEnabled !== false;
  }).catch(err => console.error("Failed to load settings:", err));

const notify = (message) => {
  if (!notificationsEnabled) return;
  browser.notifications.create({
    type: "basic",
    iconUrl: browser.runtime.getURL("icon.svg"),
    title: "Copy to Embed",
    message
  }).catch(err => console.error("Notification error:", err));
};

// The URL patterns keep the menu items off pages the extension can never act
// on: about:, view-source:, file:, the built-in PDF viewer, and so on.
const createMenus = () =>
  browser.contextMenus.removeAll().then(() => {
    browser.contextMenus.create({
      id: "transform-link",
      title: "Copy embed-friendly link",
      contexts: ["link"],
      targetUrlPatterns: ["http://*/*", "https://*/*"]
    });
    browser.contextMenus.create({
      id: "transform-page",
      title: "Copy embed-friendly page URL",
      contexts: ["page"],
      documentUrlPatterns: ["http://*/*", "https://*/*"]
    });
  }).catch(err => console.error("Failed to create menus:", err));

// Bundled targets that have since shut down. On update, a stored rule still
// pointing at one is moved to its replacement; a rule the user changed to
// anything else is left alone.
const RETIRED_TARGETS = {
  "tiktok.com": { from: "vxtiktok.com", to: "tfxktok.com" }
};

const migrateRules = () =>
  browser.storage.local.get("rules").then(({ rules }) => {
    if (!rules || typeof rules !== "object") return;
    let changed = false;
    for (const [site, { from, to }] of Object.entries(RETIRED_TARGETS)) {
      if (rules[site] === from) {
        rules[site] = to;
        changed = true;
      }
    }
    if (changed) return browser.storage.local.set({ rules });
  });

// Set default rules only on first install; migrate retired targets on update.
browser.runtime.onInstalled.addListener(({ reason }) => {
  const work =
    reason === "install" ? browser.storage.local.set({ rules: DEFAULT_RULES }) :
    reason === "update" ? migrateRules() :
    Promise.resolve();
  work.catch(err => console.error("Failed to initialise rules:", err));
});

browser.contextMenus.onClicked.addListener(async (info) => {
  // For the page action, frameUrl is the URL of the frame that was actually
  // right-clicked, which is what the user is pointing at; pageUrl is the
  // fallback for a top-level document.
  const raw =
    info.menuItemId === "transform-link" ? info.linkUrl :
    info.menuItemId === "transform-page" ? (info.frameUrl || info.pageUrl) :
    null;

  const transformed = transformURL(raw, rules);
  if (!transformed) return notify("No matching rule for this link.");

  try {
    await navigator.clipboard.writeText(transformed);
    notify("Embed link copied.");
  } catch (err) {
    console.error("Clipboard error:", err);
    notify("Copy failed.");
  }
});

// The menus are static, so only the cached settings need refreshing.
browser.storage.onChanged.addListener((changes, area) => {
  if (area === "local" && (changes.rules || changes.notificationsEnabled)) {
    loadSettings();
  }
});

loadSettings().then(createMenus);
