/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

// Shared by the background script and the popup so that the bundled rules,
// hostname validation, and the transform itself can never drift apart.
// Nothing here touches the `browser` API, so it is directly testable (test.js).

const MAX_RULES = 100;
const MAX_HOSTNAME = 253;
const MAX_LABEL = 63;

// The bundled rules, used both for first install and for "Restore Defaults".
const DEFAULT_RULES = {
  "vm.tiktok.com": "vm.tfxktok.com",
  "tiktok.com": "tfxktok.com",
  "instagram.com": "kkinstagram.com",
  "reddit.com": "vxreddit.com",
  "x.com": "fixupx.com"
};

const LABEL = /^[a-z0-9](?:[a-z0-9-]*[a-z0-9])?$/i;

// A public-web hostname: two or more DNS labels, each 1-63 characters of
// letters, digits and interior hyphens. Unicode is rejected, so a homograph
// lookalike cannot be typed straight in; explicit punycode ("xn--...") works.
//
// This is deliberately stricter than the URL parser, because assigning to
// `url.hostname` is NOT a safe filter. It silently truncates "evil.com/path"
// to "evil.com", percent-decodes "%65vil.com" to "evil.com", and accepts
// empty labels such as ".evil.com". Validation has to happen here instead.
const isValidHostname = (value) => {
  if (typeof value !== "string" || !value || value.length > MAX_HOSTNAME) return false;
  const labels = value.split(".");
  return labels.length >= 2 &&
    labels.every(label => label.length <= MAX_LABEL && LABEL.test(label));
};

// Hosts that differ only by case, a trailing root dot, or a leading "www."
// are the same site as far as a rule is concerned.
const normalizeHost = (host) =>
  host.toLowerCase().replace(/\.$/, "").replace(/^www\./, "");

// The left side of a rule has to survive normalisation as a real hostname.
// "www.com" is a valid hostname but normalises to the bare TLD "com", which
// would then suffix-match every .com host in existence. A rule must never be
// able to turn into a wildcard by accident.
const isValidRuleHost = (value) =>
  isValidHostname(value) && isValidHostname(normalizeHost(value));

// Turn the stored rule object into the matching order used at click time.
//
// Storage is not trusted: it may hold rules written by an older version that
// accepted arbitrary strings, so every entry is re-validated here rather than
// at the point of use. Keys are normalised once, up front, so the hot path
// does no string work per rule.
//
// Sorting longest-key-first makes the most specific rule win regardless of
// insertion order: if two keys both suffix-match a host, the longer one is
// necessarily the more specific of the two.
const compileRules = (stored) =>
  Object.entries(stored || {})
    .map(([from, to]) => [normalizeHost(String(from)), String(to).toLowerCase()])
    .filter(([key, to]) => isValidRuleHost(key) && isValidHostname(to))
    .sort((a, b) => b[0].length - a[0].length)
    .slice(0, MAX_RULES);

// Rules match against the parsed hostname, never against the raw URL string.
// Matching the raw string lets a lookalike host such as "x.com.evil.com"
// satisfy an "x.com" rule and get rewritten into something that looks like a
// trusted embed host.
//
// `rules` must already have been through compileRules().
const transformURL = (raw, rules) => {
  let url;
  try {
    url = new URL(raw);
  } catch {
    return null;
  }
  if (url.protocol !== "http:" && url.protocol !== "https:") return null;

  const host = normalizeHost(url.hostname);

  for (const [key, to] of rules) {
    if (host !== key && !host.endsWith("." + key)) continue;

    // Any subdomain in front of the matched key is carried over, so
    // "mobile.x.com" becomes "mobile.fixupx.com".
    const nextHost = host.slice(0, host.length - key.length) + to;

    // A rule that maps a host to itself is a no-op, and a host that fails
    // validation is not worth putting on the clipboard. Both mean "no result"
    // rather than "copy something questionable".
    if (nextHost === host || !isValidHostname(nextHost)) return null;

    url.hostname = nextHost;
    // Credentials and a source-specific port must not ride along to a
    // different host. This link exists to be pasted somewhere public, and
    // "https://user:secret@x.com/" would otherwise be copied out as
    // "https://user:secret@fixupx.com/", handing the secret to a third party.
    url.username = "";
    url.password = "";
    url.port = "";
    return url.href;
  }
  return null;
};
