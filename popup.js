const rulesForm = document.getElementById("rulesForm");
const newSiteInput = document.getElementById("newSite");
const newReplaceInput = document.getElementById("newReplace");
const statusEl = document.getElementById("status");
const restoreStatus = document.getElementById("restore-status");

const MAX_RULE_LENGTH = 253; // max DNS hostname length
const MAX_RULES = 100;

const defaultRules = {
  "instagram.com": "ddinstagram.com",
  "reddit.com": "vxreddit.com",
  "tiktok.com": "vxtiktok.com",
  "vm.tiktok.com": "vm.tfxktok.com",
  "x.com": "fixupx.com",
};

// Validate that a value looks like a hostname (basic check)
const isValidHostname = (value) => {
  if (!value || value.length > MAX_RULE_LENGTH) return false;
  // Allow alphanumeric characters, hyphens, and dots; must not start/end with dot or hyphen
  return /^[a-zA-Z0-9]([a-zA-Z0-9.-]*[a-zA-Z0-9])?$/.test(value);
};

const showStatus = (msg, timeout = 2000) => {
  statusEl.textContent = msg;
  setTimeout(() => (statusEl.textContent = ""), timeout);
};

const createRuleElement = (site, replace) => {
  const el = document.createElement("div");
  el.className = "rule-container";

  const siteInput = document.createElement("input");
  siteInput.type = "text";
  siteInput.className = "site";
  siteInput.value = site;
  siteInput.setAttribute("maxlength", MAX_RULE_LENGTH);

  const arrow = document.createTextNode(" → ");

  const replaceInput = document.createElement("input");
  replaceInput.type = "text";
  replaceInput.className = "replace";
  replaceInput.value = replace;
  replaceInput.setAttribute("maxlength", MAX_RULE_LENGTH);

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
    renderRules(data.rules || defaultRules);
    document.getElementById("notificationsEnabled").checked = data.notificationsEnabled !== false;
  }).catch(err => console.error("Failed to load settings:", err));
};

const saveSettings = () => {
  const rules = {};
  let hasInvalid = false;
  const containers = rulesForm.querySelectorAll(".rule-container");

  if (containers.length > MAX_RULES) {
    showStatus(`Too many rules (max ${MAX_RULES}).`, 3000);
    return;
  }

  containers.forEach(c => {
    const site = c.querySelector(".site").value.trim();
    const replace = c.querySelector(".replace").value.trim();
    if (!site || !replace) return;
    if (!isValidHostname(site) || !isValidHostname(replace)) {
      hasInvalid = true;
      return;
    }
    // Case-insensitive duplicate check
    const duplicate = Object.keys(rules).some(
      existing => existing.toLowerCase() === site.toLowerCase()
    );
    if (duplicate) {
      hasInvalid = true;
      return;
    }
    rules[site] = replace;
  });

  if (hasInvalid) {
    showStatus("Some rules have invalid or duplicate hostnames and were skipped.", 3000);
  }

  browser.storage.local.set({
    rules,
    notificationsEnabled: document.getElementById("notificationsEnabled").checked
  }).then(() => {
    restoreStatus.textContent = "";
    statusEl.textContent = "Settings saved!";
    setTimeout(() => (statusEl.textContent = ""), 2000);
  }).catch(err => console.error("Failed to save settings:", err));
};

document.getElementById("selectLinkBtn").addEventListener("click", async () => {
  try {
    const { rules: storedRules } = await browser.storage.local.get("rules");
    const rules = storedRules || defaultRules;

    const [tab] = await browser.tabs.query({ active: true, currentWindow: true });
    if (!tab) return;

    let hostname;
    try {
      hostname = new URL(tab.url).hostname.toLowerCase();
    } catch {
      return showStatus("Cannot access the page URL.", 2000);
    }

    const matches = Object.keys(rules).some(ruleHost => {
      const rule = ruleHost.toLowerCase();
      return hostname === rule || hostname.endsWith("." + rule);
    });

    if (!matches) return showStatus("This page's host isn't covered by any rule.", 2500);

    try {
      await browser.tabs.sendMessage(tab.id, { action: "startSelectLink", rules });
    } catch {
      try {
        await browser.tabs.executeScript(tab.id, { file: "selectLink.js" });
        await browser.tabs.sendMessage(tab.id, { action: "startSelectLink", rules });
      } catch (err) {
        console.error("Failed to activate selector:", err);
        showStatus("Cannot activate selector on this page.");
      }
    }
  } catch (err) {
    console.error(err);
    showStatus("Unexpected error: " + (err.message || err));
  }
});


document.getElementById("addRule").addEventListener("click", () => {
  const site = newSiteInput.value.trim();
  const replace = newReplaceInput.value.trim();

  if (!site || !replace) {
    showStatus("Both fields are required.", 2000);
    return;
  }
  if (!isValidHostname(site) || !isValidHostname(replace)) {
    showStatus("Invalid hostname format.", 2500);
    return;
  }

  // Check for duplicate
  const existing = rulesForm.querySelectorAll(".site");
  for (const input of existing) {
    if (input.value.trim().toLowerCase() === site.toLowerCase()) {
      showStatus("A rule for this site already exists.", 2500);
      return;
    }
  }

  if (rulesForm.querySelectorAll(".rule-container").length >= MAX_RULES) {
    showStatus(`Maximum of ${MAX_RULES} rules reached.`, 3000);
    return;
  }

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
  renderRules(defaultRules);
  restoreStatus.textContent = "You need to click Save All to apply the reset to default settings";
});

loadSettings();

// Set maxlength on "add new rule" inputs from the single constant
newSiteInput.setAttribute("maxlength", MAX_RULE_LENGTH);
newReplaceInput.setAttribute("maxlength", MAX_RULE_LENGTH);