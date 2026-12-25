# Privacy policy

Social Media Signature Tool does not operate a server, does not include analytics, and does not load remote code.

## What stays on your device

The extension stores your signature, separator, per-site apply-when choices, per-site signatures, the “use same signature for all” switch, the on/off backup shortcut, and the manual-shortcut switch in the browser’s `storage.sync` area when that object fits. Chrome’s sync storage limits one item to 8,192 bytes. If your signatures are too long to fit in that one item, the signature text is stored in `storage.local` on this device instead, and the options page says so. The rest of the settings stay in sync storage. The extension itself does not transmit any of it. If you are signed in to a browser account that syncs extension storage, the browser vendor can copy the sync portion between your own devices under that vendor’s policy.

## What is read when you post

On a site you have turned on, the content script reads the text already in the composer at the moment you submit. It does this only to:

- append the signature through the site’s own editor
- skip the append when the signature is already at the end
- check that the editor actually contains the signed text before the post is allowed through
- respect the length rule you chose
- check whether the draft already carries a link to somewhere else, so no signature text or picture is added over that link's preview card, and take a signature back out if such a link appears after it

While you type or paste in a composer on a site you have turned on, the content script also reads that draft for the same link check. Links that are part of your own signature do not count, and mentions and hashtags are not treated as links.

That text is not written to extension storage, not logged, and not sent anywhere. The optional debug log records which adapter, composer hook, and button hook matched, and whether verification passed. It does not record the post or the signature.

Chats and direct messages are not signed. That includes X direct messages, X chats, and Grok conversations; Facebook Messenger, chat bubbles, and Marketplace messaging; Threads direct messages; and Truth Social direct messages.

## Permissions

- **Host access** for Facebook, Instagram, LinkedIn, Nextdoor, Pickax, Threads, TikTok, Truth Social, X, and YouTube lets the content script run on those sites for comments and replies. Messenger (`messenger.com`) is not included.
- **Optional host access** is requested only after you add another domain, and only for that domain.
- **Storage** saves the settings above.
- **Scripting** registers the content script for domains you add.
- **Active tab** lets the toolbar popup name the site of the tab you opened it from.

The extension does not ask for browsing history, cookies, or access to every website by default. The on/off shortcut uses the browser’s extension commands. No extra host permission is added for it.

## Data collection

The Firefox manifest declares `data_collection_permissions.required: ["none"]`. The extension does not collect or transmit personal data, financial data, health data, location, or website content.
