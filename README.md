# Record label website

Plain Node.js (22.5 or newer) with its built-in SQLite, plus [Lenis](https://github.com/darkroomengineering/lenis)
for smooth scrolling, [GSAP](https://gsap.com) for animations
and [busboy](https://github.com/mscdex/busboy) for uploads.

```bash
npm install     # once
npm run admin   # create your admin login
npm start       # http://localhost:3000
npm test
```

`npm run seed` makes demo accounts in an empty database (local testing only).

## Hero video

Save a video as `public/hero.mp4` and it replaces the big logo at the top of the home page.
Keep it short, silent and small (under about 8 MB) so the page loads quickly.

## Settings

- Site name: `SITE_NAME` environment variable, or edit `config.js`.
- Prices, limits, royalty rates: `config.js`.
- `NODE_ENV=production` turns on secure (HTTPS-only) cookies. `PORT`, `HOST`, `DATA_DIR` are also supported.

Everything saved (database, cover art, audio) lives in `data/`. Back it up.

## How billing works today

Users request a plan; you collect payment yourself and press **Payment received** on their admin page.
Press it again each month. A missed renewal ends the plan after 7 days.
When an Artist plan ends, its songs are queued as `takedown_pending` for you to remove.

## Putting it online (Render)

1. Push this folder to a private GitHub repository.
2. On render.com choose **New > Blueprint** and pick that repository. `render.yaml` does the setup.
3. When it is live, open the service's **Shell** tab and run `npm run admin` to create your login.
4. Add your domain under **Settings > Custom Domains**.

The hosted site starts with an empty database, so the local demo accounts are not copied.

## Still missing

- Card payments (for example Stripe) in place of the manual button.
- Email: password reset, and replies to visitors who aren't logged in.
- Terms of service and a privacy policy.
- Automatic backups of the `/var/data` disk beyond what the host provides.

## LabelCaster (later)

Plan rules are in `lib/billing.js`, separate from the web pages. An API for LabelCaster would go in
`routes/api.js`: list releases by status, and update a status.
