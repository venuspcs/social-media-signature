# Social Media Signature Tool

A free browser extension that adds a signature you write when you post, comment, or reply on the sites you choose. It does not add the signature to chats or direct messages.

It works in Chrome, Edge, Brave, and Firefox, on:

- **X** (x.com and twitter.com) — posts and replies. Chats, DMs, and Grok conversations are skipped.
- **Nextdoor** — posts and comments.
- **Pickax** — posts, replies, and article editors.

Write your signature once in the toolbar popup or the options page. Leave checked only the sites that should get it. The next time you press Post, Reply, or Comment (or that site’s usual submit shortcut), the signature is added at the end if it is not already there.

The extension is free to use. Version 1.1.1.

## Privacy

Nothing is collected. The extension does not run a server, does not include analytics, and does not send your posts or your signature anywhere. Your signature and the site checkboxes stay in the browser’s sync storage, on your device. If you are signed in to the browser and sync is on, the browser vendor may copy those settings to your other devices. See [PRIVACY.md](PRIVACY.md).

## Install in Chrome, Edge, or Brave

These browsers do not have a store listing yet, so you load the extension unpacked:

1. Download `social-signature-chromium-1.1.1.zip` from the [latest GitHub release](https://github.com/venuspcs/social-media-signature/releases/tag/v1.1.1).
2. Unzip it into a folder you will keep. If you move or delete that folder, the extension will stop loading.
3. Open `chrome://extensions`, `edge://extensions`, or `brave://extensions`.
4. Turn on **Developer mode**.
5. Click **Load unpacked** and select the unzipped folder (the one that contains `manifest.json`).
6. Pin the toolbar icon, open it, write your signature, and leave checked only the sites you want signed.

## Install in Firefox

A listing on [addons.mozilla.org](https://addons.mozilla.org/) is being prepared. Until that is approved, you can load a temporary copy:

1. Download `social-signature-firefox-1.1.1.zip` from the [latest GitHub release](https://github.com/venuspcs/social-media-signature/releases/tag/v1.1.1).
2. Open `about:debugging#/runtime/this-firefox`.
3. Click **Load Temporary Add-on** and select the zip, or unzip it and select `manifest.json`.
4. Open the toolbar icon, write your signature, and leave checked only the sites you want signed.

Temporary add-ons disappear when Firefox closes, so you will need to load it again after a restart. Firefox 140 or newer is required.

## How to use it

1. Write your signature in the popup or the options page. A link can sit on its own line.
2. Leave checked only the sites that should receive it.
3. Optionally open the options page to choose a separator (blank line, em dash, single line, or your own), whether replies and comments count, and what to do when a post would go over a site’s length limit.
4. Write your post the way you already do and submit it. The signature is added at submit time, not when you first click in the box.

If the signature is already at the end, it is not added again. On X, chats and DMs are left alone.

An optional Alt+Shift+S shortcut can insert the signature without posting. It stays off until you enable **Manual shortcut** in the options.

## Credit

Built by Richard Dennis Colbert Jr. ([@VeteranPrepper](https://x.com/VeteranPrepper)), a disabled Navy vet.

- Blog: [disablednavyvet.blogspot.com](https://disablednavyvet.blogspot.com)
- GitHub Sponsors: [github.com/sponsors/venuspcs](https://github.com/sponsors/venuspcs)

If this helps you, that suits him just fine. Sponsors and donations are welcome and never required.

## License

[MIT](LICENSE). Copyright (c) 2026 Richard Dennis Colbert Jr.

## Source layout

```
chromium/   Chrome, Edge, and Brave package (load this folder unpacked)
firefox/    Firefox package (Load Temporary Add-on, or the release zip)
```

The two folders are the same extension with the small manifest differences each browser needs. Firefox uses `background.scripts` instead of a service worker, sets the add-on id `social-media-signature@veteranprepper`, and declares `data_collection_permissions.required: ["none"]`.
