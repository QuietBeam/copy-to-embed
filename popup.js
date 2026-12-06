/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

const rulesForm = document.getElementById("rulesForm");
const newSiteInput = document.getElementById("newSite");
const newReplaceInput = document.getElementById("newReplace");
const statusEl = document.getElementById("status");
const restoreStatus = document.getElementById("restore-status");

const HOSTNAME_HINT = "Both values must be hostnames, e.g. x.com";

newSiteInput.maxLength = MAX_HOSTNAME;
newReplaceInput.maxLength = MAX_HOSTNAME;

let statusTimer;
const showStatus = (msg, isError = false) => {
  clearTimeout(statusTimer);
  statusEl.textContent = msg;
  statusEl.classList.toggle("error", isError);
  statusTimer = setTimeout(() => (statusEl.textContent = ""), isError ? 4000 : 2000);
};

const createRuleElement = (site, replace) => {
  const el = document.createElement("div");
  el.className = "rule-container";

  const siteInput = document.createElement("input");
  siteInput.type = "text";
  siteInput.className = "site";
  siteInput.maxLength = MAX_HOSTNAME;
  siteInput.value = site;

  const arrow = document.createTextNode(" → ");

  const replaceInput = document.createElement("input");
  replaceInput.type = "text";
  replaceInput.className = "replace";
  replaceInput.maxLength = MAX_HOSTNAME;
  replaceInput.value = replace;

  const deleteBtn = document.createElement("button");
  deleteBtn.className = "deleteRule";
  deleteBtn.textContent = "Delete";
  deleteBtn.addEventListener("click", () => el.remove());

  el.appendChild(siteInput);
  el.appendChild(arrow);
  el.appendChild(replaceInput);
  el.appendChild(deleteBtn);

  return el;
};

const renderRules = (rules) => {
  rulesForm.innerHTML = "";
  Object.entries(rules).forEach(([site, replace]) =>
    rulesForm.appendChild(createRuleElement(site, replace))
  );
};

const loadSettings = () => {
  browser.storage.local.get(["rules", "notificationsEnabled"]).then(data => {
    // No rules in storage means the background script is running with none, so
    // write the defaults rather than only displaying them.
    if (!data.rules) browser.storage.local.set({ rules: DEFAULT_RULES });
    renderRules(data.rules || DEFAULT_RULES);
    document.getElementById("notificationsEnabled").checked = data.notificationsEnabled !== false;
  }).catch(err => console.error("Failed to load settings:", err));
};

// Nothing is saved unless every row is valid, so a typo can't silently drop a
// rule the user believes is active. Duplicates are compared on the normalised
// host, because "x.com" and "www.x.com" collapse to the same matching key and
// one would silently shadow the other.
const saveSettings = () => {
  const containers = [...rulesForm.querySelectorAll(".rule-container")];
  if (containers.length > MAX_RULES) {
    return showStatus(`Too many rules (max ${MAX_RULES}).`, true);
  }

  const rules = {};
  const seen = new Set();
  let invalid = 0;

  containers.forEach(c => {
    const siteEl = c.querySelector(".site");
    const replaceEl = c.querySelector(".replace");
    const site = siteEl.value.trim();
    const replace = replaceEl.value.trim();

    const key = normalizeHost(site);
    const siteBad = !isValidRuleHost(site) || seen.has(key);
    const replaceBad = !isValidHostname(replace);
    siteEl.classList.toggle("invalid", siteBad);
    replaceEl.classList.toggle("invalid", replaceBad);

    if (siteBad || replaceBad) {
      invalid++;
      return;
    }
    seen.add(key);
    rules[site] = replace;
  });

  if (invalid) {
    return showStatus(
      `${invalid} rule${invalid > 1 ? "s" : ""} highlighted: both sides must be a hostname like x.com, and sites can't repeat.`,
      true
    );
  }

  browser.storage.local.set({
    rules,
    notificationsEnabled: document.getElementById("notificationsEnabled").checked
  }).then(() => {
    restoreStatus.textContent = "";
    showStatus("Settings saved!");
  }).catch(err => {
    console.error("Failed to save settings:", err);
    showStatus("Could not save settings.", true);
  });
};

document.getElementById("addRule").addEventListener("click", () => {
  const site = newSiteInput.value.trim();
  const replace = newReplaceInput.value.trim();

  if (!site || !replace) return showStatus("Both fields are required.", true);
  if (!isValidRuleHost(site) || !isValidHostname(replace)) {
    return showStatus(HOSTNAME_HINT, true);
  }
  if (rulesForm.querySelectorAll(".rule-container").length >= MAX_RULES) {
    return showStatus(`Maximum of ${MAX_RULES} rules reached.`, true);
  }
  const key = normalizeHost(site);
  const exists = [...rulesForm.querySelectorAll(".site")]
    .some(i => normalizeHost(i.value.trim()) === key);
  if (exists) return showStatus("A rule for this site already exists.", true);

  rulesForm.appendChild(createRuleElement(site, replace));
  saveSettings();
  newSiteInput.value = "";
  newReplaceInput.value = "";
});

document.getElementById("clearNewRule").addEventListener("click", () => {
  newSiteInput.value = "";
  newReplaceInput.value = "";
});

document.getElementById("save").addEventListener("click", saveSettings);

document.getElementById("restoreDefaults").addEventListener("click", () => {
  renderRules(DEFAULT_RULES);
  restoreStatus.textContent = "You need to click Save All to apply the reset to default settings";
});

loadSettings();
