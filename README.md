# MKF DIGITAL
Digital-services platform by MKF Innovations. Plain HTML, CSS and JavaScript on Cloudflare Workers + D1.
No folders to create: upload every file to the top level of your repository.

## Put it online (all in the browser, free plan)
1. **Unzip** the download on your device. GitHub does not unzip for you.
2. On GitHub create a **private** repository. Choose *Add file > Upload files*, drag in all the files, then *Commit changes*.
3. In the Cloudflare dashboard open **Workers & Pages > Create > Import a repository**, connect GitHub and pick the repository.
4. Use project name **mkf-digital** (it must match `name` in wrangler.jsonc). Leave the build command empty and the deploy command as `npx wrangler deploy`. Deploy.
5. The D1 database is created automatically; the tables are created on the first visit.

If the deploy fails on the database: open **Storage & Databases > D1 > Create**, name it `mkf-digital-db`, copy its ID, and on GitHub edit wrangler.jsonc so the line reads
`"d1_databases": [{ "binding": "DB", "database_name": "mkf-digital-db", "database_id": "PASTE-ID" }]`

## Create your administrator account
1. In Cloudflare open your Worker > **Settings > Variables and Secrets > Add**.
2. Type **Secret**, name `SETUP_TOKEN`, value: a long random phrase of 12+ characters that you invent. Deploy.
3. Visit `https://YOUR-SITE/admin`, enter that code, a username and a password (12+ characters).
4. Delete the `SETUP_TOKEN` secret afterwards. Setup is refused once an administrator exists.

Never write the code or password into any file on GitHub.

**Forgot the password?** In D1 > your database > Console run `DELETE FROM admin_sessions;` then `DELETE FROM admin_users;`, add `SETUP_TOKEN` again and repeat the steps above. Projects are not affected.

## First things to do in the dashboard
Website Content: add your email, phone, WhatsApp (international format, +964...) and social links.
Manage Categories: adjust the four starting categories or add new ones. Portfolio: add your work.
New requests and contact messages appear in the dashboard only; no email or phone notification is sent.

## File storage: D1 now, R2 optional
R2 has a free allowance but Cloudflare asks for a payment method to enable it, so it is **off**.
Files are stored privately in D1: up to 3 files, 5 MB total per request; the free database holds 500 MB in all.
Download and then delete old files to free space.

To use R2 later: enable R2, create a **private** bucket `mkf-digital-files` (no public access), then in wrangler.jsonc add a comma after the `d1_databases` line and uncomment `r2_buckets`. New uploads go to R2 (10 MB per request); keep R2 enabled afterwards. Usage above R2's free allowance is billed.

## Free-plan limits
100,000 Worker requests a day and 10 ms CPU per request. D1: 500 MB per database, with daily read/write limits.
If large uploads fail with "Error 1102", the CPU limit was hit: lower the size in `maxBytes` in files.js.
A free `*.workers.dev` address is included. A custom domain name costs money.

## How it is built
| Part | Files |
|---|---|
| Public pages | index.html, services.html, service.html, contact.html, 404.html, site.js, styles.css |
| Admin | admin.html, admin.js, admin-content.js, admin.css |
| Languages | lang-en.js, lang-ckb.js, lang-ar.js, common.js |
| API | worker.js (router), public-api.js, admin-api.js, auth.js, files.js, util.js |
| Database | 0001_init.sql |
| Deployment | wrangler.jsonc, package.json, build.js (copies website files into public/), _headers |

**Database:** admin_users, admin_sessions, rate_limits, categories, translations, projects, files (attachments, deliverables, images), file_chunks, status_history, notes, financials, settings, portfolio, messages.

**Security:** password stretched with PBKDF2 (310,000 rounds) in the browser and stored as a salted hash; HttpOnly Secure SameSite=Strict cookie, 8-hour sessions; every /api/admin route checks the session; CSRF token and origin check; rate limits; prepared statements; text-only DOM rendering and a Content Security Policy; file extension, signature and size checks; files downloadable only by the admin. Uploads are **not virus scanned**: treat client files with care.

**Languages:** interface text lives in the three lang files (edit the value, keep the key). Your content is entered per language in the dashboard. Kurdish and Arabic switch to right-to-left automatically.

**Changing the database later:** the Worker applies 0001_init.sql only to an empty database. Run later changes in the D1 Console.

**Adding a new website file:** also add its name to the list in build.js.

**Developers:** `npm install`, put `SETUP_TOKEN=...` in `.dev.vars` (do not commit it), `npm run dev`.
