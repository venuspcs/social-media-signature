# Social Media Signature Tool (Firefox)

Version 1.4.4. This folder is the Firefox package. Firefox 140 or newer is required. The add-on id is `social-media-signature@veteranprepper`.

Until it is listed on addons.mozilla.org, you can load it temporarily: open `about:debugging#/runtime/this-firefox`, choose **Load Temporary Add-on**, and select `manifest.json`. Temporary add-ons disappear when Firefox closes. Rebind shortcuts from `about:addons`, the gear menu, then Manage Extension Shortcuts. The suggested on/off keys are Alt+Shift+O. Then open the toolbar popup and write your signature. The badge shows ON or OFF.

Built-in sites are Facebook, Instagram, LinkedIn, Nextdoor, Pickax, Threads, TikTok, Truth Social, X, and YouTube (comments and replies only). Messenger, chats, and direct messages are not signed.

A draft that already carries a link to somewhere else is left unsigned, so that link's preview card shows; a signature already in the draft comes back out if such a link appears. Links inside the signature itself, mentions, and hashtags do not count.

Settings stay in browser sync storage when they fit, and signature text can stay on this device if it is too large to sync. Nothing is collected. See [PRIVACY.md](PRIVACY.md) and the project README at the repository root.

Licensed under MIT. Copyright (c) 2026 Richard Dennis Colbert Jr.
