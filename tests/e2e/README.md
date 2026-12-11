# Browser tests

Drives headless Chrome against stand-in pages (real Draft.js, Lexical and React editors) with the real content script injected.

    cd tests/e2e && npm install && node build.js
    node run.js ../../chromium            # one typed line
    MULTI=1 node run.js ../../chromium    # two typed lines
    SHOWLOGS=1 node run.js ../../chromium x,youtube   # pick sites, show [SMS] logs

Each site passes only if exactly one post is sent, with the typed text first and the signature once at the end.
