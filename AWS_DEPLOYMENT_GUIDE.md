# AWS Deployment Guide — AUMSHOP (Singing Bowls)

**For:** Complete AWS beginner
**Target Region:** Paris (eu-west-3)
**Your Current AWS Account Region:** India (ap-south-1) — we'll just switch the console dropdown
**Project:** Angular 20 frontend + NestJS 10 backend + PostgreSQL

> This guide was written by reading the actual source code. Specific behaviors that
> affect deployment (how the database schema is created, how CORS works, how S3
> credentials are read) are called out explicitly so you don't hit surprises.

---

## Table of Contents

1. [Architecture Overview](#1-architecture-overview)
2. [Critical Facts About This Codebase (read first)](#2-critical-facts-about-this-codebase-read-first)
3. [AWS Account Setup & Region Change](#3-aws-account-setup--region-change)
4. [Install Required Tools on Your Mac](#4-install-required-tools-on-your-mac)
5. [Step 1: Create the PostgreSQL Database (RDS)](#5-step-1-create-the-postgresql-database-rds)
6. [Step 2: Create S3 Bucket for Media](#6-step-2-create-s3-bucket-for-media)
7. [Step 3: Create an IAM User for S3 Uploads](#7-step-3-create-an-iam-user-for-s3-uploads)
8. [Step 4: Initialize the Database Schema & Seed Data](#8-step-4-initialize-the-database-schema--seed-data)
9. [Step 5: Push the Backend Image to ECR](#9-step-5-push-the-backend-image-to-ecr)
10. [Step 6: Deploy the Backend (ECS Fargate + ALB)](#10-step-6-deploy-the-backend-ecs-fargate--alb)
11. [Step 7: Deploy the Frontend (S3 + CloudFront)](#11-step-7-deploy-the-frontend-s3--cloudfront)
12. [Step 8: Custom Domain & SSL](#12-step-8-custom-domain--ssl)
13. [Step 9: Wire Up CORS, OAuth, Stripe](#13-step-9-wire-up-cors-oauth-stripe)
14. [Step 10: Final Testing](#14-step-10-final-testing)
15. [Monthly Cost Estimate](#15-monthly-cost-estimate)
16. [Maintenance & Updates](#16-maintenance--updates)
17. [Troubleshooting](#17-troubleshooting)

---

## 1. Architecture Overview

```
                            INTERNET
              │                              │
   ┌──────────▼──────────┐       ┌──────────▼───────────┐
   │   CloudFront (CDN)   │       │  Application Load     │
   │   aumshop.com        │       │  Balancer (HTTPS)     │
   │   (Angular SPA)      │       │  api.aumshop.com      │
   └──────────┬──────────┘       └──────────┬───────────┘
              │                              │
   ┌──────────▼──────────┐       ┌──────────▼───────────┐
   │  S3 (frontend build)│       │  ECS Fargate          │
   └─────────────────────┘       │  (NestJS container)   │
                                  └──────────┬───────────┘
                                             │
                          ┌──────────────────┼──────────────────┐
                  ┌───────▼────────┐ ┌───────▼──────┐  ┌─────────▼────────┐
                  │ RDS PostgreSQL │ │ S3 (media)   │  │ Brevo / Stripe / │
                  │                │ │ images/audio │  │ Google (external)│
                  └────────────────┘ └──────────────┘  └──────────────────┘
```

| Piece | AWS Service | Role |
|-------|-------------|------|
| Frontend hosting | S3 + CloudFront | Serves the compiled Angular SPA globally over HTTPS |
| Backend API | ECS Fargate | Runs the NestJS Docker container (no servers to manage) |
| API entry point | Application Load Balancer | HTTPS termination + routes traffic to the container on port 3000 |
| Database | RDS PostgreSQL 15 | Managed Postgres with automated backups |
| Media storage | S3 bucket | Product images, audio, video uploaded via the media module |
| Container registry | ECR | Stores your backend Docker image |

---

## 2. Critical Facts About This Codebase (read first)

These come straight from the source and change how you deploy. Skipping these is the
most common reason a deploy "succeeds" but the app doesn't work.

> The codebase has been updated with AWS-friendly, opt-in environment flags
> (`DB_SSL`, `DB_SYNCHRONIZE`, comma-separated `FRONTEND_URL`). Defaults are unchanged, so
> local development still works exactly as before. The facts below reflect the updated code.

**A. Production does not auto-create the database schema (by default).**
In `src/app.module.ts`, schema auto-sync is always on in development, and otherwise opt-in
via `DB_SYNCHRONIZE=true`. There are also **no TypeORM migration files** in the repo (the
`migrations/` folder only holds 3 manual `.sql` patches), so `npm run migration:run` does
nothing useful. 👉 **To create the schema on a fresh RDS database, run the backend once with
`DB_SYNCHRONIZE=true`** (Step 4), then turn it back off. Never leave it on in steady-state
production — it can alter/drop columns.

**B. CORS allows localhost, `*.trycloudflare.com`, and the `FRONTEND_URL` origin(s).**
In `src/main.ts`, `FRONTEND_URL` now accepts a **comma-separated list**, so you can allow
both apex and www: `https://aumshop.com,https://www.aumshop.com`. Each value must still
**exactly** match a browser origin (scheme + host, trailing slashes are ignored). A bare
CloudFront domain that isn't in the list will be **blocked**.

**C. Database connection uses individual `DB_*` variables, not `DATABASE_URL`.**
The code reads `DB_HOST`, `DB_PORT`, `DB_USERNAME`, `DB_PASSWORD`, `DB_NAME`. Setting
`DATABASE_URL` has no effect.

**D. SSL to the database is opt-in via `DB_SSL=true`.**
RDS PostgreSQL 15 ships with `rds.force_ssl = 1` by default. Set `DB_SSL=true` in the backend
env and TypeORM will connect over SSL (`rejectUnauthorized: false`, which is fine for RDS's
managed certs). No RDS parameter-group change is needed. Leave `DB_SSL` unset for local
Postgres.

**E. S3 media uploads use `AWS_ACCESS_KEY_ID` / `AWS_SECRET_ACCESS_KEY` when provided.**
`src/media/media.service.ts` now only passes explicit credentials when both are set; if they
are omitted it falls back to the ECS task role automatically. This guide uses an explicit IAM
user (Step 3) because it's simpler for a beginner, but attaching an S3 policy to the task role
also works.

**F. Google sign-in is ID-token based, not redirect based.**
The frontend obtains a Google ID token and POSTs it to `/api/v1/auth/google`. There is **no**
server-side Google callback route. So in Google Cloud Console what matters is **Authorized
JavaScript origins** (your frontend domain). `GOOGLE_OAUTH_CALLBACK_URL` is in `.env.example`
but is not used by the current flow — you can leave it at a placeholder.

**G. Key fixed paths/values from the code:**
- Global API prefix: `api/v1` → all endpoints live under `/api/v1/...`
- Swagger docs: `/api/docs`
- Stripe webhook: `POST /api/v1/payments/webhook`
- Backend listens on `PORT` (default `3000`)
- Frontend build output: `dist/singing-bowls-website/browser/`

---

## 3. AWS Account Setup & Region Change

Your account "being in India" only sets the default console region. You can deploy to any
region — no migration needed.

1. Log in to the [AWS Console](https://console.aws.amazon.com).
2. Top-right region dropdown → select **Europe (Paris) eu-west-3**.
3. Everything you create from now on lives in Paris.

> One exception: the SSL certificate for CloudFront must be created in **us-east-1**
> (Step 8). That's a CloudFront requirement, not a mistake.

---

## 4. Install Required Tools on Your Mac

```bash
# Homebrew (skip if you already have it)
/bin/bash -c "$(curl -fsSL https://raw.githubusercontent.com/Homebrew/install/HEAD/install.sh)"
```
```bash
brew install awscli
```
```bash
brew install --cask docker
```
```bash
brew install postgresql@15   # gives you the psql client for Step 4
```

Open **Docker Desktop** from Applications and wait until it says "running". Then verify:

```bash
aws --version
```
```bash
docker --version
```

### Configure the AWS CLI

1. AWS Console → your name (top-right) → **Security credentials**.
2. **Access keys** → **Create access key** → choose "Command Line Interface (CLI)" → create.
3. Copy the **Access Key ID** and **Secret Access Key**.

```bash
aws configure
```
```
AWS Access Key ID: <paste>
AWS Secret Access Key: <paste>
Default region name: eu-west-3
Default output format: json
```

Find and note your **AWS account ID** (you'll need it for ECR):

```bash
aws sts get-caller-identity --query Account --output text
```

---

## 5. Step 1: Create the PostgreSQL Database (RDS)

> No custom parameter group is needed — the backend connects over SSL when you set
> `DB_SSL=true` (Fact D), which satisfies RDS's default `rds.force_ssl=1`.

### 5.1 Create the database

1. [RDS Console](https://eu-west-3.console.aws.amazon.com/rds/home?region=eu-west-3) → **Create database** → **Standard create**.
2. Settings:

| Setting | Value |
|---------|-------|
| Engine | PostgreSQL |
| Version | PostgreSQL 15.x |
| Template | **Free tier** |
| DB instance identifier | `aumshop-db` |
| Master username | `postgres` |
| Master password | strong password (save it) |
| Instance class | db.t3.micro |
| Storage | 20 GB gp3, autoscaling to 100 GB |
| Public access | **Yes** (temporary, for Step 4 from your Mac) |
| VPC security group | Create new → `aumshop-db-sg` |
| Initial database name | `singing_bowls_db` |
| Backup retention | 7 days |

3. **Create database** (5–10 min). When status is **Available**, copy the **Endpoint**
   (e.g. `aumshop-db.xxxxx.eu-west-3.rds.amazonaws.com`).

### 5.2 Temporarily allow your Mac to connect

1. Open security group `aumshop-db-sg` → **Edit inbound rules**.
2. Add: Type **PostgreSQL (5432)**, Source **My IP**.
3. Save. (We tighten this in Step 6, section 10.6.)

---

## 6. Step 2: Create S3 Bucket for Media

1. [S3 Console](https://s3.console.aws.amazon.com/s3/home?region=eu-west-3) → **Create bucket**.
2. Name: `aumshop-media-paris` (add random chars if taken). Region: **eu-west-3**.
3. **Uncheck** "Block all public access" (product media must be publicly readable). Acknowledge.
4. Create.

**Bucket policy** (Permissions → Bucket policy → Edit) — replace the bucket name:

```json
{
  "Version": "2012-10-17",
  "Statement": [
    {
      "Sid": "PublicReadGetObject",
      "Effect": "Allow",
      "Principal": "*",
      "Action": "s3:GetObject",
      "Resource": "arn:aws:s3:::aumshop-media-paris/*"
    }
  ]
}
```

**CORS** (Permissions → CORS → Edit):

```json
[
  {
    "AllowedHeaders": ["*"],
    "AllowedMethods": ["GET", "PUT", "POST"],
    "AllowedOrigins": ["*"],
    "ExposeHeaders": ["ETag"]
  }
]
```

---

## 7. Step 3: Create an IAM User for S3 Uploads

The backend uploads media using explicit AWS keys (Fact E). Create a dedicated user:

1. [IAM Console](https://console.aws.amazon.com/iam/home#/users) → **Create user** → name `aumshop-s3-uploader`.
2. Do **not** give console access.
3. **Permissions** → Attach policies directly → **Create inline policy** → JSON
   (replace the bucket name):

```json
{
  "Version": "2012-10-17",
  "Statement": [
    {
      "Effect": "Allow",
      "Action": ["s3:PutObject", "s3:DeleteObject", "s3:GetObject"],
      "Resource": "arn:aws:s3:::aumshop-media-paris/*"
    }
  ]
}
```

4. Create the user, then open it → **Security credentials** → **Create access key** →
   "Application running outside AWS" → save the **Access Key ID** and **Secret Access Key**.
   These become `AWS_ACCESS_KEY_ID` / `AWS_SECRET_ACCESS_KEY` in the backend env (Step 6).

---

## 8. Step 4: Initialize the Database Schema & Seed Data

The schema isn't auto-created in production by default (Fact A). Do a one-time init from your
Mac using the new `DB_SYNCHRONIZE` / `DB_SSL` flags — no need to disturb your local `.env`.

```bash
cd "/Users/isihag/Singing bowls complete/singing-bowls-backend"
```
```bash
npm install
```

Create a temporary env file that points at RDS, `.env.rds-init`:

```env
NODE_ENV=production
PORT=3000
DB_HOST=aumshop-db.xxxxx.eu-west-3.rds.amazonaws.com
DB_PORT=5432
DB_USERNAME=postgres
DB_PASSWORD=your-rds-password
DB_NAME=singing_bowls_db
DB_SSL=true
DB_SYNCHRONIZE=true
JWT_SECRET=temp-init-secret
JWT_REFRESH_SECRET=temp-init-secret-2
FRONTEND_URL=http://localhost:4200
```

> `DB_SYNCHRONIZE=true` tells TypeORM to create all tables on boot; `DB_SSL=true` satisfies
> RDS's forced SSL. We only use this file for the init + seed, then delete it.

The app reads `.env`, so temporarily swap it in (we restore it right after):

```bash
cp .env .env.local.backup
```
```bash
cp .env.rds-init .env
```
```bash
npm run build
```
```bash
npm run start:prod
```

Watch for `Application is running on: http://localhost:3000` — that means the tables were
created on RDS. Press **Ctrl+C** to stop.

Now seed data (the seed scripts read the same `.env`):

```bash
npm run seed:products
```
```bash
npm run seed:featured
```
```bash
npm run seed:admin
```

> The admin seed creates `admin.test@aumshop.local` / `AdminTest@12345`. Change this
> password after go-live.

Restore your local `.env` and remove the temp files:

```bash
cp .env.local.backup .env
```
```bash
rm .env.rds-init .env.local.backup
```

The RDS database now has the full schema plus seed data. The production container runs with
`DB_SYNCHRONIZE` **unset/false**, so it just uses these tables without altering them.

---

## 9. Step 5: Push the Backend Image to ECR

The backend already has a working `Dockerfile` (multi-stage, node:18-alpine, exposes 3000).

```bash
aws ecr create-repository --repository-name aumshop-backend --region eu-west-3
```

Set a shell variable for your account ID to keep commands clean:

```bash
ACCOUNT_ID=$(aws sts get-caller-identity --query Account --output text)
```

Log in, build, tag, push (run each line):

```bash
aws ecr get-login-password --region eu-west-3 | docker login --username AWS --password-stdin ${ACCOUNT_ID}.dkr.ecr.eu-west-3.amazonaws.com
```
```bash
cd "/Users/isihag/Singing bowls complete/singing-bowls-backend"
```
```bash
docker build --platform linux/amd64 -t aumshop-backend .
```
```bash
docker tag aumshop-backend:latest ${ACCOUNT_ID}.dkr.ecr.eu-west-3.amazonaws.com/aumshop-backend:latest
```
```bash
docker push ${ACCOUNT_ID}.dkr.ecr.eu-west-3.amazonaws.com/aumshop-backend:latest
```

> `--platform linux/amd64` matters on Apple Silicon Macs — Fargate runs x86_64.

---

## 10. Step 6: Deploy the Backend (ECS Fargate + ALB)

### 10.1 Create the ECS cluster

[ECS Console](https://eu-west-3.console.aws.amazon.com/ecs/v2/home?region=eu-west-3) →
**Create cluster** → name `aumshop-cluster` → Infrastructure **AWS Fargate** → Create.

### 10.2 Create the task definition

ECS → **Task definitions** → **Create new task definition**:

| Setting | Value |
|---------|-------|
| Family | `aumshop-backend-task` |
| Launch type | AWS Fargate |
| OS/Arch | Linux/X86_64 |
| CPU | 0.5 vCPU |
| Memory | 1 GB |
| Task role | Create new → `ecsTaskRole` |
| Task execution role | Create new → `ecsTaskExecutionRole` |

Container:

| Setting | Value |
|---------|-------|
| Name | `aumshop-backend` |
| Image URI | `<ACCOUNT_ID>.dkr.ecr.eu-west-3.amazonaws.com/aumshop-backend:latest` |
| Port mapping | `3000` / TCP |

**Do not add a container-level health check that uses `curl`** — the `node:18-alpine`
image has no `curl`, so it would always fail. Leave the container health check empty; the
ALB target-group health check (10.5) handles health.

**Environment variables** (Container → Environment variables — add each):

| Key | Value |
|-----|-------|
| NODE_ENV | `production` |
| PORT | `3000` |
| DB_HOST | your RDS endpoint |
| DB_PORT | `5432` |
| DB_USERNAME | `postgres` |
| DB_PASSWORD | your RDS password |
| DB_NAME | `singing_bowls_db` |
| DB_SSL | `true` |
| JWT_SECRET | run `openssl rand -hex 32` |
| JWT_REFRESH_SECRET | run `openssl rand -hex 32` (different) |
| JWT_EXPIRATION | `15m` |
| JWT_REFRESH_EXPIRATION | `7d` |
| STRIPE_SECRET_KEY | your `sk_live_...` (or `sk_test_...` to start) |
| STRIPE_PUBLISHABLE_KEY | your `pk_...` |
| STRIPE_WEBHOOK_SECRET | from Step 9 (set placeholder for now) |
| GOOGLE_OAUTH_CLIENT_ID | your Google client ID |
| GOOGLE_OAUTH_CLIENT_SECRET | your Google secret |
| BREVO_SMTP_USER | your Brevo SMTP user |
| BREVO_SMTP_KEY | your Brevo SMTP key |
| EMAIL_FROM | `yusihag@gmail.com` |
| EMAIL_FROM_NAME | `AUMSHOP` |
| AWS_ACCESS_KEY_ID | from the S3 IAM user (Step 3) |
| AWS_SECRET_ACCESS_KEY | from the S3 IAM user (Step 3) |
| AWS_REGION | `eu-west-3` |
| AWS_S3_BUCKET | `aumshop-media-paris` |
| FRONTEND_URL | your final frontend origin(s), e.g. `https://aumshop.com` or `https://aumshop.com,https://www.aumshop.com` |
| FREE_SHIPPING_THRESHOLD | `200` |
| STANDARD_SHIPPING_COST | `8.50` |
| THROTTLE_TTL | `60` |
| THROTTLE_LIMIT | `100` |
| ADMIN_EMAILS | `yusihag@gmail.com` |

> Don't have the final domain yet? Temporarily set `FRONTEND_URL` to your CloudFront URL
> (e.g. `https://d123abc.cloudfront.net`). CORS accepts a comma-separated list, so once your
> real domain is live (Step 9) you can list both, or just switch to the domain — then
> redeploy.

Enable **Log collection** (CloudWatch) so you can read logs — ECS offers this checkbox; it
creates `/ecs/aumshop-backend-task`. Click **Create**.

### 10.3 Create the ALB

[EC2 → Load Balancers](https://eu-west-3.console.aws.amazon.com/ec2/home?region=eu-west-3#LoadBalancers)
→ **Create** → **Application Load Balancer**:

- Name `aumshop-alb`, Internet-facing, IPv4.
- VPC: default. Mappings: select at least 2 Availability Zones.
- Security group: create `aumshop-alb-sg` — inbound HTTP 80 and HTTPS 443 from anywhere.
- Listener HTTP:80 → forward to a **new target group**:
  - Name `aumshop-backend-tg`, target type **IP addresses** (required for Fargate),
    protocol HTTP, port `3000`.
  - Health check path: **`/api/docs`** (returns 200), success codes `200`.

Create. Copy the ALB **DNS name** (e.g. `aumshop-alb-xxxx.eu-west-3.elb.amazonaws.com`).

### 10.4 Create the ECS service

ECS → `aumshop-cluster` → **Services** → **Create**:

| Setting | Value |
|---------|-------|
| Launch type | Fargate |
| Task definition | `aumshop-backend-task` (latest) |
| Service name | `aumshop-backend-service` |
| Desired tasks | `1` |
| VPC | default |
| Subnets | select the same AZs as the ALB |
| Security group | create `aumshop-ecs-sg` — inbound Custom TCP `3000` from source `aumshop-alb-sg` |
| Public IP | **Enabled** (so it can pull the image and reach RDS/S3) |
| Load balancer | Application Load Balancer → `aumshop-alb` |
| Container to balance | `aumshop-backend:3000` → target group `aumshop-backend-tg` |

Create.

### 10.5 Verify the backend

Wait 3–5 min, then open in a browser:
```
http://aumshop-alb-xxxx.eu-west-3.elb.amazonaws.com/api/docs
```
Swagger UI = backend is live. If not, read CloudWatch logs (see Troubleshooting).

### 10.6 Lock down the database

Now that ECS connects, restrict RDS:
1. RDS security group `aumshop-db-sg` → inbound rules.
2. Remove the "My IP" rule. Add: PostgreSQL 5432, source = **`aumshop-ecs-sg`**.
3. (Optional) Set RDS **Public access = No** once everything works.

---

## 11. Step 7: Deploy the Frontend (S3 + CloudFront)

### 11.1 Set the production API URL

Edit `Singing bowls website/src/environments/environment.prod.ts`:

```typescript
export const environment = {
  production: true,
  defaultLanguage: 'en',
  builderApiKey: 'f2d5eaa2155e48249fe4b4eec7d264f0',
  apiUrl: 'https://api.aumshop.com/api/v1', // use the HTTPS API domain (Step 8)
  stripePublishableKey: 'pk_live_your_actual_key',
  googleClientId: '850441217310-af76tuth9mj0e27kr6ipf2o2nj8dvrpp.apps.googleusercontent.com',
  paypalClientId: 'your-production-paypal-client-id',
};
```

> If you don't have a domain yet, you can temporarily use the ALB URL, but browsers block
> **mixed content** (HTTPS page calling an HTTP API). So either finish Step 8 first, or add
> the HTTPS listener (Step 8.5) before testing the live frontend. Plain `http://ALB` only
> works if the frontend is also served over HTTP, which CloudFront won't do.

### 11.2 Build

```bash
cd "/Users/isihag/Singing bowls complete/Singing bowls website"
```
```bash
npm install
```
```bash
npm run build
```

Output lands in `dist/singing-bowls-website/browser/`.

### 11.3 Create the frontend bucket and upload

```bash
aws s3 mb s3://aumshop-frontend-paris --region eu-west-3
```

Upload hashed assets with long cache, then `index.html` with no-cache:

```bash
aws s3 sync "dist/singing-bowls-website/browser/" s3://aumshop-frontend-paris --region eu-west-3 --cache-control "public, max-age=31536000" --exclude "index.html"
```
```bash
aws s3 cp "dist/singing-bowls-website/browser/index.html" s3://aumshop-frontend-paris/index.html --region eu-west-3 --cache-control "no-cache, no-store, must-revalidate"
```

> Keep **Block all public access ON** for this bucket. CloudFront will read it privately via
> Origin Access Control (next step) — the bucket itself stays private.

### 11.4 Create the CloudFront distribution

[CloudFront](https://console.aws.amazon.com/cloudfront/v4/home) → **Create distribution**:

| Setting | Value |
|---------|-------|
| Origin domain | pick `aumshop-frontend-paris.s3.eu-west-3.amazonaws.com` from the list |
| Origin access | **Origin access control (OAC)** → create `aumshop-frontend-oac` |
| Viewer protocol policy | Redirect HTTP to HTTPS |
| Allowed methods | GET, HEAD |
| Cache policy | CachingOptimized |
| Price class | Europe + North America (cheaper) |
| Default root object | `index.html` |

Create. CloudFront shows a banner with an S3 bucket policy for the OAC — click **Copy
policy**, then go to S3 bucket → Permissions → Bucket policy → paste → Save.

### 11.5 SPA routing fix (required)

Angular handles routing client-side, so deep links like `/products/123` would 404 from S3.
In the distribution → **Error pages** → create two custom responses:

| HTTP error code | Response page path | HTTP response code |
|-----------------|--------------------|--------------------|
| 403 | `/index.html` | 200 |
| 404 | `/index.html` | 200 |

### 11.6 Test

Open the CloudFront domain (e.g. `https://d123abc.cloudfront.net`). The site should load.
API calls will only work after the API has HTTPS and CORS is set (Steps 8–9).

---

## 12. Step 8: Custom Domain & SSL

### 12.1 DNS

If you have a domain, the simplest path is to manage it in **Route 53**: create a Hosted
Zone for `aumshop.com` and point your registrar's nameservers at it.

### 12.2 Certificate for the frontend (must be us-east-1)

CloudFront only accepts certificates from **us-east-1**.

1. Switch the console region to **N. Virginia (us-east-1)**.
2. [ACM](https://us-east-1.console.aws.amazon.com/acm/home?region=us-east-1) → **Request** →
   Public certificate → domains `aumshop.com` and `www.aumshop.com` → DNS validation.
3. Click **Create records in Route 53** to auto-validate. Wait for **Issued**.

### 12.3 Attach the domain to CloudFront

CloudFront distribution → **General** → Edit:
- Alternate domain names: `aumshop.com`, `www.aumshop.com`.
- Custom SSL certificate: select the us-east-1 cert. Save.

In Route 53:
- `aumshop.com` → A record → **Alias** to the CloudFront distribution.
- `www.aumshop.com` → A record → Alias to CloudFront (or CNAME to `aumshop.com`).

### 12.4 Certificate for the API (in eu-west-3)

1. Switch the console region back to **Paris (eu-west-3)**.
2. ACM (eu-west-3) → Request → `api.aumshop.com` → DNS validation → create records → wait for Issued.

### 12.5 Add the HTTPS listener to the ALB

1. EC2 → Load Balancers → `aumshop-alb` → **Listeners** → **Add listener**:
   - HTTPS:443 → forward to `aumshop-backend-tg` → SSL certificate = the `api.aumshop.com` cert.
2. Edit the HTTP:80 listener → change action to **Redirect to HTTPS:443**.
3. Route 53: `api.aumshop.com` → A record → **Alias** to the ALB.

Now `https://api.aumshop.com/api/docs` should load.

---

## 13. Step 9: Wire Up CORS, OAuth, Stripe

### 13.1 CORS — set the allowed origin(s)

The backend allows the `FRONTEND_URL` origin(s) (Fact B), and `FRONTEND_URL` accepts a
comma-separated list. In the ECS task definition, set:
```
FRONTEND_URL = https://aumshop.com,https://www.aumshop.com
```
Each value must **exactly** match a browser origin (scheme + host; trailing slashes are
ignored). After changing it, force a new deployment (Step 16) so the container picks it up.

### 13.2 Frontend apiUrl

Confirm `environment.prod.ts` has `apiUrl: 'https://api.aumshop.com/api/v1'`, then rebuild
and re-upload the frontend (Step 16).

### 13.3 Google OAuth (origins only — it's token based, Fact F)

[Google Cloud Console](https://console.cloud.google.com/) → APIs & Services → Credentials →
your OAuth 2.0 Client ID → **Authorized JavaScript origins**, add:
- `https://aumshop.com`

You do **not** need an authorized redirect URI for this flow. Make sure
`GOOGLE_OAUTH_CLIENT_ID` matches in both the frontend env and the ECS env.

### 13.4 Stripe webhook

The endpoint is `POST /api/v1/payments/webhook`.

1. [Stripe Dashboard → Webhooks](https://dashboard.stripe.com/webhooks) → **Add endpoint**:
   `https://api.aumshop.com/api/v1/payments/webhook`.
2. Events: `payment_intent.succeeded`, `payment_intent.payment_failed`.
3. Copy the signing secret (`whsec_...`) → update `STRIPE_WEBHOOK_SECRET` in the ECS task
   definition → force a new deployment.

---

## 14. Step 10: Final Testing

- [ ] `https://aumshop.com` loads over HTTPS
- [ ] `https://api.aumshop.com/api/docs` loads
- [ ] Products list and detail pages show data (seeded in Step 4)
- [ ] No CORS errors in the browser console (Network tab)
- [ ] Register + login (email) works
- [ ] Google sign-in works
- [ ] Add to cart + checkout with Stripe **test** keys works
- [ ] Stripe webhook shows successful deliveries in the dashboard
- [ ] Admin login works (`admin.test@aumshop.local` — then change the password)
- [ ] Order confirmation email arrives (Brevo)
- [ ] Media uploaded via admin appears (confirms S3 keys work)

---

## 15. Monthly Cost Estimate

| Service | Cost (Year 1) | After free tier |
|---------|---------------|-----------------|
| RDS db.t3.micro | $0 (free tier) | ~$15/mo |
| ECS Fargate (0.5 vCPU / 1 GB, 24/7) | ~$15/mo | ~$15/mo |
| Application Load Balancer | ~$18/mo | ~$18/mo |
| S3 (frontend + media) | ~$0.25/mo | ~$0.25/mo |
| CloudFront | ~$0 (1 TB free yr 1) | ~$5/mo |
| Route 53 hosted zone | $0.50/mo | $0.50/mo |
| Data transfer | ~$5/mo | ~$5/mo |
| **Total** | **~$40/mo** | **~$59/mo** |

> The ALB is the biggest fixed cost. If you want to cut it, **AWS App Runner** can run the
> ECR image directly with built-in HTTPS and no ALB (~$5–7/mo idle). Confirm App Runner is
> available in eu-west-3 before choosing it; if not, it's offered in eu-west-1 (Ireland).

---

## 16. Maintenance & Updates

### Redeploy the frontend

```bash
cd "/Users/isihag/Singing bowls complete/Singing bowls website"
```
```bash
npm run build
```
```bash
aws s3 sync "dist/singing-bowls-website/browser/" s3://aumshop-frontend-paris --region eu-west-3 --delete --cache-control "public, max-age=31536000" --exclude "index.html"
```
```bash
aws s3 cp "dist/singing-bowls-website/browser/index.html" s3://aumshop-frontend-paris/index.html --region eu-west-3 --cache-control "no-cache, no-store, must-revalidate"
```
```bash
aws cloudfront create-invalidation --distribution-id YOUR_DISTRIBUTION_ID --paths "/*"
```

### Redeploy the backend

```bash
cd "/Users/isihag/Singing bowls complete/singing-bowls-backend"
```
```bash
ACCOUNT_ID=$(aws sts get-caller-identity --query Account --output text)
```
```bash
aws ecr get-login-password --region eu-west-3 | docker login --username AWS --password-stdin ${ACCOUNT_ID}.dkr.ecr.eu-west-3.amazonaws.com
```
```bash
docker build --platform linux/amd64 -t aumshop-backend .
```
```bash
docker tag aumshop-backend:latest ${ACCOUNT_ID}.dkr.ecr.eu-west-3.amazonaws.com/aumshop-backend:latest
```
```bash
docker push ${ACCOUNT_ID}.dkr.ecr.eu-west-3.amazonaws.com/aumshop-backend:latest
```
```bash
aws ecs update-service --cluster aumshop-cluster --service aumshop-backend-service --force-new-deployment --region eu-west-3
```

### Schema changes after launch

There are no wired-up TypeORM migrations. When entities change, the safest production
approach is to write a manual SQL change (like the files already in `migrations/*.sql`) and
apply it with `psql`. Avoid turning on `synchronize` in production — it can drop/alter
columns and lose data.

### Manual DB backup

```bash
aws rds create-db-snapshot --db-instance-identifier aumshop-db --db-snapshot-identifier aumshop-backup-$(date +%Y%m%d) --region eu-west-3
```

---

## 17. Troubleshooting

**Read backend logs:**
```bash
aws logs tail /ecs/aumshop-backend-task --region eu-west-3 --follow
```

**ECS task keeps stopping / restarting**
- Most common: DB connection. Check `DB_HOST` is the RDS endpoint (not `localhost`), and that
  `aumshop-db-sg` allows inbound 5432 from `aumshop-ecs-sg`.
- If logs show an SSL error like `no encryption`/`SSL required`, set `DB_SSL=true` in the ECS
  task definition env vars and redeploy.

**`relation "users" does not exist` (or similar) in logs**
- The schema was never created. Re-run Step 4 (init with `DB_SYNCHRONIZE=true` against RDS).

**CORS error in browser console**
- `FRONTEND_URL` in ECS must include the exact browser origin (scheme + host, trailing slash
  ignored). `https://aumshop.com` ≠ `https://www.aumshop.com` — list both (comma-separated)
  if you serve both. Fix the env var and force a new deployment.

**Mixed content blocked**
- The frontend is HTTPS but `apiUrl` points to `http://`. Use `https://api.aumshop.com/...`.

**502 Bad Gateway from the ALB**
- Backend still starting (wait 60s), or the target group health check is failing. Confirm the
  health check path is `/api/docs` and the ECS security group allows port 3000 from the ALB SG.

**CloudFront "Access Denied"**
- The S3 bucket policy for the OAC wasn't applied. Re-copy it from the distribution settings.

**Media upload fails (admin)**
- Check `AWS_ACCESS_KEY_ID` / `AWS_SECRET_ACCESS_KEY` (from the Step 3 IAM user) are set in
  ECS, and the inline S3 policy targets the correct bucket ARN.

**Apple Silicon image won't run on Fargate**
- Rebuild with `--platform linux/amd64`.

---

## Order of Operations (summary)

1. Switch console to **Paris (eu-west-3)**
2. Install AWS CLI + Docker; `aws configure`
3. RDS: create the Postgres DB (use `DB_SSL=true` in the app — no parameter group needed)
4. S3 media bucket (public read + CORS)
5. IAM user for S3 uploads
6. **Initialize schema + seed from your Mac** (`DB_SYNCHRONIZE=true`, `DB_SSL=true` — the key step)
7. Push backend image to ECR
8. ECS cluster → task definition → ALB → service
9. Lock down RDS to the ECS security group
10. Build Angular → S3 → CloudFront (+ SPA error pages)
11. Domain + SSL (frontend cert in us-east-1, API cert in eu-west-3)
12. Set `FRONTEND_URL`, `apiUrl`, Google origins, Stripe webhook → redeploy
13. Test end-to-end 🚀

---

**If you hit an error at any step, copy the exact message (and the CloudWatch log lines) and
I'll help you debug it.**
