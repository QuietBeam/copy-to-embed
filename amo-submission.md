# AMO submission notes (not shipped)

Upload: `web-ext-artifacts/copy_to_embed-1.4.zip` (rebuild with `npx web-ext build --overwrite-dest`).

## Before uploading

- **Add-on ID.** The manifest now pins `click-to-embed@quietbeam`. Earlier versions
  (1.1–1.3) had no ID, so if any were signed on AMO they got an auto-assigned
  one. If an entry already exists in the Developer Hub, put *its* ID in
  `manifest.json` and upload as a new version of that entry, or existing users
  are stranded on a separate add-on. The version must also be higher than any
  version already uploaded there.
- **Platforms.** Tick Firefox only, not Android. Android has no context menus,
  so the extension does nothing there.
- **Source code.** Not needed. Nothing is minified, bundled or generated.

## Notes to reviewer (paste into "Notes for reviewers")

> Copy to Embed rewrites the hostname of a link (or of the current page) using
> user-editable rules, and copies the result to the clipboard so it embeds
> better in Discord or Telegram. Example: x.com → fixupx.com.
>
> - No network requests, no remote code, no analytics, and no data collected
>   (data_collection_permissions: none).
> - Permissions: contextMenus for the two right-click items; clipboardWrite to
>   copy the result; storage for the rules and the notification toggle in
>   storage.local; notifications for the optional "copied" or "no rule"
>   messages, which never contain the URL.
> - No host permissions, and no content scripts. The link URL comes from the
>   contextMenus click info.
> - Rules match the parsed hostname only, on a label boundary. Both sides are
>   validated as DNS hostnames, both on input and when read back from storage.
>   Credentials and port are stripped from the copied URL.
> - The default rules point at third-party embed-proxy sites (fixupx.com,
>   tfxktok.com, kkinstagram.com, vxreddit.com). The extension never contacts
>   them. It only writes the rewritten URL to the clipboard.
> - Tests for the rule matcher and the background script: `node test.js` in the
>   repository (https://github.com/QuietBeam/click-to-embed).

(Commit and push before uploading so this line is true. `common.js` and
`test.js` are not on GitHub yet.)

## Listing

**Summary** (max 250 chars):
Right-click a link or page to copy an embed-friendly version for Discord, Telegram and other chats: X/Twitter, TikTok, Instagram and Reddit links built in, plus your own custom rules.

**Description:**
Links from X, TikTok, Instagram and Reddit often show up as a bare URL in chat
apps, with no preview. Copy to Embed swaps the site for an embed-fixing mirror,
so the preview works.

- Right-click a link and choose "Copy embed-friendly link".
- Right-click a page and choose "Copy embed-friendly page URL".
- Add, edit or remove rules in the toolbar popup.
- Nothing is collected and nothing is sent anywhere. The extension only writes
  to your clipboard.

**Categories:** Social & Communication. Optionally also Photos, Music & Videos.
**License:** your choice. `license.md` is a copy of AMO's license list, not an
actual license, and the repo has no LICENSE file. MIT or MPL 2.0 is the usual
pick for a small add-on. Whichever you pick, add a matching LICENSE file to
the repo.
**Privacy policy:** none needed (no data collected).
