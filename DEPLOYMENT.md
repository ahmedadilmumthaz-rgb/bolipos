# BoliPOS — Production Deployment Guide

**Target:** single bare-metal VPS · Ubuntu 22.04/24.04 · domain **pos.boliflow.com** · Cloudflare SSL (Full strict) with origin certs in `/etc/nginx/ssl/boliflow` · everything runs as Linux user **`boliflow`**.

```
Internet ──► Cloudflare (proxied, Full strict) ──► nginx :443 (certs in /etc/nginx/ssl/boliflow)
                                                     ├─ /              → Next.js  :4177
                                                     ├─ /api/          → API      :4000  (prefix stripped)
                                                     ├─ /socket.io/    → API      :4000  (WebSocket)
                                                     └─ /uploads/      → API      :4000
                                                     └─ PostgreSQL :5432 (localhost only)
```

---

## 0. Prerequisites

- A VPS / bare-metal box with Ubuntu 22.04 or 24.04, root SSH access, 2 GB+ RAM.
- In Cloudflare DNS: an **A record** `pos` → the VPS public IP, **proxied (orange cloud)**.
- Cloudflare SSL/TLS mode: **Full (strict)** (set after step 2).
- The app source in a git remote you can pull from the server (the repo was initialized locally — `git remote add origin … && git push -u origin main`).

## 1. Cloudflare origin certificate

In Cloudflare: **SSL/TLS → Origin Server → Create Certificate**
- Hostnames: `pos.boliflow.com`, `*.boliflow.com`
- Expiry: 15 years → Create.

You'll get two PEM blocks. Store them on the server (step 3) as:

```
/etc/nginx/ssl/boliflow/fullchain.pem   # the "Origin Certificate" block
/etc/nginx/ssl/boliflow/key.pem         # the "Private Key" block
```

## 2. Server preparation (as root)

```bash
# Non-root deploy user
adduser --disabled-password --gecos "" boliflow
install -d -o boliflow -g boliflow /home/boliflow/app

# Node.js 20 LTS
curl -fsSL https://deb.nodesource.com/setup_20.x | bash -
apt-get install -y nodejs

# PostgreSQL 16 + nginx + tools
apt-get install -y postgresql nginx git rsync curl

# Basic hardening
apt-get install -y fail2ban
ufw allow OpenSSH && ufw allow 'Nginx Full' && ufw --force enable
```

## 3. PostgreSQL

```bash
sudo -u postgres psql <<'SQL'
CREATE ROLE bolipos LOGIN PASSWORD 'STRONG_DB_PASSWORD_HERE';
CREATE DATABASE bolipos OWNER bolipos;
SQL
```

Postgres listens on localhost only by default — keep it that way (ufw already blocks 5432).

## 4. Get the code (as `boliflow`)

```bash
su - boliflow
git clone <YOUR_REPO_URL> app
cd app
```

*(Alternative without a remote, from the dev machine:*
`rsync -a --exclude node_modules --exclude .next --exclude .git --exclude 'apps/api/public/uploads' ./ user@vps:/home/boliflow/app/` *)*

## 5. Configuration

**`apps/api/.env`** (chmod 600):

```ini
DATABASE_URL="postgresql://bolipos:STRONG_DB_PASSWORD_HERE@localhost:5432/bolipos?schema=public"
JWT_SECRET="<openssl rand -base64 48>"
TRUST_PROXY=2
PORT=4000
NODE_ENV=production
FRONTEND_URL="https://pos.boliflow.com"

MAIL_FROM="noreply@boliflow.com"
# SMTP fallback (optional)
SMTP_HOST=
SMTP_PORT=587
SMTP_USER=
SMTP_PASS=
# Mailgun (primary)
MAILGUN_API_KEY="<existing key>"
MAILGUN_DOMAIN="opt.boliflow.com"
MAILGUN_FROM="noreply@opt.boliflow.com"
MAILGUN_URL="https://api.mailgun.net"

# 32-byte hex key — encrypts stored SMTP/Mailgun credentials
ENCRYPTION_KEY="<node -e \"console.log(require('crypto').randomBytes(32).toString('hex'))\">"
```

