# Social Media Signature Tool

A free browser extension that adds a short signature when you post, comment, or reply. You write the signature once. The extension adds it at the end when you send the post. Version 1.1.1.

It is free to use. Nothing is collected. Your signature stays in the browser.

## Contents

1. [What it does](#what-it-does)
2. [Download](#download)
3. [Unzip the file](#unzip-the-file)
4. [Install in Chrome, Edge, Brave, Opera, or Vivaldi](#install-in-chrome-edge-brave-opera-or-vivaldi)
5. [Install in Firefox](#install-in-firefox)
6. [Set it up](#set-it-up)
7. [Use it](#use-it)
8. [Update to a new version](#update-to-a-new-version)
9. [If something looks wrong](#if-something-looks-wrong)
10. [Uninstall](#uninstall)
11. [Privacy](#privacy)
12. [Credit](#credit)
13. [License](#license)

## What it does

You type a post the way you already do. When you press the site’s Post, Reply, or Comment button, the extension adds your signature at the end, if it is not already there. Opening the writing box leaves the text alone. The signature is added at send time.

It runs on these sites:

- **X** (x.com and twitter.com) — posts and replies. Standard posts are about 280 characters, and links count as 23. Direct messages, chats, and Grok conversations are left alone. The extension never signs a DM or a chat message.
- **Nextdoor** — posts and comments. Neighbor posts are about 8,192 characters.
- **Pickax** — posts, replies, and article editors on pickax.com and pickax.app.

Chats and direct messages are skipped. On any other website, nothing is added unless you add that site yourself in the options (see [Add a site](#add-a-site)).

## Download

Pick the zip that matches your browser. Both files are on the [v1.1.1 release](https://github.com/venuspcs/social-media-signature/releases/tag/v1.1.1).

| Browser | File |
| --- | --- |
| Chrome, Edge, Brave, Opera, Vivaldi | [social-signature-chromium-1.1.1.zip](https://github.com/venuspcs/social-media-signature/releases/download/v1.1.1/social-signature-chromium-1.1.1.zip) |
| Firefox | [social-signature-firefox-1.1.1.zip](https://github.com/venuspcs/social-media-signature/releases/download/v1.1.1/social-signature-firefox-1.1.1.zip) |

Use the Chromium zip for every browser in the first row. Use the Firefox zip only in Firefox. The two packages are the same tool, with the small differences each browser requires.

## Unzip the file

The browser loads the extension from a normal folder on your computer. Keep that folder. If you delete it, or move it after installing, the extension stops working.

A reliable place is your Documents folder, in a folder named `social-signature`.

1. **Windows.** Find the downloaded zip. Right-click it and choose **Extract All**. When Windows asks where to put the files, choose `Documents\social-signature` (create that folder if it asks). When it finishes, open the folder and confirm you can see a file named `manifest.json`.
2. **Mac.** Double-click the zip. The Mac creates a folder next to the zip. Move that folder into Documents and name it `social-signature` if you want it easy to find. Open it and confirm `manifest.json` is inside.
3. **Linux.** Right-click the zip and choose **Extract Here**, or open a terminal in the folder that contains the zip and run `unzip social-signature-chromium-1.1.1.zip -d ~/Documents/social-signature` (use the Firefox filename if that is the file you downloaded). Open the new folder and confirm `manifest.json` is inside.

The folder you will point the browser at is the one that contains `manifest.json` directly, along with `popup.html` and `content.js`. If you see only another zip or a single inner folder, open that inner folder until `manifest.json` is in front of you.

Leave this folder where it is. Chrome, Edge, Brave, Opera, and Vivaldi keep using it from that spot.

## Install in Chrome, Edge, Brave, Opera, or Vivaldi

These steps use the Chromium zip from the table above. A store listing is not available yet, so you load the folder yourself. You only do this once.

1. Open the extensions page for your browser:
   - Chrome: paste `chrome://extensions` into the address bar and press Enter.
   - Edge: `edge://extensions`
   - Brave: `brave://extensions`
   - Opera: `opera://extensions`
   - Vivaldi: `vivaldi://extensions`
2. Turn on **Developer mode**. The switch is usually in the top-right corner of that page.
3. Click **Load unpacked**.
4. In the file window, open the folder you unzipped (for example `Documents/social-signature`) and select that folder. Choose the folder that contains `manifest.json`, not the zip file and not a parent folder that only contains the zip.
5. The card **Social Media Signature Tool** appears on the extensions page.
6. Pin the icon so you can reach it later. Click the puzzle-piece icon on the toolbar. Find **Social Media Signature Tool** and click the pin.

Then go to [Set it up](#set-it-up). Afterward, hard-refresh any social site tabs that were already open (see [Use it](#use-it)).

## Install in Firefox

A listing on [addons.mozilla.org](https://addons.mozilla.org/) is being prepared. Until that is approved, Firefox can run a temporary copy. Firefox 140 or newer is required.

1. Download [social-signature-firefox-1.1.1.zip](https://github.com/venuspcs/social-media-signature/releases/download/v1.1.1/social-signature-firefox-1.1.1.zip) and unzip it using the steps above. Remember which folder holds `manifest.json`.
2. Paste `about:debugging#/runtime/this-firefox` into the address bar and press Enter.
3. Click **Load Temporary Add-on**.
4. Open the unzipped Firefox folder and select the file `manifest.json`.
5. **Social Media Signature Tool** shows up under Temporary Extensions. Pin it from the puzzle-piece menu if you want the button on the toolbar.

Temporary add-ons are removed when Firefox restarts. After a restart, repeat steps 2–4. You do not need to unzip again if the folder is still there. Your signature is still saved in Firefox.

Chrome settings and Firefox settings are separate. Signing in to Chrome does not fill in the Firefox copy.

## Set it up

Click the toolbar icon to open the small popup. That window is enough to turn the tool on, pick sites, and type a signature. Click **Options** in the popup for the full page, where every setting lives.

Changes save on their own. The options page says **Saved** at the bottom when a change sticks. The signature can be up to 1,500 characters. If a save fails, shorten the signature and try again.

If you are signed in to the same Chrome profile on another computer, and Chrome sync is on, these settings copy to that computer. Edge, Brave, Opera, Vivaldi, and Firefox each keep their own copy. They do not share the Chrome copy.

### Popup

The popup has three controls:

- **Extension on.** The master switch. While it is checked, checked sites below get the signature when you send. While it is unchecked, nothing is added anywhere.
- **Sites.** A checkbox for X, Nextdoor, and Pickax, plus any extra sites you add later. Only checked sites are signed. Unchecked sites post exactly what you type. The line under the title tells you about the tab you opened the popup from: active on this site, turned off, or not a selected site.
- **Signature.** The text added at the end. The box starts empty. Until you write something, a note says the signature will be appended the next time you post on a checked site.

### Extension on

On the options page this is the same master switch. The hint under it says checked sites are the only places a signature is added. Turn this off when you want a break without uninstalling.

### Sites

Each built-in row shows the site name, a one-line description, and a note about length:

- **X** — posts and replies on x.com and twitter.com. Standard accounts allow 280 characters. Links count as 23. Longer Premium posts still get the signature when the length rule is set to warn.
- **Nextdoor** — posts and comments on nextdoor.com. Neighbor posts are limited to about 8,192 characters.
- **Pickax** — posts, replies, and article editors on pickax.com. The options page notes that no character cap is enforced for Pickax yet. An inline reply box on Pickax is treated as about 1,000 characters.

**Select all** checks every site, including extra sites. **Clear all** unchecks every site.

Uncheck a site to post there with your text only.

### Override for this site

Each site row has a twist-down labeled **Override for this site**. Open it when one site should differ from the rest.

- The text box is that site’s own signature. The placeholder says **Leave blank to use the main signature**. Leave it blank to keep using the main signature. Type here only when this site should get different words.
- The menu under the box chooses which posts on this site get a signature:
  - **Use the global posts / replies choice** — follow the [Which posts](#which-posts) setting. This is the starting choice.
  - **Posts, comments, and replies**
  - **Skip replies and comments**
  - **Replies and comments only**

### Signature

**Text added to the end of the post** is the main signature. A name, a short sign-off, or a link is enough. Links stay as plain text so the site can turn them into links. The same text is what the popup edits.

**Separator** is what sits between your words and the signature:

- **Blank line** — an empty line between the post and the signature. This is the starting choice.
- **Em dash ( — )** — a space, an em dash, and a space, on the same line as the end of the post.
- **Single new line** — the signature starts on the next line.
- **Custom** — shows **Custom separator**, a box of up to 40 characters. Whatever you type is inserted as-is. If you leave that box empty, the extension uses a new line.

**Preview** shows a sample (“Your post” plus your signature) so you can see the separator before you post.

### Which posts

This applies to every site that is still set to **Use the global posts / replies choice**.

- **Posts, comments, and replies** — sign all of them. This is the starting choice.
- **Skip replies and comments** — sign new posts only.
- **Replies and comments only** — leave new posts alone and sign replies and comments.

A site’s own override, above, wins over this choice for that site.

### Length

When the finished post would pass a site’s character limit, this setting decides what happens. X uses 280 characters, and each link counts as 23. Nextdoor uses about 8,192. A Pickax inline reply uses about 1,000. Other Pickax editors are not capped by the extension. An extra site uses the character limit you type when you add it, or no limit if you leave that blank.

- **Add it, and warn if the post looks too long** — the signature is still added. A small note appears at the bottom-right of the page. On X the note says a standard account may refuse the post and a Premium account can ignore the warning. This is the starting choice, so Premium posts are not blocked.
- **Trim the signature so the post fits** — the end of the signature is shortened until the post fits. If even a short piece will not fit, the signature is skipped. A note says the signature was trimmed or skipped.
- **Skip the signature if the post would be too long** — your post is sent without the signature, and a note says it was skipped because of the limit.

The note is on the page only. The text of your post is not saved.

### Manual shortcut

**Alt+Shift+S inserts without posting.** This is off to start with. While it is off, the shortcut does nothing.

Turn it on when you want to drop the signature into the box yourself and send later. The extension does not press Post for you.

To use different keys, open your browser’s extension shortcut settings (in Chrome that page is `chrome://extensions/shortcuts`) and change **Insert the signature without posting**.

### Debug log

**Debug log** is off to start with. Turn it on only while you are figuring out why a signature did or did not appear.

When it is on, the page console shows which part of the tool matched, the writing box, the button, and whether the text matched. It does not print the text of your post. How to read those lines is under [If something looks wrong](#if-something-looks-wrong).

### Add a site

Use this when you want the same signature on a site that is not X, Nextdoor, or Pickax. The browser asks permission for that domain only. After you allow it, the extension watches that site’s post, reply, and comment buttons.

1. **Domain.** Type a plain domain such as `example.com`. Leave off `https://`, wildcards, and paths. If the domain is already in the built-in list, use that site’s checkbox instead.
2. **Character limit (optional).** Type a number if that site has a limit you want the [Length](#length) rules to honor. Leave it blank for no limit.
3. **Enter submits on this site.** Leave this unchecked when the Enter key starts a new line, which is the usual case. Check it only when Enter sends the post on that site. Ctrl+Enter (Cmd+Enter on a Mac) always counts as submit.
4. Click **Add site** and accept the browser’s permission prompt. The page confirms the site was added and asks you to reload that tab.

Each extra site appears in the list with its own checkbox and a **Remove** button. Uncheck it to stop signing there without deleting it. **Remove** drops it and the browser permission for that domain. Extra sites also show up in the popup. You can add up to 20.

If you dismiss the permission prompt, the site is not added.

Reload the tab for that site after adding it. A hard refresh is the sure way (see [Use it](#use-it)).

## Use it

1. Write your signature and leave checked only the sites that should get it.
2. Open the site and write a post, comment, or reply the way you already do.
3. Click **Post**, **Reply**, **Comment**, or whatever that site calls its send button. The signature is added as the post goes out.

On X, Enter usually makes a new line, and the site’s own post shortcut (often Ctrl+Enter or Cmd+Enter) sends. The extension follows that send action. Direct messages and chat boxes are skipped, including Grok.

If the text already ends with your signature, it is not added a second time.

After you install the extension, or after you update it, hard-refresh every social tab that was already open. On Windows and Linux press **Ctrl+Shift+R**. On a Mac press **Cmd+Shift+R**. A tab that was open before the install is still running the old page, so the signature waits until that refresh.

## Update to a new version

1. Download the new zip for your browser from the [releases page](https://github.com/venuspcs/social-media-signature/releases).
2. Unzip it and replace the files inside the same folder you originally loaded. The folder’s location has to stay the same, because the browser is pointed at that folder. Copy the new files in so `manifest.json` is still in that folder.
3. Open the extensions page (`chrome://extensions`, or the matching page for your browser).
4. On the **Social Media Signature Tool** card, click **Reload** (the circular arrow).

Then hard-refresh open social tabs (**Ctrl+Shift+R** or **Cmd+Shift+R**).

Your signature and checkboxes stay saved. You do not type them again.

Firefox temporary add-ons do not have a Reload button in the same place. After replacing the folder contents, remove the temporary add-on if it is still listed and load `manifest.json` again from `about:debugging#/runtime/this-firefox`.

## If something looks wrong

### The signature does not appear

Work down this list.

1. Hard-refresh the tab (**Ctrl+Shift+R**, or **Cmd+Shift+R** on a Mac). Do this after every install or update.
2. Open the popup. **Extension on** has to be checked, and the site you are using has to be checked. If the line at the top says the site is turned off or is not a selected site, check that site or add it under **Add a site**.
3. Confirm the signature box is not empty. An empty signature is skipped.
4. On X, make sure you are writing a post or a public reply. A DM, a chat, or a Grok conversation is skipped on purpose.
5. Open the extensions page, click **Details** on **Social Media Signature Tool**, and look at **Site access**. It should include the site you are on (On specific sites). If it is set to On click, the tool waits until you click the toolbar icon, and posts you send without that click go out unsigned. Set access back to the specific sites.
6. If the post would pass the character limit and **Length** is set to **Skip the signature if the post would be too long**, the extension leaves the post as you typed it and shows a note at the bottom-right.

### The signature shows up twice

The extension adds the signature only when the post does not already end with that same text. A second copy usually means the words were already in the box (a draft, or text you typed yourself) and the ending was not an exact match, so a new copy was added. Compare the post with the signature box. Remove the extra line from the draft. The next send will see an exact ending and leave it alone.

### Turn on the debug log and read it

1. Open **Options** and check **Debug log**.
2. Hard-refresh the social tab.
3. Press **F12** to open the browser’s developer tools. (On a Mac, Option+Command+I also opens them.)
4. Click the **Console** tab.
5. In the filter box, type `Social Media Signature`.
6. Click Post or Reply again.

Lines from the tool start with `[Social Media Signature]`. They name the site adapter, the button, the writing box, and the decision (for example that it inserted the signature, or skipped it). They do not include the words of your post. Uncheck **Debug log** when you are finished. The console gets noisy if you leave it on.

### Ask for help

If it still misbehaves, open an issue on this repository: [github.com/venuspcs/social-media-signature/issues](https://github.com/venuspcs/social-media-signature/issues).

Say which browser you use, which site you were posting on, and what the console lines said if you turned the debug log on. Leave the text of your post out of the issue.

## Uninstall

**Chrome, Edge, Brave, Opera, or Vivaldi**

1. Open the extensions page (`chrome://extensions`, `edge://extensions`, `brave://extensions`, `opera://extensions`, or `vivaldi://extensions`).
2. Find **Social Media Signature Tool** and click **Remove**. Confirm.
3. You can then delete the folder you unzipped (for example `Documents/social-signature`). Deleting that folder while the extension is still installed also stops it from loading. Remove it on the extensions page so the browser drops the card.

**Firefox**

A temporary add-on is removed when Firefox restarts. To remove it immediately, open `about:debugging#/runtime/this-firefox`, find **Social Media Signature Tool** under Temporary Extensions, and click **Remove**. You can delete the unzipped folder after that.

Removing the extension clears it from the browser. If browser sync had copied the settings, the synced copy goes away with the extension.

## Privacy

Nothing is collected. The extension does not run a server, does not include analytics, and does not send your posts or your signature anywhere. Your signature, separator, site checkboxes, per-site overrides, and the manual-shortcut switch stay in the browser’s sync storage, on your device. If you are signed in to the browser and sync is on, the browser vendor may copy those settings to your other devices. See [PRIVACY.md](PRIVACY.md).

On a site you have turned on, the extension reads the text already in the writing box at the moment you send. It does this to add the signature, to skip the add when the signature is already at the end, and to respect the length rule. That text is not saved and not sent anywhere.

## Credit

Built by Richard Dennis Colbert Jr. ([@VeteranPrepper](https://x.com/VeteranPrepper)), a disabled Navy vet.

- Blog: [disablednavyvet.blogspot.com](https://disablednavyvet.blogspot.com)
- GitHub Sponsors: [github.com/sponsors/venuspcs](https://github.com/sponsors/venuspcs)

If this helps you, that suits him just fine. Sponsors and donations are welcome and never required.

## License

[MIT](LICENSE). Copyright (c) 2026 Richard Dennis Colbert Jr.

The repository folders `chromium/` and `firefox/` are the two packages. The release zips are those folders with the files at the top level, ready to unzip and load.
