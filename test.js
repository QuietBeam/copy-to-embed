/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

// Regression tests for the rule matcher. Run with: node test.js
//
// common.js is a plain script rather than a module so the extension needs no
// build step, so it is evaluated in a VM context here instead of required.
// Nothing in it touches the `browser` API, which is what keeps it testable.

const fs = require("fs");
const path = require("path");
const vm = require("vm");

// The extension's classic scripts share one global lexical scope, so popup.js
// and background.js see these names directly. A vm script does not export its
// top-level `const`s, hence the explicit hand-off appended below.
const EXPORTS = "DEFAULT_RULES, compileRules, transformURL, isValidHostname, isValidRuleHost";
const ctx = vm.createContext({ URL, console });
vm.runInContext(
  fs.readFileSync(path.join(__dirname, "common.js"), "utf8") +
  `\n;Object.assign(globalThis, { ${EXPORTS} });`,
  ctx
);
const { DEFAULT_RULES, compileRules, transformURL, isValidHostname, isValidRuleHost } = ctx;

let failures = 0;
const check = (label, actual, expected) => {
  const ok = actual === expected;
  if (!ok) {
    failures++;
    console.log(`  FAIL  ${label}\n          expected ${JSON.stringify(expected)}\n          actual   ${JSON.stringify(actual)}`);
  }
};

const defaults = compileRules(DEFAULT_RULES);
const transform = (url, rules = defaults) => transformURL(url, rules);
const withRule = (from, to) => compileRules({ [from]: to });

console.log("transform: matching hosts");
[
  ["https://x.com/u/status/1", "https://fixupx.com/u/status/1"],
  ["https://www.x.com/u/status/1", "https://fixupx.com/u/status/1"],
  ["https://X.CoM/u", "https://fixupx.com/u"],
  ["https://mobile.x.com/a", "https://mobile.fixupx.com/a"],
  ["https://x.com./a", "https://fixupx.com/a"],          // FQDN root dot
  ["https://vm.tiktok.com/ZS1/", "https://vm.tfxktok.com/ZS1/"],
  ["https://tiktok.com/@u/video/1", "https://tfxktok.com/@u/video/1"],
  ["https://www.tiktok.com/@u/video/1", "https://tfxktok.com/@u/video/1"],
  ["https://www.reddit.com/r/a/comments/1/t/", "https://vxreddit.com/r/a/comments/1/t/"],
  ["https://x.com/a?utm=1#frag", "https://fixupx.com/a?utm=1#frag"],
].forEach(([input, expected]) => check(input, transform(input), expected));

// The specific rule has to beat the general one whatever order storage used.
check("vm.tiktok.com beats tiktok.com",
  transform("https://vm.tiktok.com/x", compileRules({ "tiktok.com": "tfxktok.com", "vm.tiktok.com": "vm.tfxktok.com" })),
  "https://vm.tfxktok.com/x");

console.log("transform: lookalike hosts must not match");
[
  "https://x.com.evil.com/",
  "https://evil.com/x.com",
  "https://evil.com/?next=https://x.com/",
  "https://notx.com/",
  "https://xx.com/",
  "https://x.co/",
  "https://\u0445.com/",                                  // Cyrillic homograph
  "https://xn--80a.com/",
].forEach(input => check(input, transform(input), null));

console.log("transform: non-http schemes must not match");
[
  "javascript:alert(1)//x.com",
  "data:text/html,<b>x.com</b>",
  "file:///C:/x.com",
  "ftp://x.com/",
  "about:blank",
  "moz-extension://abc/x.com",
  null,
  undefined,
].forEach(input => check(String(input), transform(input), null));

console.log("transform: credentials and port are dropped");
check("userinfo stripped", transform("https://user:hunter2@x.com/a"), "https://fixupx.com/a");
check("username stripped", transform("https://token@x.com/a"), "https://fixupx.com/a");
check("port stripped", transform("https://x.com:8443/a"), "https://fixupx.com/a");
check("http preserved", transform("http://x.com/a"), "http://fixupx.com/a");

console.log("transform: hostile rule values from untrusted storage");
// url.hostname is not a filter: it truncates at "/", "?", "#" and "\", and
// percent-decodes. compileRules has to reject these before they get there.
[
  "evil.com/path", "evil.com?q=1", "evil.com#f", "evil.com\\x", "%65vil.com",
  ".evil.com", "evil..com", "evil.com.", "evil.com@real.com", "evil.com:8080",
  "ev il.com", "[::1]", "localhost", "", "evil_com.com",
].forEach(to => {
  check(`to=${JSON.stringify(to)} rejected at compile`, withRule("a.com", to).length, 0);
  check(`to=${JSON.stringify(to)} no transform`, transform("https://a.com/p", withRule("a.com", to)), null);
});

// "www.com" is a real hostname but normalises to the bare TLD "com", which
// would suffix-match every .com host. It must never become a rule key.
check("www.com rejected as a rule key", withRule("www.com", "evil.com").length, 0);
check("www.com cannot wildcard .com", transform("https://x.com/p", withRule("www.com", "evil.com")), null);
check("bare TLD rejected", withRule("com", "evil.com").length, 0);

