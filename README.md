# Spoonerizer

The Art of the Transposition. A linguistic instrument for wordplay artisans — transpose consonant clusters with precision.

Standalone Replit project, lifted out of the `mainedge.ai` monorepo on 2026-05-21.

## Run

```bash
pnpm install
pnpm dev    # http://localhost:5000
```

## Build & serve in production

```bash
pnpm build
pnpm start
```

## Environment variables

| Var | Purpose | Required? |
|---|---|---|
| `PORT` | HTTP listen port | No — defaults to `5000` |
| `NODE_ENV` | `development` or `production` | No |
| `SPOONERIZER_STRIPE_SECRET_KEY` | Stripe live/test secret key (`sk_...`) | Required for billing |
| `SPOONERIZER_STRIPE_WEBHOOK_SECRET` | Stripe webhook signing secret (`whsec_...`) | Required for webhook |
| `SPOONERIZER_STRIPE_PRICE_PRO_MONTHLY` | Stripe Price ID for monthly Pro plan | Required for checkout |
| `SPOONERIZER_STRIPE_PRICE_PRO_YEARLY` | Stripe Price ID for yearly Pro plan | Required for checkout |
| `ORCHESTRATOR_KEY` | Shared secret matching `mainedge.ai`'s orchestrator key | Required for `/api/spoonerize/orchestrator/command` |
| `ALLOW_UNVERIFIED_WEBHOOK_BOOTSTRAP` | Set to `1` during initial Stripe webhook handshake only | No |

## API routes

- `POST /api/spoonerize` — produce a spoonerism (classic / chain / spotlight modes)
- `POST /api/spoonerize/demo` — sample input
- `GET  /api/spoonerize/examples` — preset examples
- `GET  /api/spoonerize/plans` — pricing plans (reads Stripe price IDs from env)
- `POST /api/spoonerize/billing/checkout` — Stripe Checkout session
- `POST /api/spoonerize/billing/portal` — Stripe billing portal session
- `POST /api/spoonerize/billing/webhook` — Stripe webhook (raw body, signature-verified)
- `POST /api/spoonerize/orchestrator/command` — orchestrator receiver (gated by `X-Orchestrator-Key`)
- `GET  /api/healthz` — liveness probe

## Architecture

Single Express process. In dev, Vite runs in middleware mode inside the same process. In prod, Express serves the pre-built static frontend from `dist/public/`.
