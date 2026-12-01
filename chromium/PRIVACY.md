# Privacy policy

Social Media Signature Tool does not operate a server, does not include analytics, and does not load remote code.

## What stays on your device

The extension stores your signature, separator, site checkboxes, per-site overrides, and the manual-shortcut switch in the browser’s `storage.sync` area. That data remains in the browser. If you are signed in to a browser account that syncs extension storage, the browser vendor can copy that storage between your own devices under that vendor’s policy. The extension itself does not transmit it.

## What is read when you post

On a site you have turned on, the content script reads the text already in the composer at the moment you submit. It does this only to:

- append the signature through the site’s own editor
- skip the append when the signature is already at the end
- respect the length rule you chose

That text is not written to extension storage, not logged, and not sent anywhere.

Chats and direct messages on X are not signed. The extension also skips Grok conversation pages on X.

## Permissions

- **Host access** for X, Nextdoor, and Pickax lets the content script run on those sites.
- **Optional host access** is requested only after you add another domain, and only for that domain.
- **Storage** saves the settings above.
- **Scripting** registers the content script for domains you add.
- **Active tab** lets the toolbar popup name the site of the tab you opened it from.

The extension does not ask for browsing history, cookies, or access to every website by default.

## Data collection

The Firefox manifest declares `data_collection_permissions.required: ["none"]`. The extension does not collect or transmit personal data, financial data, health data, location, or website content.
