# Budget Deployment Guide — AUMSHOP

**For:** 100–200 users/month  
**Estimated monthly cost:** $1–8/month (vs. ~$40–60 on the full AWS stack)  
**Stack:** Neon (free Postgres) + Railway (backend) + S3 + CloudFront (frontend)

---

## Architecture Overview

```
                         INTERNET
             │                              │
  ┌──────────▼──────────┐       ┌──────────▼───────────┐
  │   CloudFront (CDN)   │       │   Railway             │
  │   aumshop.com         │       │   (NestJS backend)    │
  │   (Angular SPA)       │       │   api.aumshop.com     │
  └──────────┬──────────┘       └──────────┬───────────┘
             │                              │
  ┌──────────▼──────────┐       ┌──────────▼───────────┐
  │  S3 (frontend build) │       │   Neon PostgreSQL     │
  └─────────────────────┘       │   (free tier)         │
                                 └──────────┬───────────┘
                                            │
                         ┌──────────────────┼──────────────────┐
                 ┌───────▼────────┐                   ┌─────────▼────────┐
                 │ S3 (media)     │                   │ Brevo / Stripe / │
                 │ images/audio   │                   │ Google (external)│
                 └────────────────┘                   └──────────────────┘
```

| Piece | Service | Monthly Cost |
|-------|---------|--------------|
| Database | Neon free tier | $0 |
| Backend | Railway Hobby ($5/mo + usage) | ~$5–7 |
| Frontend | S3 + CloudFront | ~$1 |
| Media storage | S3 bucket | ~$0.25 |
| **Total** | | **~$6–8/month** |

---

## Step 0: Clean Up Existing AWS Resources (Stop the Bleeding)

Before setting up the new stack, delete/stop the resources that are costing you money.

### 0.1 Delete or Stop the RDS instance