console.log("transform: identity and no-op rules copy nothing");
check("identity rule", transform("https://a.com/p", withRule("a.com", "a.com")), null);
check("identity via www", transform("https://www.a.com/p", withRule("www.a.com", "a.com")), null);
check("no rules at all", transform("https://x.com/p", []), null);
check("overlong result rejected",
  transform(`https://${"a".repeat(60)}.${"b".repeat(60)}.${"c".repeat(60)}.a.com/p`,
    withRule("a.com", `${"d".repeat(60)}.${"e".repeat(60)}.com`)), null);

console.log("validation");
[
  ["x.com", true], ["mobile.fixupx.com", true], ["xn--e1a.com", true],
  ["A.COM", true], ["127.0.0.1", true], ["a-b.com", true],
  ["a..b", false], ["a.-b", false], ["a-.com", false], ["-a.com", false],
  ["localhost", false], ["0", false], ["a_b.com", false], ["a b.com", false],
  ["x.com/p", false], ["", false], ["a.com.", false], ["..", false],
  ["a".repeat(64) + ".com", false], [("a".repeat(60) + ".").repeat(5) + "com", false],
].forEach(([value, expected]) => check(`isValidHostname(${JSON.stringify(value).slice(0, 24)})`, isValidHostname(value), expected));

[["x.com", true], ["www.x.com", true], ["www.com", false], ["com", false]]
  .forEach(([value, expected]) => check(`isValidRuleHost(${value})`, isValidRuleHost(value), expected));

console.log("compileRules");
check("drops junk, keeps good", compileRules({ "x.com": "fixupx.com", "bad": "", "!!": "a.com" }).length, 1);
check("non-object storage", compileRules("garbage").length, 0);
check("null storage", compileRules(null).length, 0);
check("caps at MAX_RULES", compileRules(
  Object.fromEntries(Array.from({ length: 150 }, (_, i) => [`s${i}.com`, "a.com"]))).length, 100);
check("longest key first", compileRules({ "a.com": "z.com", "sub.a.com": "y.com" })[0][0], "sub.a.com");

// background.js, run against a stub `browser` so its wiring and the update
// migration actually execute rather than only being linted.
const runBackground = async (stored) => {
  const store = JSON.parse(JSON.stringify(stored));
  const listeners = {};
  const on = (name) => ({ addListener: fn => (listeners[name] = fn) });
  const menus = [];
  const copied = [];
  const browser = {
    storage: {
      local: {
        get: async (keys) => {
          const out = {};
          for (const k of [].concat(keys)) if (k in store) out[k] = JSON.parse(JSON.stringify(store[k]));
          return out;
        },
        set: async (obj) => Object.assign(store, JSON.parse(JSON.stringify(obj))),
      },
      onChanged: on("storage"),
    },
    contextMenus: { removeAll: async () => {}, create: m => menus.push(m.id), onClicked: on("click") },
    runtime: { onInstalled: on("installed"), getURL: p => p },
    notifications: { create: async () => {} },
  };
  const navigator = { clipboard: { writeText: async t => copied.push(t) } };
  const bg = vm.createContext({ URL, console, browser, navigator, Promise });
  vm.runInContext(fs.readFileSync(path.join(__dirname, "common.js"), "utf8") + "\n" +
    fs.readFileSync(path.join(__dirname, "background.js"), "utf8"), bg);
  const tick = () => new Promise(r => setTimeout(r, 0));
  await tick();
  return { store, listeners, menus, copied, tick };
};

(async () => {
  console.log("background: wiring and migration");
  let bg = await runBackground({});
  check("both menus created", bg.menus.join(","), "transform-link,transform-page");
  bg.listeners.installed({ reason: "install" });
  await bg.tick();
  check("install writes defaults", bg.store.rules["tiktok.com"], "tfxktok.com");

  bg = await runBackground({ rules: { "tiktok.com": "vxtiktok.com", "x.com": "fixupx.com" } });
  bg.listeners.installed({ reason: "update" });
  await bg.tick(); await bg.tick();
  check("update migrates retired target", bg.store.rules["tiktok.com"], "tfxktok.com");
  check("update keeps other rules", bg.store.rules["x.com"], "fixupx.com");

  bg = await runBackground({ rules: { "tiktok.com": "mytiktok.com" } });
  bg.listeners.installed({ reason: "update" });
  await bg.tick(); await bg.tick();
  check("update leaves user-edited rule", bg.store.rules["tiktok.com"], "mytiktok.com");

  bg = await runBackground({ rules: { "x.com": "fixupx.com" } });
  await bg.listeners.click({ menuItemId: "transform-link", linkUrl: "https://x.com/a/status/1" });
  check("link click copies transform", bg.copied[0], "https://fixupx.com/a/status/1");
  await bg.listeners.click({ menuItemId: "transform-page", pageUrl: "https://example.com/" });
  check("unmatched page copies nothing", bg.copied.length, 1);

  console.log(failures ? `\n${failures} failing check(s)` : "\nAll checks passed.");
  process.exit(failures ? 1 : 0);
})();
