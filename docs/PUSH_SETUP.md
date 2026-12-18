# Push notifications (Firebase Cloud Messaging)

Push reaches the PWA and the Android app even when they are closed. Nothing secret is stored in git; the server reads
these from its environment (`/var/www/mig33/.env.production`):

| Variable | What it is |
| --- | --- |
| `FIREBASE_SERVICE_ACCOUNT_FILE` | Path to the service-account JSON (Firebase console → Project settings → Service accounts → Generate new private key). Keep it outside the web root, `chmod 600`. |
| `FIREBASE_WEB_CONFIG` | Web app config as one-line JSON: `{"apiKey":"…","authDomain":"…","projectId":"…","messagingSenderId":"…","appId":"…"}` |
| `FIREBASE_VAPID_KEY` | Project settings → Cloud Messaging → Web Push certificates → Key pair. |
| `FIREBASE_ANDROID_CONFIG` | `{"apiKey":"…","appId":"1:…:android:…","projectId":"…","messagingSenderId":"…"}` for the Android app `com.mig33app.app`. |

Then `pm2 restart mig33 --update-env`. `GET /api/push/config` shows `enabled: true` once the web part is configured.

* Alerts (DMs, mentions, gifts, friend requests, coins, announcements…) are pushed only when the user has **no live connection** — an open app already shows them in real time. Per-type switches in *Notification settings* are respected; coins and DMs always come through.
* PWA: *Notification settings → Alerts on this device* asks for browser permission and registers the browser.
* Android: the app asks for permission after login and registers automatically (needs a build that includes `firebase_messaging`, i.e. beta.45+).
* Invalid/expired tokens are removed automatically.