1. Go to [RDS Console (eu-west-3)](https://eu-west-3.console.aws.amazon.com/rds/home?region=eu-west-3)
2. Select `aumshop-db`
3. Actions → **Delete**
4. Uncheck "Create final snapshot" (the data will be re-seeded on Neon)
5. Check "I acknowledge that upon instance deletion, automated backups, including system snapshots and point-in-time recovery, will no longer be available"
6. Type `delete me` and confirm

### 0.2 Delete the ALB (if created)

1. [EC2 → Load Balancers](https://eu-west-3.console.aws.amazon.com/ec2/home?region=eu-west-3#LoadBalancers)
2. Select `aumshop-alb` → Actions → **Delete**
3. Also delete the target group: EC2 → Target Groups → select `aumshop-backend-tg` → Actions → Delete

### 0.3 Delete the ECS Service and Cluster (if created)

1. [ECS Console](https://eu-west-3.console.aws.amazon.com/ecs/v2/home?region=eu-west-3)
2. Open `aumshop-cluster` → Services → select `aumshop-backend-service` → Delete (set desired count to 0 first if asked)
3. Once the service is deleted, delete the cluster itself

### 0.4 Keep these AWS resources (still needed)

- **S3 bucket `aumshop-media-paris`** — for product media (costs pennies)
- **S3 bucket `aumshop-frontend-paris`** — for frontend hosting (costs pennies)
- **CloudFront distribution** — for serving the frontend
- **IAM user `aumshop-s3-uploader`** — for media uploads from the backend
- **ECR repository** — you can delete this too since Railway builds from source

---

## Step 1: Create a Free PostgreSQL Database on Neon

### 1.1 Sign up

1. Go to [neon.tech](https://neon.tech) and sign up (GitHub or email)
2. You get a free project with:
   - 0.5 GB storage
   - Always-on compute (auto-suspends after 5 min of inactivity, wakes instantly)
   - Branching support

### 1.2 Create a project

1. Click **Create project**
2. Settings:
   - Name: `aumshop`
   - Region: **Europe (Frankfurt)** — closest to your Paris frontend
   - PostgreSQL version: **16** (or 15, both work)
3. Click **Create project**

### 1.3 Get the connection details

After creation, Neon shows you a connection string. Click **Show connection details** and note:

```
Host:     ep-xxxx-xxxx-123456.eu-central-1.aws.neon.tech
Database: neondb (or rename to singing_bowls_db)
Username: your-neon-username
Password: the generated password
Port:     5432
```

> **Important:** Neon requires SSL by default. Your backend already supports this via
> `DB_SSL=true` — perfect, no code changes needed.

### 1.4 Rename the default database (optional but cleaner)

In the Neon dashboard → **Databases** tab → create a new database named `singing_bowls_db`,
or just use the default `neondb` and set `DB_NAME=neondb` in your backend env.

### 1.5 Initialize the schema

From your Mac, run the backend once pointing at Neon to create all tables:

```bash
cd "/Users/isihag/Singing bowls complete/singing-bowls-backend"
```

Create a temporary `.env.neon-init` file:

```env
NODE_ENV=production
PORT=3000
DB_HOST=ep-xxxx-xxxx-123456.eu-central-1.aws.neon.tech
DB_PORT=5432
DB_USERNAME=your-neon-username
DB_PASSWORD=your-neon-password
DB_NAME=singing_bowls_db
DB_SSL=true
DB_SYNCHRONIZE=true
JWT_SECRET=temp-init-secret
JWT_REFRESH_SECRET=temp-init-secret-2
FRONTEND_URL=http://localhost:4200
BREVO_SMTP_USER=placeholder
BREVO_SMTP_KEY=placeholder
EMAIL_FROM=yusihag@gmail.com
EMAIL_FROM_NAME=AUMSHOP
```

Back up your current `.env`, swap in the Neon config, start the app once, then restore:

```bash
cp .env .env.local.backup
cp .env.neon-init .env
npm run build
npm run start:prod
```

Wait for `Application is running on: http://localhost:3000` — tables are created. Press **Ctrl+C**.

Now seed:

```bash
npm run seed:products
npm run seed:featured
npm run seed:admin
```

Restore your local env:

```bash
cp .env.local.backup .env
rm .env.neon-init .env.local.backup
```

You can verify in the Neon dashboard → **Tables** tab that the tables (users, products, orders, etc.) exist.

---

## Step 2: Deploy the Backend on Railway

### 2.1 Sign up

1. Go to [railway.app](https://railway.app) and sign up with GitHub
2. Railway gives you $5 of free usage on the Trial plan, then $5/month on the Hobby plan with $5 included usage (so it's basically $5/month flat for your traffic level)

### 2.2 Create a new project

1. Click **New Project** → **Deploy from GitHub repo**
2. Connect your GitHub account if not already connected
3. Select your repository (you'll need to push your backend to GitHub first — see 2.3 if not done)

### 2.3 Push your backend to GitHub (if not already there)

If your backend isn't on GitHub yet:

```bash
cd "/Users/isihag/Singing bowls complete/singing-bowls-backend"
```

```bash
git init
git add .
git commit -m "Initial backend commit"
```

Go to [github.com/new](https://github.com/new), create a private repo named `aumshop-backend`, then:

```bash
git remote add origin https://github.com/YOUR_USERNAME/aumshop-backend.git
git branch -M main
git push -u origin main
```

### 2.4 Configure the Railway service

Once Railway detects your repo, it will auto-detect the Dockerfile and start building.

Go to your service → **Variables** tab and add all environment variables:

| Variable | Value |
|----------|-------|
| `NODE_ENV` | `production` |
| `PORT` | `3000` |
| `DB_HOST` | `ep-xxxx-xxxx-123456.eu-central-1.aws.neon.tech` |
| `DB_PORT` | `5432` |
| `DB_USERNAME` | your Neon username |
| `DB_PASSWORD` | your Neon password |
| `DB_NAME` | `singing_bowls_db` |
| `DB_SSL` | `true` |
| `DB_SYNCHRONIZE` | `false` |
| `JWT_SECRET` | run `openssl rand -hex 32` locally and paste |
| `JWT_REFRESH_SECRET` | run `openssl rand -hex 32` (different value) |
| `JWT_EXPIRATION` | `15m` |
| `JWT_REFRESH_EXPIRATION` | `7d` |
| `STRIPE_SECRET_KEY` | your `sk_test_...` or `sk_live_...` |
| `STRIPE_PUBLISHABLE_KEY` | your `pk_...` |
| `STRIPE_WEBHOOK_SECRET` | from Stripe dashboard (set later in Step 4) |
| `GOOGLE_OAUTH_CLIENT_ID` | your Google client ID |
| `GOOGLE_OAUTH_CLIENT_SECRET` | your Google secret |
| `BREVO_SMTP_USER` | `9cc4eb001@smtp-brevo.com` |
| `BREVO_SMTP_KEY` | your Brevo SMTP key |
| `EMAIL_FROM` | `yusihag@gmail.com` |
| `EMAIL_FROM_NAME` | `AUMSHOP` |
| `AWS_ACCESS_KEY_ID` | from IAM user `aumshop-s3-uploader` |
| `AWS_SECRET_ACCESS_KEY` | from IAM user |
| `AWS_REGION` | `eu-west-3` |
| `AWS_S3_BUCKET` | `aumshop-media-paris` |
| `FRONTEND_URL` | `https://aumshop.com` (or your CloudFront URL for now) |
| `FREE_SHIPPING_THRESHOLD` | `200` |
| `STANDARD_SHIPPING_COST` | `8.50` |
| `THROTTLE_TTL` | `60` |
| `THROTTLE_LIMIT` | `100` |
| `ADMIN_EMAILS` | `yusihag@gmail.com` |

### 2.5 Configure networking

1. In your Railway service → **Settings** tab
2. Under **Networking** → click **Generate Domain** to get a free `*.up.railway.app` URL
3. Or add a **Custom Domain**: `api.aumshop.com`
   - Railway gives you a CNAME target
   - In your DNS (Route 53 or registrar), add: `api.aumshop.com` → CNAME → the Railway target
   - Railway handles SSL automatically

### 2.6 Verify the deployment

Once the build finishes (2–3 minutes), open:
```
https://your-app.up.railway.app/api/docs
```

You should see the Swagger UI. If you see it, the backend is live and connected to Neon.

### 2.7 Railway settings for cost optimization

In service → Settings:
- **Replicas:** 1 (default, keep it)
- **Restart policy:** On failure
- Railway bills by CPU/memory usage per minute. At your traffic (~200 users/month), expect $1–3 of actual compute usage on top of the $5 base

---

## Step 3: Update the Frontend

### 3.1 Update the production API URL

Edit `Singing bowls website/src/environments/environment.prod.ts`:

```typescript
export const environment = {
  production: true,
  defaultLanguage: 'en',
  builderApiKey: 'f2d5eaa2155e48249fe4b4eec7d264f0',
  apiUrl: 'https://api.aumshop.com/api/v1',  // or https://your-app.up.railway.app/api/v1
  stripePublishableKey: 'pk_live_your_actual_key',
  googleClientId: '850441217310-af76tuth9mj0e27kr6ipf2o2nj8dvrpp.apps.googleusercontent.com',
  paypalClientId: 'your-paypal-client-id',
  recaptchaSiteKey: 'your-recaptcha-site-key',
};
```

### 3.2 Build and deploy the frontend

```bash
cd "/Users/isihag/Singing bowls complete/Singing bowls website"
npm install
npm run build
```

Upload to S3 (same as before):

```bash
aws s3 sync "dist/singing-bowls-website/browser/" s3://aumshop-frontend-paris --region eu-west-3 --delete --cache-control "public, max-age=31536000" --exclude "index.html"
```

```bash
aws s3 cp "dist/singing-bowls-website/browser/index.html" s3://aumshop-frontend-paris/index.html --region eu-west-3 --cache-control "no-cache, no-store, must-revalidate"
```

Invalidate CloudFront cache:

```bash
aws cloudfront create-invalidation --distribution-id YOUR_DISTRIBUTION_ID --paths "/*"
```

---

## Step 4: Wire Up External Services

### 4.1 Update CORS (already handled)

The `FRONTEND_URL` env var on Railway controls CORS. Set it to your frontend domain(s):
```
FRONTEND_URL=https://aumshop.com,https://www.aumshop.com
```

### 4.2 Update Stripe webhook

1. [Stripe Dashboard → Webhooks](https://dashboard.stripe.com/webhooks)
2. Add or update the endpoint URL to: `https://api.aumshop.com/api/v1/payments/webhook`
   (or your Railway URL: `https://your-app.up.railway.app/api/v1/payments/webhook`)
3. Events: `payment_intent.succeeded`, `payment_intent.payment_failed`
4. Copy the signing secret (`whsec_...`) → update `STRIPE_WEBHOOK_SECRET` in Railway variables

### 4.3 Update Google OAuth origins

[Google Cloud Console](https://console.cloud.google.com/) → APIs & Services → Credentials → your OAuth Client:
- **Authorized JavaScript origins:** add your frontend domain (`https://aumshop.com`)
- No redirect URI needed (token-based flow)

### 4.4 Update S3 CORS (if using a new API domain)

If your Railway URL differs from the original ALB URL, the S3 CORS is already set to `"*"` for allowed origins, so no change needed.

---

## Step 5: Final Testing Checklist

- [ ] `https://your-app.up.railway.app/api/docs` loads (Swagger UI)
- [ ] `https://aumshop.com` (or CloudFront URL) loads the frontend
- [ ] Products list shows data (seeded from Step 1)
- [ ] No CORS errors in browser console
- [ ] Register + login (email) works
- [ ] Google sign-in works
- [ ] Add to cart + Stripe checkout works
- [ ] Admin login works (`admin.test@aumshop.local` / `AdminTest@12345`)
- [ ] Media uploads work (confirms S3 credentials)
- [ ] Order confirmation email arrives (Brevo)

---

## Step 6: Ongoing Maintenance

### Redeploy the backend

Just push to your GitHub `main` branch — Railway auto-deploys:

```bash
cd "/Users/isihag/Singing bowls complete/singing-bowls-backend"
git add .
git commit -m "your changes"
git push
```

Railway builds and deploys automatically in ~2 minutes. Zero downtime.

### Redeploy the frontend

Same as before (Step 3.2) — build locally, sync to S3, invalidate CloudFront.

### Monitor costs

- **Railway:** Dashboard shows real-time usage. At your traffic, expect $5–7/month total.
- **Neon:** Dashboard shows storage usage. You have 0.5 GB free — more than enough for 200 users.
- **AWS (S3 + CloudFront):** Check the billing console monthly. Expect < $2.

### Database backups

Neon includes automatic point-in-time recovery on the free tier (last 7 days of history).
No manual snapshots needed.

---

## Comparison: Old vs New

| | Old (Full AWS) | New (Budget) |
|--|----------------|--------------|
| Database | RDS db.t3.micro ($0–15/mo) | Neon free tier ($0) |
| Backend compute | ECS Fargate ($15/mo) | Railway ($5–7/mo) |
| Load balancer | ALB ($18/mo) | Not needed ($0) |
| SSL for API | ACM + ALB | Railway auto-SSL ($0) |
| Frontend | S3 + CloudFront (~$1) | Same ($1) |
| Media | S3 (~$0.25) | Same ($0.25) |
| **Total** | **~$40–60/mo** | **~$6–8/mo** |

---

## Troubleshooting

**Railway build fails**
- Check the build logs in Railway dashboard. Most common: missing env vars or Node version issues.
- The Dockerfile uses `node:20-alpine` which Railway handles well.

**Database connection error on Railway**
- Confirm `DB_HOST` is the full Neon hostname (starts with `ep-`)
- Confirm `DB_SSL=true` — Neon requires SSL
- Check Neon dashboard → **Monitoring** to see if connections are arriving

**CORS errors in browser**
- `FRONTEND_URL` on Railway must exactly match the browser origin (including `https://`)
- Multiple origins: separate with commas, no spaces

**Neon database suspends / slow first request**
- Neon free tier suspends compute after 5 minutes of inactivity
- First request after suspension takes ~0.5–1 second (cold start)
- This is fine for 100–200 users/month — subsequent requests are instant

**Railway app sleeps?**
- Railway Hobby plan does NOT sleep (unlike the old free tier). Your app runs 24/7.
- If on the Trial plan (before paying), there may be limits — upgrade to Hobby ($5/mo) for always-on.

**Schema changes**
- Same approach: write manual SQL and apply via Neon's **SQL Editor** in the dashboard, or connect with `psql`:
  ```bash
  psql "postgresql://user:password@ep-xxxx.eu-central-1.aws.neon.tech/singing_bowls_db?sslmode=require"
  ```