**`apps/web/.env.local`** (baked in at build time — set BEFORE building):

```ini
NEXT_PUBLIC_API_URL=https://pos.boliflow.com/api
NEXT_PUBLIC_WS_URL=https://pos.boliflow.com/ws
```

## 6. Install, migrate, seed

```bash
cd ~/app
npm install

# API: generate client + apply schema (fresh DB → migration baseline applies cleanly)
cd apps/api
npx prisma generate
npx prisma migrate deploy        # applies migrations/* (0001_baseline, 0002…, 0003…)
# (if the DB already has tables, instead run: npx prisma migrate resolve --applied 0001_baseline
#  and then npx prisma migrate deploy — or simply run npx prisma db push for additive updates)

# After every code update: apply new schema changes and regenerate the client
npx prisma db push               # or: npx prisma migrate deploy
npx prisma generate
# Verify: curl -s https://pos.boliflow.com/api/health | grep schema
# It must return "schema":{"status":"ok","missingColumns":[]}

# Seed: platform admin + demo tenant. For a clean production start you can skip
# the demo tenant by seeding, then deleting "Demo Cafe" from the dashboard.
npm run db:seed                  # prints: Platform admin: admin@boliflow.com / admin123
```

> **First login:** `admin@boliflow.com` / `admin123` — **change this password immediately** after first sign-in (Profile → Change Password), then delete the demo tenant if unwanted.

## 7. Build both apps

```bash
cd ~/app
npm run build --workspace apps/web   # or: cd apps/web && npm run build
npm run build --workspace apps/api   # or: cd apps/api && npm run build
```

## 8. systemd services

**`/etc/systemd/system/boliflow-api.service`** (as root):

```ini
[Unit]
Description=BoliPOS API
After=network.target postgresql.service
Requires=postgresql.service

[Service]
Type=simple
User=boliflow
WorkingDirectory=/home/boliflow/app/apps/api
EnvironmentFile=/home/boliflow/app/apps/api/.env
ExecStart=/usr/bin/node dist/main
Restart=always
RestartSec=5
# Graceful stop (enableShutdownHooks drains sockets/db)
KillSignal=SIGTERM
TimeoutStopSec=30

[Install]
WantedBy=multi-user.target
```

**`/etc/systemd/system/boliflow-web.service`**:

```ini
[Unit]
Description=BoliPOS Web (Next.js)
After=network.target

[Service]
Type=simple
User=boliflow
WorkingDirectory=/home/boliflow/app/apps/web
Environment=NODE_ENV=production
Environment=PORT=4177
ExecStart=/usr/bin/npx next start -p 4177
Restart=always
RestartSec=5

[Install]
WantedBy=multi-user.target
```

```bash
systemctl daemon-reload
systemctl enable --now boliflow-api boliflow-web
systemctl status boliflow-api boliflow-web --no-pager
```

## 9. nginx + Cloudflare SSL

```bash
install -d -o root -g root /etc/nginx/ssl/boliflow
# paste the two Cloudflare origin PEMs:
nano /etc/nginx/ssl/boliflow/fullchain.pem
nano /etc/nginx/ssl/boliflow/key.pem
chmod 600 /etc/nginx/ssl/boliflow/key.pem
```

**`/etc/nginx/sites-available/bolipos`**:

