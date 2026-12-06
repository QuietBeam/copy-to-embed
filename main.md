# Copy to Embed

## Product Goal

Copy to Embed is a Firefox-first browser extension that copies a transformed
version of a URL to the clipboard so the result embeds better in Discord and
similar chat apps.

The extension is intentionally small:

- right-click a link and copy a transformed version of that link
- right-click page background and copy a transformed version of the current tab URL
- manage transformation rules in the toolbar popup

## Constraints

- Firefox-first release
- Manifest V2
- plain HTML, CSS, and JavaScript
- no build step
- popup-only settings UI
- code structure should stay portable enough for a future Chromium or MV3 port

`common.js` holds everything that is not browser-API-bound: the bundled rules,
hostname validation, and the transform itself. It is loaded by both the
background script and the popup, so the two can never disagree about what a
valid rule is, and it can be exercised directly by `test.js`.

## Rule Model

Rules are stored as a plain object mapping a source host to a replacement host:

```json
{ "instagram.com": "kkinstagram.com" }
```

Rule behavior:

- **matching runs against the parsed hostname, never against the raw URL string**
- matching is case-insensitive
- a rule matches a host exactly, or as a suffix on a label boundary, so
  `x.com` matches `x.com` and `mobile.x.com` but not `x.com.evil.com`
- any subdomain in front of the matched key is carried over, so `mobile.x.com`
  becomes `mobile.fixupx.com`
- rules are evaluated longest-key-first, so a specific rule (`vm.tiktok.com`)
  always beats a general one (`tiktok.com`) regardless of storage order
- hosts differing only by case, a trailing root dot, or a leading `www.` are
  normalised to the same key
- both sides of a rule must be a valid public-web hostname: two or more DNS
  labels, each 1-63 characters of letters, digits and interior hyphens, 253
  characters total
- the left side must still be a valid hostname *after* normalisation, so
  `www.com` is rejected rather than collapsing to the bare TLD `com` and
  suffix-matching every `.com` host
- a rule whose result equals the source host copies nothing
- duplicate source hosts are rejected, compared on the normalised key
- a maximum of 100 rules is enforced

Default rules are bundled in `common.js` and can be restored from the popup.

### Why hostname matching, and why the strict validator

Two things here are load-bearing and should not be relaxed:

**Matching the raw URL string is unsafe.** It lets a lookalike host such as
`x.com.evil.com`, or even a query parameter containing `x.com`, satisfy an
`x.com` rule and be rewritten into something that looks like a trusted embed
host.

**Assigning to `url.hostname` is not a validation step.** The URL parser is
permissive and lossy: it truncates `evil.com/path` to `evil.com`, percent-
decodes `%65vil.com` to `evil.com`, and accepts empty labels such as
`.evil.com`. Rules therefore have to be validated on the way *out of storage*,
not on the way into the URL object. Storage is untrusted — it can still hold
rules written by a version that accepted arbitrary strings.

## Supported URLs

- only `http://` and `https://` URLs are supported
- unsupported URLs such as `about:`, extension pages, `file:`, `mailto:`, and
  similar schemes are never transformed and never copied
- credentials and a source-specific port are stripped from the result: the
  copied link is meant to be pasted somewhere public, and
  `https://user:secret@x.com/` must not be copied out as
  `https://user:secret@fixupx.com/`

## Context Menu Actions

1. `Copy embed-friendly link` — link context only
2. `Copy embed-friendly page URL` — page-background context only

Both are filtered to `http` and `https` targets via `targetUrlPatterns` /
`documentUrlPatterns`, so they do not appear on `about:`, `view-source:`, the
built-in PDF viewer, and similar pages. For the page action, the URL of the
frame that was right-clicked wins over the top-level document URL.

## Transformation Outcomes

1. read the relevant URL
2. reject unsupported schemes
3. apply the first matching rule in longest-key-first order
4. if transformation succeeds, copy the transformed URL to the clipboard

Failure handling:

- no matching rule, unsupported URL, or a result that fails validation: do not
  copy, show a notification
- clipboard failure: do not claim success, show a notification

## Notifications

- notifications are enabled by default
- one popup toggle controls all notifications, success and error alike
- notification messages stay generic and never include the transformed URL

## Popup Behavior

The popup is settings-only. It does not read the current tab and does not
include a link-picker mode.

- rules render as a list of `From → To` rows with a `Delete` button
- `Add Rule & Save All` validates, appends, and saves in one step
- `Save All` commits every row
- `Restore Defaults` fills the form with the bundled rules but does not save;
  the popup says so until the user clicks `Save All`
- validation runs on save; nothing is written unless every row is valid, so a
  typo cannot silently drop a rule the user believes is active
- invalid rows are highlighted and a single top-level message explains why
- leading and trailing spaces are trimmed on save

## Storage Model

Storage is `browser.storage.local`, under two keys:

- `rules` — the rule object described above
- `notificationsEnabled` — boolean, defaults to true when absent

The background script caches the compiled rules in memory and refreshes the
cache on `storage.onChanged`. Defaults are written on first install, and by the
popup if it finds no `rules` key at all. Invalid entries are dropped at load
rather than triggering a full reset, so one bad rule cannot discard the rest.

## Testing

`node test.js` runs the matcher regression suite: happy-path rewrites,
lookalike hosts, non-http schemes, credential and port stripping, hostile rule
values from untrusted storage, and the validator's accept/reject set. It needs
no dependencies and is not shipped in the packaged extension.

## Packaging

Only these files belong in the `.xpi`:

```
manifest.json  common.js  background.js  popup.html  popup.js  style.css  icon.svg
```

Everything else in the repo — `test.js`, `main.md`, `README.md`, and any local
dotfiles — must be excluded. `web-ext-config.cjs` encodes this list, so
`npx web-ext lint` and `npx web-ext build` need no flags; the build lands in
`web-ext-artifacts/` (gitignored).

The manifest declares `data_collection_permissions: none`, which AMO requires
for new listings. That key needs Firefox 140 (Android 142), hence the minimum
versions.

## Default Targets

The defaults point at third-party embed proxies, which come and go. Re-check
them before each release: a lapsed domain can be re-registered and turned into
a redirector. When one is retired, change `DEFAULT_RULES` and add it to
`RETIRED_TARGETS` in `background.js`, which moves installed users off it on
update without touching rules they edited (`vxtiktok.com` → `tfxktok.com`
was the first).

## Out of Scope

- selected-text transformation
- popup-driven page link picker
- import/export
- synced storage
- separate options page
- site-specific transformation logic beyond host replacement
