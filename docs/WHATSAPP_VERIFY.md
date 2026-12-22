# Free phone verification over WhatsApp

The user sends a one-time code from their own WhatsApp to our number. We never send anything, so it costs nothing.
The gateway is [WAHA](https://github.com/devlikeapro/waha) (Apache-2.0), self-hosted.

**Risk:** WAHA is not an official WhatsApp API and automating a number this way is against WhatsApp's terms.
Use a spare number that you can afford to lose, never a personal one. If it gets banned, verification stops
until a new number is linked. Meta's official Cloud API is the safe alternative.

## Server setup
1. In `docker/whatsapp/`, create `.env` with two long random values (`openssl rand -hex 32`):
   `WAHA_API_KEY=...` and `WHATSAPP_HOOK_HMAC_KEY=...`
2. `docker compose up -d`
3. From your computer: `ssh -L 3000:127.0.0.1:3000 root@<server>`, open http://localhost:3000, start the
   `default` session and scan the QR with the spare number's WhatsApp.
4. Give the mig33 app these environment variables, then restart it with `pm2 restart mig33 --update-env`:

| Variable | Value |
|---|---|
| `WHATSAPP_NUMBER` | the linked number with country code, digits only (e.g. `97798XXXXXXXX`) |
| `WHATSAPP_HOOK_HMAC_KEY` | same as above |
| `WAHA_URL` | `http://127.0.0.1:3000` |
| `WAHA_API_KEY` | same as above |

Until `WHATSAPP_NUMBER` and `WHATSAPP_HOOK_HMAC_KEY` are set, the feature stays hidden in the web and Android app.

## Security
Webhooks must carry a valid HMAC-SHA512 signature. A code works once, expires after 10 minutes, and only when
sent from the same number that is on the account.
