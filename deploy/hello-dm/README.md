# hello.dm-merch.ru

Static landing files are served from `/var/www/hello-dm`. nginx maps
`GET /api/form-token` and `POST /api/leads` to the Next.js
`/api/tilda-lead` route on loopback port 3000. No Bitrix credentials reach
the browser. The existing lead.dm-merch.ru contract remains supported.

Install the HTTP config first, obtain the certificate using the existing
Certbot webroot `/var/www/certbot`, then concatenate the HTTP and HTTPS
configs into `/etc/nginx/sites-available/hello-dm`. Validate `nginx -t`
before reloading. The main dm-merch.ru virtual host is separate.

The form must send JSON with name, phone, items (an array), consent=true,
antispam.trap="", and form_token from the GET endpoint. Tokens are bound
to the client IP, become valid after 2 seconds, expire after 2 hours and
are consumed once. Additional fields include collection, qty (a range
is retained), contact_method, intent, email, company, comment, promo,
keyword, item_from_link, page, referrer and utm_*.

The CRM configuration uses existing BITRIX24_LEAD_ADD_URL and
BITRIX24_SITE_REQUEST_TYPE_ID. Delivery succeeds only when Bitrix returns
a numeric lead ID. Keep TLS certificate renewal enabled and install a
Certbot deploy hook to reload nginx after successful renewal.

Request protection uses `var/request-protection.sqlite` by default, or
REQUEST_PROTECTION_DB. This is separate from Payload and its database.
Keep the directory writable by the Next.js service user. It stores
timestamps, IPs, random tokens and phone hashes, with automatic expiry
cleanup; no request payloads or plain phone numbers are stored here.
Limits: external form 3 submissions/10 minutes/IP, 30/day/IP,
1/10 minutes/phone, 100/hour globally; nginx additionally limits requests.
These are spam mitigations, not protection against a distributed attack.

nginx must overwrite X-Real-IP with $remote_addr; the handlers never trust
the client-supplied X-Forwarded-For chain. Keep the application port private.

Validation:

```sh
pnpm typecheck
pnpm exec eslint src/app/api/{requests,tilda-lead}/route.ts src/shared/lib/request-mail/{hello-lead,request-protection,send-bitrix-lead}.ts
node --experimental-strip-types --test tests/request-protection.test.mjs
pnpm build:vps:strict
```

For deployment, pull the reviewed commit with `git pull --ff-only`, build
in a temporary git worktree using the existing dependencies and an isolated
SQLite backup, and swap the completed `.next` directory during a short PM2
restart. Preserve the previous `.next` for rollback. Never reset the live
Payload database or supplier files. Check the actual PM2 app name rather
than assuming the name in the catalog cron script.
