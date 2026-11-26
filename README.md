# Dayline

A private queue for LinkedIn. You add images and captions, choose how many days they should cover, and the app publishes them to the LinkedIn profile you connect.

One post goes out per run. With 100 images and 100 days, that is one post a day. Fewer images over more days are spaced out. More images than days share a day.

## What you need

1. A [MongoDB Atlas](https://www.mongodb.com/atlas) database and its connection string.
2. A [LinkedIn app](https://www.linkedin.com/developers/apps) with these products:
   - Share on LinkedIn
   - Sign In with LinkedIn using OpenID Connect
3. The redirect URL from the Dayline setup screen added under the LinkedIn app’s Auth tab:
   `https://YOUR-HOST/api/auth/linkedin/callback`

## Environment

Copy `.env.example` to `.env.local` for your machine, or set the same names on the host.

| Name | Purpose |
| --- | --- |
| `MONGODB_URI` | Atlas connection string |
| `SITE_PASSWORD` | Password for opening Dayline |
| `SESSION_SECRET` | Signs the login cookie |
| `TOKEN_SECRET` | Encrypts the LinkedIn token in MongoDB |
| `CRON_SECRET` | Lets the hourly job call the publisher |
| `LINKEDIN_CLIENT_ID` | LinkedIn app client id |
| `LINKEDIN_CLIENT_SECRET` | LinkedIn app client secret |
| `LINKEDIN_REDIRECT_URI` | Exact redirect URL registered on the LinkedIn app |

Generate the secrets with `node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"`.

## Run locally

```bash
npm install
npm run dev
```

Open http://localhost:3000 and sign in with `SITE_PASSWORD`.

## Deploy

The source lives on GitHub. The live site needs a host that can run Next.js, because GitHub Pages cannot keep the LinkedIn token or talk to MongoDB.

Vercel, from this repository:

1. Import the GitHub repo at [vercel.com/new](https://vercel.com/new).
2. Add every variable from `.env.example`.
3. Set `LINKEDIN_REDIRECT_URI` to `https://YOUR-APP.vercel.app/api/auth/linkedin/callback` and add that same URL in the LinkedIn app.
4. Deploy. Vercel’s daily job runs at 09:15 Pakistan time and sends one due post.

LinkedIn access lasts about 60 days; reconnect from the Dayline page before it expires. To publish at the exact hour you pick, add a GitHub Action that calls `POST /api/cron/publish` with `Authorization: Bearer CRON_SECRET`. That file was left out of the first push because this GitHub login cannot upload workflow files.