```nginx
# Real client IPs from Cloudflare (refresh ranges from https://www.cloudflare.com/ips/)
real_ip_header CF-Connecting-IP;
# (paste set_real_ip_from lines for each Cloudflare range here — see below)

server {
    listen 80;
    server_name pos.boliflow.com;
    return 301 https://$host$request_uri;
}

server {
    listen 443 ssl http2;
    server_name pos.boliflow.com;

    ssl_certificate     /etc/nginx/ssl/boliflow/fullchain.pem;
    ssl_certificate_key /etc/nginx/ssl/boliflow/key.pem;
    ssl_protocols TLSv1.2 TLSv1.3;

    client_max_body_size 15m;

    # ── API (prefix stripped): https://pos.boliflow.com/api/… → :4000/… ──
    location /api/ {
        proxy_pass http://127.0.0.1:4000/;
        proxy_set_header Host $host;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
    }

    # ── Uploads served by the API ──
    location /uploads/ {
        proxy_pass http://127.0.0.1:4000;
        proxy_set_header Host $host;
    }

    # ── Socket.IO (websocket upgrade) ──
    location /socket.io/ {
        proxy_pass http://127.0.0.1:4000;
        proxy_http_version 1.1;
        proxy_set_header Upgrade $http_upgrade;
        proxy_set_header Connection "upgrade";
        proxy_set_header Host $host;
        proxy_read_timeout 300s;
    }

    # ── Next.js app ──
    location / {
        proxy_pass http://127.0.0.1:4177;
        proxy_set_header Host $host;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
    }
}
```

For the `real_ip` block, fetch current ranges once and generate the lines:

```bash
curl -s https://www.cloudflare.com/ips-v4 https://www.cloudflare.com/ips-v6 \
  | sed 's/^/set_real_ip_from /;s/$/;/' | sudo tee -a /etc/nginx/sites-available/bolipos
```

Enable:

```bash
ln -s /etc/nginx/sites-available/bolipos /etc/nginx/sites-enabled/
rm -f /etc/nginx/sites-enabled/default
nginx -t && systemctl reload nginx
```

## 10. Cloudflare settings

- **SSL/TLS → Overview:** encryption mode **Full (strict)**.
- **SSL/TLS → Edge Certificates:** Minimum TLS 1.2, always-on HTTPS.
- WebSockets are on by default — nothing to enable for `/socket.io/`.
- **Caching:** Cloudflare caches static assets by extension by default. Add a Cache Rule to **bypass cache for `/api/*` and `/socket.io/*`** (the `/_next/static/*` build assets SHOULD stay cached).

## 11. Smoke tests

```bash
# API reachable through nginx AND answering JSON (the #1 deployment mistake)
curl -s -o /dev/null -w "%{http_code} %{content_type}\n" https://pos.boliflow.com/api/health   # → 200 application/json
curl -s https://pos.boliflow.com/api/health | head -c 120                                       # → {"status":"ok",...}

# Login endpoint answers JSON
curl -s -X POST https://pos.boliflow.com/api/auth/login \
  -H 'Content-Type: application/json' \
  -d '{"email":"admin@boliflow.com","password":"admin123"}' | head -c 80                       # → {"accessToken":"...

# Web app
curl -s -o /dev/null -w "%{http_code}\n" https://pos.boliflow.com/login                        # → 200

# Built web bundle contains the production API URL (must list files, not empty)
grep -rl "pos.boliflow.com/api" ~/app/apps/web/.next/static | head -3
```

Then in a browser: open `https://pos.boliflow.com`, click **"Sign in with email instead"**, log in as `admin@boliflow.com` / `admin123`, change the password (admin sidebar → **Change Password**), create a tenant with an admin user, then log in as that tenant and run one POS sale + a settings save. Check "Online" in the top bar (socket connected).

## 12. Operations

| Task | How |
|---|---|
| **Logs** | `journalctl -u boliflow-api -f` / `journalctl -u boliflow-web -f` |
| **Restart** | `systemctl restart boliflow-api` (graceful SIGTERM drain, 30 s) |
| **Deploy an update** | `su - boliflow && cd ~/app && git pull && npm install && npm run build --workspace apps/api && npm run build --workspace apps/web && sudo systemctl restart boliflow-api boliflow-web` |
| **DB backup (nightly)** | cron as postgres: `pg_dump bolipos \| gzip > /var/backups/bolipos/db-$(date +\%F).sql.gz` (keep 14) |
| **App-data backup** | The in-app `/system/backups` module (JSON export + restore validation) — trigger monthly or before upgrades |
| **Uploads backup** | rsync `apps/api/public/uploads/` off-box daily |

