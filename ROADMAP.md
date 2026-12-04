# Roadmap

## 1.2.1

- X: a post is signed by pasting plain text, as in 1.1.2, and a reply is recognised even after the placeholder disappears
- Facebook and the other rich editors: the erase guard waits for the editor to finish, tries a second insert method if nothing changed, and only stops a post when the original text is really gone
- Threads (threads.net and threads.com) added as a built-in site
- Always-on `[SMS]` console lines for composer, settings, and the guard decision
- The service worker no longer rewrites saved settings every time it wakes up

## 1.2.0

Implemented, pending Richard’s live test on logged-in Facebook and Truth Social:

- Facebook posts, comments, and replies, with Messenger and chat left alone
- Truth Social posts and replies, with direct messages left alone
- Verify-before-submit insertion for rich editors (`execCommand` / `beforeinput`, never `innerHTML`, never an HTML paste)
- On/off hotkey (suggested Alt+Shift+O) and an ON/OFF toolbar badge
- Per-site Apply when: off, posts only, replies only, or posts and replies
- Per-site signatures, plus “Use same signature for all”
- Settings version 2, keeping a 1.1.x signature and leaving Facebook and Truth Social off until turned on

## Later

Nothing is committed for 1.3. A store listing waits until Richard signs off on 1.2.0.
