# Roadmap

## 1.2.2

- Facebook, Threads and other Lexical editors: the signature is typed line by line and each line break is checked, so the blank line and the three signature lines survive; a dropped line break is retried another way
- The erase guard now also checks that the line breaks arrived, never leaves a duplicate of your text, and only stops a post when your own text is really gone
- Pressing the Post or Reply button again after signing now works for `div role=button` buttons that the page re-draws
- Truth Social and the other new sites default to Posts and replies (Truth limit 1,000 characters)
- Tabs that were already open when the extension is installed or updated get the content script from the service worker (no refresh needed); an older running copy steps aside for the new one
- Version 1.2.2 tests simulate a Lexical editor, Threads, and a Truth Social textarea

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
- Settings version 2, keeping a 1.1.x signature

## Later

1.2.2 is the current public release. Nothing is committed for 1.3. A store listing waits until Richard signs off on 1.2.2.
