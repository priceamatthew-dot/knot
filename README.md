# latitude (web version)

latitude: the freedom to choose what you watch. Your own short-video feed that runs in the browser, on your phone and laptop. Sign in with the same
account on both and your knots, likes, boards, focus and mix stay in sync.

- No server: everything runs in the page. Hosting is free on GitHub Pages.
- Clips come from the YouTube Data API with your own key (saved to your account once).
- Your data lives in your Firebase project (`knot-4f9e6`), readable only by your account.

## Files

| File | What it is |
|---|---|
| `index.html`, `boards.js`, `logo.svg` | The app you see |
| `engine.js` | The knot engine: finds Shorts, ranks them, knots, untie, mix, focus, boards |
| `sync.js` | Sign-in and syncing between devices (Firebase) |
| `firebase-config.js` | Which Firebase project to use (not secret) |
| `firestore.rules` | Who can read your data: only you. Paste into Firebase once. |
| `manifest.webmanifest`, `sw.js`, `icons/` | Makes it installable to your home screen |
| `tools/export_knotdb.py` | Exports the laptop version's `knot.db` so you can import it |

## Try it on your laptop before publishing

```bash
cd ~/Downloads/knot/web
python3 -m http.server 8000
```

Open http://localhost:8000. Google sign-in works on localhost, since Firebase allows it by default.

## Publish it (GitHub Pages)

```bash
cd ~/Downloads/knot/web
git init -b main
git add .
git commit -m "knot web version"
gh auth login
gh repo create knot --public --source=. --push
gh api -X POST repos/priceamatthew-dot/knot/pages -f "source[branch]=main" -f "source[path]=/"
```

After a minute or two it's live at https://priceamatthew-dot.github.io/knot/

To publish changes later: `git add . && git commit -m "update" && git push`

## One-time Firebase setup

1. Firestore → Rules: paste `firestore.rules`, then Publish.
2. Authentication → Settings → Authorized domains: add `priceamatthew-dot.github.io`.
3. Optional: Authentication → Sign-in method → Email/Password → On (a backup if Google sign-in acts up on iPhone).
