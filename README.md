# Social Media Signature Tool

> **[💖 Help me keep this free - Sponsor Now →](https://github.com/sponsors/venuspcs)**

A free browser extension that adds a short signature when you comment or reply. You write the signature once. The extension adds it at the end when you send the comment or reply. Version 1.4.4.

**Easiest install:** [Get it on the Chrome Web Store](https://chromewebstore.google.com/detail/kpipechijjmkkkokbbnkffchemgifmjj). Firefox and other browsers can use the zip files below.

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

You type a comment or reply the way you already do. When you press Reply, Comment, or the site’s submit control, the extension adds your signature at the end, if it is not already there. New top-level posts are not signed. Opening the writing box leaves the text alone. The signature is added at submit time. One click or press sends the signed comment or reply; you do not press the button a second time. The words you typed are never replaced or removed, and the signature is added only once. If the signature cannot go in cleanly, the comment is not sent and your text stays as you wrote it, so you can press Post again to send it as it is.

It runs on these sites (A–Z):

- **Facebook** (facebook.com) — comments and replies. Messenger, `messenger.com`, chat bubbles, Marketplace messaging, and Stories compose are left alone.
- **Instagram** (instagram.com) — comments and replies on posts and Reels. Direct messages (`/direct/`) are left alone.
- **LinkedIn** (linkedin.com) — comments and replies on posts. Messaging is left alone.
- **Nextdoor** — comments and replies.
- **Pickax** — replies and comments on pickax.com and pickax.app.
- **Threads** (threads.net and threads.com) — replies and comments, up to 500 characters. Direct messages are left alone.
- **TikTok** (tiktok.com) — comments and replies on videos. Messages and upload captions are left alone.
- **Truth Social** (truthsocial.com) — replies and comments. Direct messages are left alone.
- **X** (x.com and twitter.com) — replies. Standard replies are about 280 characters, and links count as 23. Direct messages, chats, and Grok conversations are left alone.
- **YouTube** (youtube.com) — comments and replies on videos and Shorts. Live chat and Studio uploads are left alone.

Chats and direct messages are skipped. On any other website, nothing is added unless you add that site yourself in the options (see [Add a site](#add-a-site)).

The toolbar icon shows a badge, **ON** or **OFF**. That matches the master switch. The suggested on/off shortcut is **Alt+Shift+O**. You can change those keys in the browser’s extension shortcut settings. **Alt+Shift+S** still inserts the signature without posting, and it does nothing until you turn that shortcut on.

## Signature picture and link guard

You can add a signature picture on the options page. With “Use same signature for all” on, one picture goes with every site that accepts pictures. With it off, each site can have its own picture. On X, the picture gets the image description you save beside it.

When a comment or reply already carries a link that is not part of your signature, the signature text, picture, and description stay out, so that link keeps its preview card. If the signature is already in the draft when such a link shows up, the signature text and picture come back out, and your own text and pictures stay. Delete that link before you send, and the signature and picture come back. Links inside your signature, @mentions, and #hashtags do not count as outside links.

## Download

Pick the zip that matches your browser. Version 1.4.4 is published as [v1.4.4](https://github.com/venuspcs/social-media-signature/releases/tag/v1.4.4).

| Browser | File |
| --- | --- |
| Chrome, Edge, Brave, Opera, Vivaldi | [social-signature-chromium-1.4.4.zip](https://github.com/venuspcs/social-media-signature/releases/download/v1.4.4/social-signature-chromium-1.4.4.zip) |
| Firefox | [social-signature-firefox-1.4.4.zip](https://github.com/venuspcs/social-media-signature/releases/download/v1.4.4/social-signature-firefox-1.4.4.zip) |

Use the Chromium zip for every browser in the first row. Use the Firefox zip only in Firefox. The two packages are the same tool, with the small differences each browser requires.

## Unzip the file

The browser loads the extension from a normal folder on your computer. Keep that folder. If you delete it, or move it after installing, the extension stops working.

A reliable place is your Documents folder, in a folder named `social-signature`.

1. **Windows.** Find the downloaded zip. Right-click it and choose **Extract All**. When Windows asks where to put the files, choose `Documents\social-signature` (create that folder if it asks). When it finishes, open the folder and confirm you can see a file named `manifest.json`.
2. **Mac.** Double-click the zip. The Mac creates a folder next to the zip. Move that folder into Documents and name it `social-signature` if you want it easy to find. Open it and confirm `manifest.json` is inside.
3. **Linux.** Right-click the zip and choose **Extract Here**, or open a terminal in the folder that contains the zip and run `unzip social-signature-chromium-1.4.4.zip -d ~/Documents/social-signature` (use the Firefox filename if that is the file you downloaded). Open the new folder and confirm `manifest.json` is inside.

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

Then go to [Set it up](#set-it-up). Tabs that were already open on a supported site are attached on their own (see [Use it](#use-it)).

## Install in Firefox

A listing on [addons.mozilla.org](https://addons.mozilla.org/) is being prepared. Until that is approved, Firefox can run a temporary copy. Firefox 140 or newer is required.

1. Download [`social-signature-firefox-1.4.4.zip`](https://github.com/venuspcs/social-media-signature/releases/download/v1.4.4/social-signature-firefox-1.4.4.zip) from the [v1.4.4 release](https://github.com/venuspcs/social-media-signature/releases/tag/v1.4.4) and unzip it using the steps above. Remember which folder holds `manifest.json`.
2. Paste `about:debugging#/runtime/this-firefox` into the address bar and press Enter.
3. Click **Load Temporary Add-on**.
4. Open the unzipped Firefox folder and select the file `manifest.json`.
5. **Social Media Signature Tool** shows up under Temporary Extensions. Pin it from the puzzle-piece menu if you want the button on the toolbar.

Temporary add-ons are removed when Firefox restarts. After a restart, repeat steps 2–4. You do not need to unzip again if the folder is still there. Your signature is still saved in Firefox.

Chrome settings and Firefox settings are separate. Signing in to Chrome does not fill in the Firefox copy.

## Set it up

Click the toolbar icon to open the small popup. That window is enough to turn the tool on, pick sites, and type a signature. Click **Options** in the popup for the full page, where every setting lives.

Changes save on their own. The options page says **Up to date** at the bottom when a change sticks. Each signature box can be up to 1,500 characters. If a save fails, shorten the signature and try again. If several long signatures do not fit in browser sync, they stay on this device only, and the options page says so. They are not cut off to make them fit.

If you are signed in to the same Chrome profile on another computer, and Chrome sync is on, these settings copy to that computer. Edge, Brave, Opera, Vivaldi, and Firefox each keep their own copy. They do not share the Chrome copy.

### Popup

The popup has three controls:

- **Extension on.** The master switch. While it is checked, sites that are not set to Off get the signature when you send. While it is unchecked, nothing is added anywhere. The toolbar badge switches between ON and OFF with it. Alt+Shift+O does the same thing, and you can rebind that shortcut in the browser.
- **Sites.** A checkbox for each built-in site — Facebook, Instagram, LinkedIn, Nextdoor, Pickax, Threads, TikTok, Truth Social, X, and YouTube — plus any extra sites you add later. A check means replies and comments on that site are signed. Unchecking turns the site off. The short line under each name shows **On (replies and comments)** or **Off**. The line under the title tells you about the tab you opened the popup from.
- **Signature.** The text added at the end. While “Use same signature for all” is on, this box is the signature for every site. While it is off and the current tab is a known site, the box is labeled for that site. A blank per-site box still uses the main signature from the options page.

### Extension on

On the options page this is the same master switch. Next to it, the page shows the on/off shortcut the browser currently has assigned, and how to change it. There is also a backup key field. Click it and press a combination that includes Alt, Shift, Ctrl, or Cmd. That backup works on the sites this extension already runs on, and on the options page. It does not reach unrelated websites. The browser shortcut is the one that works everywhere. The badge reads ON or OFF.

People who already had a signature in version 1.1.x keep that text. Built-in sites start **on** for replies and comments after you upgrade, except a site that was set to posts only becomes **off**. Turn a site off from its menu on the options page when you do not want it.

### Use same signature for all

This is on after an upgrade when you did not already have a different signature for one site. While it is on, the per-site signature boxes are greyed out and every site uses the main signature. Turn it off to type a different signature on a site card. Leave a site’s box blank to keep using the main signature there.

### Sites

Each built-in row shows the site name, a one-line description, a note about length, an **On / Off** menu for replies and comments, and a signature box. The list is in A–Z order:

- **Facebook** — comments and replies on facebook.com. Comments are about 8,000 characters. Messenger and other chats are not signed.
- **Instagram** — comments and replies on posts and Reels. Direct messages are not signed.
- **LinkedIn** — comments and replies on posts. Messaging is not signed.
- **Nextdoor** — comments and replies on nextdoor.com.
- **Pickax** — replies and comments on pickax.com and pickax.app. An inline reply box is treated as about 1,000 characters.
- **Threads** — replies and comments on threads.net and threads.com, up to 500 characters. Direct messages are not signed.
- **TikTok** — comments and replies on videos. Messages and upload captions are not signed.
- **Truth Social** — replies and comments on truthsocial.com. Direct messages are not signed. About 1,000 characters unless the composer shows another limit.
- **X** — replies on x.com and twitter.com. Standard accounts allow 280 characters. Links count as 23.
- **YouTube** — comments and replies on videos and Shorts. Live chat and Studio uploads are not signed.

Each menu is **Off** or **On (replies and comments)**. New top-level posts are never signed on any site.

**Select all** turns every site on for replies and comments. **Clear all** turns every site off.

The signature box on a row is used only when “Use same signature for all” is off. The placeholder says **Leave blank to use the main signature**.

### Signature

**Text added to the end of the post** is the main signature. A name, a short sign-off, or a link is enough. Links stay as plain text so the site can turn them into links. The same text is what the popup edits.

**Separator** is what sits between your words and the signature:

- **Blank line** — an empty line between the post and the signature. This is the starting choice.
- **Em dash ( — )** — a space, an em dash, and a space, on the same line as the end of the post.
- **Single new line** — the signature starts on the next line.
- **Custom** — shows **Custom separator**, a box of up to 40 characters. Whatever you type is inserted as-is. If you leave that box empty, the extension uses a new line.

**Preview** shows a sample (“Your post” plus your signature) so you can see the separator before you post.

### Extra sites

Extra sites you add can follow the built-in switches or **Use extra-sites default**. That default is replies and comments only. Built-in sites always use their own On / Off menu.

### Length

When the finished post would pass a site’s character limit, this setting decides what happens. X uses 280 characters, and each link counts as 23. Facebook posts use about 63,206 characters, and Facebook comments about 8,000. Threads posts are limited to 500 characters. Truth Social posts are limited to about 1,000 characters, and the composer’s own limit is used when it shows one. Nextdoor uses about 8,192. A Pickax inline reply uses about 1,000. Other Pickax editors are not capped by the extension. An extra site uses the character limit you type when you add it, or no limit if you leave that blank.

- **Add it, and warn if the post looks too long** — the signature is still added. A small note appears at the bottom-right of the page. On X the note says a standard account may refuse the post and a Premium account can ignore the warning. This is the starting choice, so Premium posts are not blocked.
- **Trim the signature so the post fits** — the end of the signature is shortened until the post fits. If even a short piece will not fit, the signature is skipped. A note says the signature was trimmed or skipped.
- **Skip the signature if the post would be too long** — your post is sent without the signature, and a note says it was skipped because of the limit.

The note is on the page only. The text of your post is not saved.

### Manual shortcut

**Alt+Shift+S inserts without posting.** This is off to start with. While it is off, the shortcut does nothing. The options page shows the keys the browser currently reports for it.

Turn it on when you want to drop the signature into the box yourself and send later. The extension does not press Post for you.

**Alt+Shift+O** turns the whole extension on or off. It flips the same master switch as the popup and updates the ON/OFF badge. Chrome can leave the suggested Alt+Shift+O unassigned when another extension or the browser already uses those keys, and an unassigned shortcut does nothing. If the options page says the on/off shortcut is not assigned, set the keys at `chrome://extensions/shortcuts`.

To use different keys, open your browser’s extension shortcut settings and change the command. Chrome: `chrome://extensions/shortcuts`. Edge: `edge://extensions/shortcuts`. Brave: `brave://extensions/shortcuts`. Opera: `opera://extensions/shortcuts`. Vivaldi: `vivaldi://extensions/shortcuts`. Firefox: open `about:addons`, click the gear, then **Manage Extension Shortcuts**. The options page prints those paths because it cannot open them for you.

### Debug log

**Debug log** is off to start with. Turn it on only while you are figuring out why a signature did or did not appear.

When it is on, the page console shows which part of the tool matched, the writing box, the button, and whether the text matched. It does not print the text of your post. How to read those lines is under [If something looks wrong](#if-something-looks-wrong).

### Add a site

Use this when you want the same signature on a site that is not in the built-in list above. The browser asks permission for that domain only. After you allow it, the extension watches that site’s reply and comment buttons. Messenger cannot be added; Instagram is already built in.

1. **Domain.** Type a plain domain such as `example.com`. Leave off `https://`, wildcards, and paths. If the domain is already in the built-in list, use that site’s Apply when menu instead.
2. **Character limit (optional).** Type a number if that site has a limit you want the [Length](#length) rules to honor. Leave it blank for no limit.
3. **Enter submits on this site.** Leave this unchecked when the Enter key starts a new line, which is the usual case. Check it only when Enter sends the post on that site. Ctrl+Enter (Cmd+Enter on a Mac) always counts as submit.
4. Click **Add site** and accept the browser’s permission prompt. The page confirms the site was added and asks you to reload that tab.

Each extra site appears with an Apply when menu, its own signature box, and a **Remove** button. Set Apply when to Off to stop signing there without deleting it. **Remove** drops it and the browser permission for that domain. Extra sites also show up in the popup. You can add up to 20.

If you dismiss the permission prompt, the site is not added.

Reload the tab for that site after adding it. A hard refresh is the sure way (see [Use it](#use-it)).

## Use it

The signature is added to comments and replies only. New top-level posts are never signed.

1. Write your signature and leave checked only the sites that should get it.
2. Open the site and write a comment or reply the way you already do.
3. Click **Post**, **Reply**, **Comment**, or whatever that site calls its send button. The signature is added as the post goes out.

On X, Enter usually makes a new line, and the site’s own post shortcut (often Ctrl+Enter or Cmd+Enter) sends. The extension follows that send action. Direct messages and chat boxes are skipped, including Grok. Facebook comments send with Enter. A Facebook post uses Enter as a new line. Messenger, Facebook chat, Threads direct messages, and Truth Social direct messages are skipped. If the signature cannot go in cleanly, the comment is not sent and your text is left as you wrote it. A short note tells you; press Post again to send it as it is.

If the text already ends with your signature, it is not added a second time.

After you install the extension, or after you update it, tabs that were already open on a supported site get the new copy without a refresh. If a tab does not pick it up, hard-refresh that tab. On Windows and Linux press **Ctrl+Shift+R**. On a Mac press **Cmd+Shift+R**.

## Update to a new version

1. Download the new zip for your browser from the [releases page](https://github.com/venuspcs/social-media-signature/releases).
2. Unzip it and replace the files inside the same folder you originally loaded. The folder’s location has to stay the same, because the browser is pointed at that folder. Copy the new files in so `manifest.json` is still in that folder.
3. Open the extensions page (`chrome://extensions`, or the matching page for your browser).
4. On the **Social Media Signature Tool** card, click **Reload** (the circular arrow).

Open tabs on a supported site are attached when you click Reload. If one is not, hard-refresh it (**Ctrl+Shift+R** or **Cmd+Shift+R**).

Your signature and checkboxes stay saved. You do not type them again.

Firefox temporary add-ons do not have a Reload button in the same place. After replacing the folder contents, remove the temporary add-on if it is still listed and load `manifest.json` again from `about:debugging#/runtime/this-firefox`.

## If something looks wrong

### The signature does not appear

Work down this list.

1. Hard-refresh the tab (**Ctrl+Shift+R**, or **Cmd+Shift+R** on a Mac). Do this after every install or update.
2. Open the popup. **Extension on** has to be checked, and the site you are using has to be checked. If the line at the top says the site is turned off or is not a selected site, check that site or add it under **Add a site**.
3. Confirm the signature box is not empty. An empty signature is skipped.
4. On X, make sure you are writing a **reply**, not a new post. A DM, a chat, or a Grok conversation is skipped on purpose. The same is true of Messenger, Instagram direct messages, Facebook chat, Threads direct messages, TikTok messages, YouTube live chat, LinkedIn messaging, and Truth Social direct messages. Check that the site is **On (replies and comments)** on the options page.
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

### Read the always-on `[SMS]` lines

When **Debug log** is on, version 1.4.4 prints short `[SMS]` lines to the Console. Open the developer tools (**F12**), click **Console**, and type `SMS` in the filter box. The `startup` line shows whether the site is on and how long the signature is. The `submit` line shows whether the composer was treated as a reply, the site choice, and the decision. If it says `not-a-reply`, you are in a new post or another composer the tool does not sign. The `guard` line shows what happened to the signature and whether the reply went out as you wrote it. None of these lines contain the words of your post.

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

Nothing is collected. The extension does not run a server, does not include analytics, and does not send your posts or your signature anywhere. Your signature, separator, per-site choices, and the manual-shortcut switch stay in the browser’s sync storage when they fit. If the signature text is too large for one sync item, that text is kept in local storage on this device instead. If you are signed in to the browser and sync is on, the browser vendor may copy the settings that still fit to your other devices. See [PRIVACY.md](PRIVACY.md).

On a site you have turned on, the extension reads the text already in the writing box at the moment you send. It does this to add the signature, to skip the add when the signature is already at the end, and to respect the length rule. That text is not saved and not sent anywhere.

## Credit

Richard Dennis Colbert Jr. ([@VeteranPrepper](https://x.com/VeteranPrepper)), a disabled Navy vet, builds Social Media Signature Tool.

- Website: [www.veteranprepper.org](https://www.veteranprepper.org)

Social Media Signature Tool is free. [Why it's free](https://www.veteranprepper.org/p/why-its-free.html).

## License

[MIT](LICENSE). Copyright (c) 2026 Richard Dennis Colbert Jr.

The repository folders `chromium/` and `firefox/` are the two packages. The release zips are those folders with the files at the top level, ready to unzip and load.
