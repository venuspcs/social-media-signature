# Changelog

## 1.3.1

- Replies and comments only. New top-level posts are never signed.
- Supported sites (A-Z): Facebook, Instagram, LinkedIn, Nextdoor, Pickax, Threads, TikTok, Truth Social, X, YouTube.
- One click or press posts the signed comment or reply on every supported site.
- The text you typed is never replaced or removed. The signature is added once, at the end.
- X and TikTok: fixed the typed text being replaced by the signature, and the signature being added twice.
- Facebook and Threads: fixed the typed text being replaced by the signature.
- YouTube: fixed the signature not being added to comments and replies.
- Instagram, LinkedIn, Nextdoor, and Truth Social: fixed needing a second press of Post or Reply.
- Pickax: still posts with one press.
- If the signature cannot go in cleanly, the comment is not sent and your text stays as you wrote it. Press Post again to send it as it is.

## 1.3.0

- X and Facebook: append-only signing with fail-safe behavior
- X: trimmed signatures never cut inside a URL
- Threads: length trim respects URLs
- Truth Social: skip hidden helper textareas; Reply to Truth pop-up support
- New built-in sites: Instagram, TikTok, YouTube, LinkedIn (comments and replies only)
- Site lists sorted A-Z; settings version 3 (On/Off per site; posts only becomes Off)
- Replies and comments only

## 1.2.2

- Facebook, Threads and other rich editors: the signature keeps its blank line and line breaks
- Post or Reply pressed again after signing works for buttons the page re-draws
- Tabs that were already open pick up the new version without a refresh

## 1.2.1

- X: a post is signed by pasting plain text
- Threads added as a built-in site
- Always-on console lines

## 1.2.0

- Facebook and Truth Social support
- On/off hotkey (suggested Alt+Shift+O) and an ON/OFF toolbar badge
- Per-site signatures, plus "Use same signature for all"
