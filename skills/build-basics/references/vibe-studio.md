# The Vibe Studio — the cloud platform

The `facilio` CLI **builds and deploys**; the **Vibe Studio** (web app) is where people **manage, publish, share, and configure** their apps. The two are complementary: the agent does the building from the shell, the user does the going-live and sharing in the Studio. A business user visits the Studio to see their apps, click **Publish**, and choose who can open them.

## Regions & URLs

The Studio is region-specific — use the URL that matches the account's region (`facilio whoami` shows the region):

| Region | Studio URL |
|--------|-----------|
| US | `us.vibes.facilio.studio` |
| Australia | `au.vibes.facilio.studio` |
| UAE | `ae.vibes.facilio.studio` |
| UK | `uk.vibes.facilio.studio` |

**Not supported:** Azure US, Azure UAE, Oracle Saudi Arabia. If a customer is on one of those platforms, Vibe apps can't be hosted there — say so plainly rather than pointing them at a Studio URL that won't work.

The Studio home ("Build an app that…") can also launch a coding agent ("Open in Claude" / "Edit with"), which is where this plugin takes over.

**App detail page URL format:** `https://<region>.vibes.facilio.studio/apps/<appId>/<tab>` — e.g. `https://us.vibes.facilio.studio/apps/41df184b952a4546bf8a5f07ba93abe8/overview`. Tabs: `overview`, `deploys`, `extensions`, `functions`, `jobs`, `webhooks`, `agents`, `settings`. To point a user straight at where they publish or share, link them to their app's `overview` tab.

## Preview → Publish (going live) — the load-bearing flow

- **Every `facilio vibe deploy` lands on the PREVIEW URL only.** Nothing the CLI or the agent does makes an app live.
- **To go live, the user publishes in the Studio:** open the region Studio → **Vibes** → the app → click **Publish** (top-right). It's a deliberate human action — the agent cannot do it and must never claim it did.
- Each app's **Overview** tab shows status (Draft / Published), link name, owner, and recent deploys.

Hand-off line for a business user: *"It's on a private preview link. When you're happy, open your app in the Vibe Studio and click **Publish** to push it live to your team — that switch is yours."*

## Sharing & access — who can open the app

The **Share** dialog (per app) sets **General access**:

- **Private** — only you.
- **Anyone** — anyone with the link.
- **People at your organization** — everyone in the org, or specific people you add.
- **Tenants / Clients / Vendors** — Facilio portal audiences (e.g. a tenant self-service app → share with **Tenants**).
- **Only specific people** — an explicit list.

Pick the **narrowest** audience that fits the app's purpose. A tenant portal goes to Tenants; an internal ops tool goes to the organization; a vendor-onboarding app goes to Vendors.

## Extensions tab (per app)

- **Database** — the app's dedicated managed Postgres (shows schema / role / user). Same store the `facilio vibe db` commands manage.
- **Connected App** — a toggle that makes the app **run natively inside Facilio** (surfaced in the Facilio product UI). **Irreversible — "can't be turned off once enabled."** Done with this Studio toggle or `facilio vibe app connect`. See `build-connected-app-setup`.
- **Connection** — exposes the app as a **reusable Facilio connection** so other products/apps integrate with it. Register/refine the actions with the CLI (`facilio vibe connection`); the panel here is just a **visibility toggle** that makes the connection visible to others. See `build-connection`.

> Ignore any "coming soon" wording still shown on these Studio panels — those labels are stale; the capabilities are live.

## Functions / Jobs / Webhooks / Agents tabs

Functions and Jobs mirror the CLI (`facilio vibe function` / `jobs`) — a visual view of what the CLI manages. The **Webhooks** tab lists the app's incoming webhooks with a **Copy URL** menu (Production / Preview / Regenerate URL…), a **Logs** viewer, and **Delete**; creating a webhook or changing what it runs stays on the CLI (`facilio vibe webhooks` — see `build-webhooks`). When a business user must paste a webhook URL into another system, point them here. The **Agents** tab is the app's AI-agents surface (**planned**, not GA yet — see `build-ai-agents`).

## Settings tab

- **App details** — display name + description.
- **Agent user** — Vibe provisions a **dedicated agent user per app**; its email address is shown here. It runs backend, connection, scheduled-job, and webhook actions on the app's behalf (for public flows, jobs, and incoming webhooks), and is the "app's dedicated public user" that scheduled jobs and webhook handlers run as (see `build-jobs`, `build-webhooks`).

  **⚠️ Give the agent user CMMS access before a public app can read/write Facilio data.** When a public Vibe app needs to pull from or push into the Facilio CMMS (create/update work orders, read assets, etc.) on the app's behalf — not as an individual signed-in user — that traffic runs as this **agent user**. So an admin must **add the agent user as a user in the Facilio CMMS and grant it roles/permissions** for exactly what the app should do. **The agent user's permissions are the app's capability ceiling** — the app can do in CMMS only what its agent user is allowed to do. Grant **least privilege**: only the permissions the app actually needs (e.g. read assets + create work orders), nothing more. If a public app's CMMS calls return empty or "permission denied," this grant is almost always the missing step. (Copy the agent user's email from this Settings panel to add it in CMMS.)
- **Allowed domains (CSP)** — **only listed domains can load** inside the app (scripts, styles, images, fonts); everything else is blocked. The app's own origin is always allowed. These public CDNs are also always allowed, with no entry needed: `unpkg.com`, `cdnjs.cloudflare.com` (Cloudflare cdnjs), `cdn.jsdelivr.net` (jsDelivr), `cdnjs.facilio.com`, and `static.facilio.com`. **Build gotcha:** if the app pulls an external font, CDN script, or image and it renders blank/broken, add that domain here. Prefer bundling assets locally so there's nothing to allowlist.
- **Danger zone** — **Delete app** (permanent: removes the app, its data, and deploys).

## Common Errors

| Symptom | Cause | Fix |
|---------|-------|-----|
| "I deployed but my team can't see the change" | Deploy only reaches preview | Open the app in the Studio and click **Publish** |
| Public app's CMMS reads/writes return empty or "permission denied" | The app's **agent user** has no CMMS access | Add the agent user (email in Settings) as a CMMS user with least-privilege roles for what the app needs |
| App can't be found in the Studio | Wrong region URL | Use the URL matching the account region (`facilio whoami`) |
| External font / script / image not loading, app renders blank | Blocked by CSP | Add the domain under **Settings → Allowed domains**, or bundle the asset locally |
| Wrong audience can (or can't) open the app | Share access set too wide/narrow | Adjust **Share → General access** (Private / Org / Tenants / Clients / Vendors / specific) |
| Vibe won't host on this platform | Azure US / Azure UAE / Oracle Saudi Arabia | Not supported — no Studio for those platforms |
| Enabled Connected App by mistake | Connected App is irreversible | It can't be turned off once enabled — create a fresh app if you need it un-enabled |
