# 9to5 Music

The animated 9to5 music distribution website and private artist workspace. Includes pricing, release drafts and uploads, artist and label rosters, member management, a release review queue and support conversations.

## Development

Use Node 24 and npm. From the root of the repository, run these commands to install dependencies, check the login and dashboard workflows, and build the app.

```sh
npm ci
node tests/login.cjs
node tests/workflows.cjs
npm run build
```

Initialize a fresh local D1 database once, then start the development server.

```sh
for migration in drizzle/*.sql; do
  node --import ./scripts/sites-env.mjs ./node_modules/wrangler/bin/wrangler.js d1 execute DB --local --config dist/server/wrangler.json --persist-to .wrangler/state --file "$migration" || exit 1
done
npm run dev
```

Use the loopback address printed by the development server. Local development uses the starter's simulated account. Tests run with fictional identities and isolated storage.

## Hosting

The production build is a Vinext Worker. It needs D1 (DB), R2 (BUCKET), a trusted ChatGPT Sites sign-in gateway and the ADMIN_EMAIL environment secret. The hosting project ID, credentials, user files, and production records are deliberately excluded. Configure a deployment target separately. Do not expose the Worker directly to the internet without an authentication gateway that verifies identity and replaces any client-supplied identity headers.

The source is suitable for GitHub version control. GitHub Pages cannot run the server routes. A GitHub push does not update the existing live deployment.

## Integration status

Plan approvals, release reviews, and takedowns are manual. No payment processor or Labelcaster connection is included. The homepage chart is illustrative. Pre-save links and contract tools are planned.

## Request limits

Each signed-in account can make 60 write requests per minute and upload up to 2 GiB per UTC day. Attempts count toward these limits. Files are limited to 10 MiB for art and 90 MiB for audio.

## GitHub Pages preview

The `docs/` directory is a standalone preview with sample releases and a royalty calculator. To regenerate it after changing the design, run `node preview/build.mjs` after installing dependencies and commit the generated files with the changes. For GitHub Pages, choose **Deploy from a branch**, **main**, **/docs**. Once enabled, Pages publishes changes to that folder. No sign-in, uploads, payments, or live API requests run in the preview.

## Production domain

For the full application, connect the domain to a host that runs the Worker with the bindings and identity gateway described above. For automatic deployment, configure a build integration with that host for the main branch. Keep any credentials in the host's secret store. Registration of the domain alone does not deploy the application.