## 13. Production checklist (mapping to `PROD-READINESS.md`)

- [x] helmet security headers, per-IP rate limiting, auth limiter (10/min), fail-fast config guard
- [x] Production CORS excludes localhost; `TRUST_PROXY=2` so rate limiters see real Cloudflare-client IPs
- [x] Prisma migration baseline exists (`0001_baseline`) — deploys use `migrate deploy`
- [x] Git repo initialized (commit 3265221) — set up a remote + CI when ready
- [ ] Rotate `JWT_SECRET` (generated in step 5) — done on this server; never reuse the dev value
- [ ] Change `admin123` after first login
- [ ] Scheduled DB backups (cron above)
- [ ] Optional: Sentry / structured logging when scaling

## 14. Troubleshooting

### `Unexpected token '<', "<!DOCTYPE "... is not valid JSON` on login

**Meaning:** the login call (`POST` to `NEXT_PUBLIC_API_URL + /auth/login`) returned an **HTML page** instead of JSON from the Nest API — the request did not reach the API. It most likely hit the Next.js web app (404/405 page), a Cloudflare challenge page, or an nginx error page.

Check in this order:

```bash
# 1) Does /api reach the Nest API and return JSON? (expect: 200 application/json)
curl -s -o /dev/null -w "%{http_code} %{content_type}\n" https://pos.boliflow.com/api/health
curl -s https://pos.boliflow.com/api/health

# 2) Does the login endpoint answer JSON? (expect: JSON with accessToken)
curl -s -X POST https://pos.boliflow.com/api/auth/login \
  -H 'Content-Type: application/json' \
  -d '{"email":"admin@boliflow.com","password":"admin123"}'

# 3) Is the API service running?
systemctl status bolipos-api --no-pager
journalctl -u bolipos-api -n 50 --no-pager

# 4) Is the nginx /api/ location loaded? (needs proxy_pass http://127.0.0.1:4000/; WITH trailing slash)
nginx -T | grep -A5 'location /api/'
```

**If step 1 returns HTML / 404** → nginx is not routing `/api/` to the API:
- make sure the site is enabled: `ln -s /etc/nginx/sites-available/bolipos /etc/nginx/sites-enabled/`
- `nginx -t && systemctl reload nginx`
- verify the `/api/` block with the trailing slash: `proxy_pass http://127.0.0.1:4000/;`
- verify the API is up on `127.0.0.1:4000` (step 3)

**If step 1 returns JSON but the browser still fails** → the web bundle was built without the right API URL.
`NEXT_PUBLIC_API_URL` is inlined **at build time**:

```bash
cd ~/app
cat apps/web/.env.local        # must contain NEXT_PUBLIC_API_URL=https://pos.boliflow.com/api
rm -rf apps/web/.next
npm run build --workspace apps/web
systemctl restart bolipos-web
```

Verify the built bundle actually contains the API URL:

```bash
grep -rl "pos.boliflow.com/api" apps/web/.next/static | head -3   # must list files
```

**If you're on Cloudflare:** make sure `/api/*` and `/socket.io/*` are NOT cached or challenged
(Cache Rule: bypass cache for those paths; turn off Bot Fight Mode / Under Attack Mode for the domain if enabled).

> Since the fix in this repo, the web app shows a clear message instead of the raw JSON parse error:
> *"API responded with HTTP 404 and an HTML page instead of JSON. The API is not reachable at … — check NEXT_PUBLIC_API_URL and the reverse-proxy /api route."*

### Login with the seeded platform admin

The seeded platform admin is **`admin@boliflow.com` / `admin123`** (no store ID needed):

1. On the login screen click **"Sign in with email instead"** (or enter store ID `000000` for the *BoliPOS Platform* tenant), enter the email + password.
2. You land on `/admin/tenants`. **Change the password immediately** via **Change Password** in the admin sidebar.
3. Create tenants from **+ Create Tenant** (name + initial admin user), then manage their users from the tenant's **Users** tab: add user, reset password, activate/deactivate, delete.
