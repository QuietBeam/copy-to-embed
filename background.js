let rules = {};

// Load rules from storage
const loadRules = () =>
  browser.storage.local.get("rules").then(d => {
    rules = d.rules || {};
  }).catch(err => console.error("Failed to load rules:", err));

// Transform a URL by matching and replacing the domain using string operations.
// Avoids regex entirely to eliminate ReDoS and replacement-pattern risks.
const transformURL = (url) => {
  if (!url || typeof url !== "string") return null;
  const lowerUrl = url.toLowerCase();
  for (const [key, value] of Object.entries(rules)) {
    if (!key || !value) continue;
    const lowerKey = key.toLowerCase();
    const idx = lowerUrl.indexOf(lowerKey);
    if (idx === -1) continue;
    // Ensure the match is at the domain position (after protocol and optional www.)
    const prefix = lowerUrl.substring(0, idx);
    if (/^(https?:\/\/)?(www\.)?$/.test(prefix)) {
      return url.substring(0, idx) + value + url.substring(idx + key.length);
    }
  }
  return url;
};

// Copy text to clipboard and optionally show a notification
const copyAndNotify = (text) => {
  browser.storage.local.get("notificationsEnabled").then(d => {
    navigator.clipboard.writeText(text).then(() => {
      if (d.notificationsEnabled !== false) {
        browser.notifications.create({
          type: "basic",
          iconUrl: browser.runtime.getURL("icon.svg"),
          title: "Link Copied!",
          message: `Copied: ${text}`
        });
      }
    }).catch(err => console.error("Clipboard error:", err));
  }).catch(err => console.error("Storage error:", err));
};

// Create context menus
const createMenus = () => {
  browser.contextMenus.removeAll().then(() => {
    browser.contextMenus.create({
      id: "transform-link",
      title: "Copy embed-friendly link",
      contexts: ["link"]
    });
    browser.contextMenus.create({
      id: "transform-page",
      title: "Copy embed-friendly page URL",
      contexts: ["page"]
    });
    browser.contextMenus.create({
      id: "transform-selection",
      title: "Copy embed-friendly selected URL",
      contexts: ["selection"]
    });
  }).catch(err => console.error("Failed to create menus:", err));
};

// Set default rules only on first install
browser.runtime.onInstalled.addListener(({ reason }) => {
  if (reason === "install") {
    browser.storage.local.set({
      rules: {
        "instagram.com": "ddinstagram.com",
        "reddit.com": "vxreddit.com",
        "tiktok.com": "vxtiktok.com",
        "vm.tiktok.com": "vm.tfxktok.com",
        "x.com": "fixupx.com"
      }
    }).catch(err => console.error("Failed to set default rules:", err));
  }
});

// Handle menu clicks
browser.contextMenus.onClicked.addListener((info, tab) => {
  let url = null;

  if (info.menuItemId === "transform-link") {
    url = info.linkUrl;
  } else if (info.menuItemId === "transform-page") {
    url = tab.url;
  } else if (info.menuItemId === "transform-selection") {
    url = info.selectionText?.trim();
  }

  const transformed = transformURL(url);
  if (!transformed) return;

  copyAndNotify(transformed);
});

// Handle messages from content scripts
browser.runtime.onMessage.addListener((msg, sender) => {
  // Only accept messages from this extension's own content scripts
  if (!sender.id || sender.id !== browser.runtime.id) return;

  if (msg.action === "linkSelected" && typeof msg.url === "string") {
    const transformed = transformURL(msg.url);
    if (!transformed) return;
    copyAndNotify(transformed);
  }
});

// Reload rules and menus only when rules change
browser.storage.onChanged.addListener((changes) => {
  if (changes.rules) {
    loadRules().then(createMenus);
  }
});

// Initialize on extension load
loadRules().then(createMenus);