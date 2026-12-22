# KrishiHaat Backend

> Express API for the [KrishiHaat farm-to-home marketplace](https://krishihaat-frontend.vercel.app).
> The frontend is maintained in the [Assignment_7_Frontend repository](https://github.com/AshfaqAhmed98/Assignment_7_Frontend).

**Production API:** [assignment-7-backend.vercel.app](https://assignment-7-backend.vercel.app) · **Health:** [`/api/health`](https://assignment-7-backend.vercel.app/api/health)

The backend is a TypeScript API built with Node.js, Express, and Mongoose. BetterAuth handles authentication using its MongoDB adapter and issues short-lived JWT access tokens for protected API requests.

## Setup

```powershell
npm install
Copy-Item .env.example .env
```

Set `MONGODB_URI`, a unique `BETTER_AUTH_SECRET` (at least 32 characters), and the Infra project's `BETTER_AUTH_API_KEY` in `.env`, then run:

```powershell
npm run dev
```

The API starts on port `5000` by default. `GET /api/health` reports the API and MongoDB connection status. BetterAuth endpoints are mounted under `/api/auth`, with `CLIENT_URLS` configured as trusted origins. Better Auth's Infra `dash()` plugin uses `BETTER_AUTH_API_KEY`; restart the backend after setting or changing it.

`src/app.ts` default-exports the Express app for Vercel. Backend functions are pinned to Singapore (`sin1`) in `vercel.json`. `src/server.ts` is the standalone server entry point used locally and by Render.

## Render backend migration

`render.yaml` defines a no-secret Blueprint for testing the API as a Node web service in Singapore. It uses Render's Free plan; free services spin down after 15 minutes without traffic and can take about a minute to wake up. No paid plan or add-on is configured.

1. In Render, create a Blueprint from this repository's `main` branch and select `render.yaml`.
2. Add the prompted values from the backend's current environment in Render's dashboard. Set `BETTER_AUTH_URL` and `CLIENT_URLS` to `https://krishihaat-frontend.vercel.app`. Keep `SSLCOMMERZ_IS_LIVE=false` for sandbox credentials. Never put secrets in this file or Git.
3. After Render assigns the service URL, set `PUBLIC_API_URL` to that origin (`https://<service-name>.onrender.com`) in the service's environment, then wait for `/api/health` to report a connected database.
4. In the Frontend Vercel project's Production environment, set `NEXT_PUBLIC_API_URL` to the Render service origin and redeploy the frontend. The frontend's `/api` rewrites will then send auth, order, AI, and dashboard requests to Render.
5. Keep the existing Vercel backend until the Render service and SSLCommerz checkout have both been verified. Google sign-in's redirect URI remains on the frontend origin.

Google sign-in is enabled when both `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET` are set. Auth requests should be reverse-proxied by the frontend so OAuth cookies stay first-party. Set `BETTER_AUTH_URL` to the frontend origin (for example, `http://localhost:3000` locally or `https://<frontend-domain>` in production), and include that origin in `CLIENT_URLS`. In Google Cloud Console, add the authorized redirect URI `http://localhost:3000/api/auth/callback/google` locally and `https://<frontend-domain>/api/auth/callback/google` in production. Set both Google credentials in the backend host's environment variables.

## Scripts

- `npm run dev` — run the API with watch mode
- `npm run build` — compile TypeScript into `dist`
- `npm start` — run the compiled API
- `npm run typecheck` — check TypeScript without emitting files
- `npm run migrate:crop-references` — dry-run the crop-description and ObjectId-reference backfill; set `CROP_REFERENCE_MIGRATION_APPLY=YES` and `CROP_REFERENCE_MIGRATION_EXPECTED_DB` to the exact database name from the dry-run to apply it

## Configuration

Copy `.env.example` to `.env`. Keep real credentials out of source control; `.env` is ignored by Git. Generate a secret with `node -e "console.log(require('node:crypto').randomBytes(32).toString('base64'))"`. `CLIENT_URLS` accepts a comma-separated list of allowed frontend origins. Normally, leave `MONGODB_DNS_SERVERS` empty to use Node's configured DNS. If Node's resolver is pointed at a non-working local DNS proxy, set it to reachable DNS server IPs separated by commas; `setServers` takes effect before MongoDB connections start.

Feature modules belong in `src/modules`, with routes, controllers, services, and Mongoose models kept together by feature.

The buyer Harvest Assistant is available at `POST /api/ai/harvest-assistant`. Verified operators can use `POST /api/ai/batch-description` to draft a truthful listing description from batch details. Set `GEMINI_API_KEY` in the backend environment (never in the frontend); `GEMINI_MODEL` defaults to `gemini-3.5-flash-lite`. The assistant includes up to 20 current open batches as context; both endpoints report configuration, quota, and provider errors clearly.

The BetterAuth user model includes `role`, `phone`, `district`, `address`, `farmName`, and `isVerified`. New users default to role `user` and `isVerified: false`; invalid requested roles are normalized to `user`, and clients cannot set verification status. Sign-up enforces a password of at least six characters with uppercase and lowercase letters. Operator sign-up requires a farm/group name. Authenticated users can update their profile fields through BetterAuth; account role and verification status cannot be changed through the profile update API.

Protected Express endpoints require `Authorization: Bearer <token>`. BetterAuth's JWT plugin issues tokens from the authenticated session at `/api/auth/token`; Express verifies the JWT, reloads the account by the signed email claim, and applies user/operator/admin role middleware. Operator batch creation, updates, status changes, and deletion also require a verified operator. Public batch reads and SSLCommerz callback endpoints remain public.

`GET /api/batches` returns open harvest batches, including sold-out batches with zero available stock. It accepts `page` (default `1`) and `limit` (default `9`, maximum `100`) plus optional `search` (batch title or crop name), `category`, `district`, and `sort` query parameters (`price-asc`, `price-desc`, or `harvest-date-asc`); filtering, sorting, counting, and pagination run in MongoDB. Its response includes `batches`, `total`, `page`, and `totalPages`. `GET /api/batches/filters` returns available categories and districts. `GET /api/batches/featured` returns up to six newest open batches that still have stock for the homepage. Batch documents use `title`, `cropName`, `imageUrl`, `district`, `harvestDate`, `pricePerKg`, `availableKg`, `farmName`, and `status`.

`GET /api/batches/:id` returns harvest details including category, description, total stock, minimum order, delivery charge, operator summary, and the farm's average rating from delivered-order reviews. Batch lists include the same rating summary. For local UI testing, set `MONGODB_URI` to a local MongoDB database and run `$env:DEMO_SEED_CONFIRM='YES'; npm run seed:demo` from PowerShell. This idempotently adds eight crops, a demo buyer, two verified demo operators, ten batches (including sold-out, dispatched, and delivered examples), and six synthetic paid orders. The seeder refuses production mode and remote MongoDB hosts. Its `VALID` payments are simulated and must not be used as real transaction data.

Buyer pre-orders are created through `POST /api/orders`; the server loads the buyer identity from the verified JWT and current account record, validates current batch availability, calculates the amount, and starts SSLCommerz checkout. Configure `SSLCOMMERZ_STORE_ID`, `SSLCOMMERZ_STORE_PASSWORD`, and `PUBLIC_API_URL` (the publicly reachable backend origin). Keep `SSLCOMMERZ_IS_LIVE=false` for sandbox checkout; set it to `true` only with live credentials. The backend validates successful callbacks with SSLCommerz, matching the validated transaction ID, amount, and BDT currency before confirming an order. Buyers can also select Stripe Checkout in test mode. Configure `STRIPE_SECRET_KEY` with a test secret key (`sk_test_`, `rk_test_`, or `rkcs_test_`) and `STRIPE_WEBHOOK_SECRET` with the signing secret for the test webhook at `/api/payments/stripe/webhook`; Stripe success returns are verified server-side as well. For local webhook testing, run `stripe listen --forward-to http://localhost:5000/api/payments/stripe/webhook` and use the printed webhook signing secret. Stripe test checkout uses BDT and needs `PUBLIC_API_URL` to be reachable by the buyer's browser for its return route. Stripe does not currently list Bangladesh as a supported merchant country, so this test integration requires an account in a Stripe-supported region and does not enable live Stripe payments for a Bangladesh-based merchant. Both providers use the same atomic stock decrement; if stock has sold out, the order is cancelled with `refund_pending`, the validated payment remains recorded as `VALID`, and the buyer is redirected to the payment result page with a refund-pending message.

Authenticated dashboard APIs are under `/api/dashboard`: buyer-only `/overview`, `/orders`, and `/payments` return the signed-in buyer's totals and history. Operator-only `/operator/overview`, `/operator/crops`, and `/operator/batches` provide batch totals, active crops, and the operator's own batches. Verified operators can create batches. Operators can edit, delete, or change the status of their own batches subject to the open-batch and allowed dispatch, delivery, and cancellation rules. `/operator/batches/:id/orders` returns that owned batch's order list and sales summary. Operator batch reads and writes are scoped by the authenticated user ID.

Each new order stores a payment-history record and a snapshot of the harvest details used by the order list. Order `batchId` and payment `orderId`/`batchId` are MongoDB ObjectId references; payments also retain the buyer/operator emails, BDT currency, SSLCommerz validation ID, and returned card type when available. Run the documented migration once after deploying the new schema to convert existing string IDs and backfill recoverable snapshot fields. The migration reports legacy records whose operator identity cannot be recovered; those batches cannot accept new orders until their owner information is corrected. `GET /api/orders/:tranId` returns order details only to its buyer. Delivered paid orders can be reviewed once with `POST /api/orders/:tranId/review`; reviews are limited to one-to-five stars and a short comment. Buyers can download a PDF for paid orders from `GET /api/orders/:tranId/invoice`; the endpoint checks buyer ownership and payment status. SSLCommerz callbacks redirect to the frontend's payment result pages. If stock is no longer sufficient or an operator cancels a batch, an order cannot be confirmed as paid for fulfillment and refund handling remains visible in the order/payment status.

Admin dashboard endpoints are under `/api/dashboard/admin` and require a signed-in session whose server-side role is exactly `admin`. Admin accounts must be provisioned outside public sign-up; public sign-up accepts only buyer (`user`) and operator roles.

- `GET /overview` returns `{ overview: { totalUsers, totalOperators, operatorsAwaitingVerification, totalBatches, totalRevenue, chart } }`; revenue and the chart are calculated from valid payments, grouped by crop category.
- `GET /crops`, `POST /crops`, `PATCH /crops/:id`, and `DELETE /crops/:id` manage crops (`imageUrl`, `name`, `category`, `season`, `description`, and `status: "active" | "inactive"`). New crops require a short description; older records can be updated without one. Editing a crop updates the crop name/category on linked batches; a crop used by a batch cannot be deleted. Existing crops, batches, orders, and payments are backfilled by the confirmation-gated migration script.
- `GET /users?role=user|operator|admin|all` returns user details including nullable `image`, `district`, ISO `joinedAt`, and operator `isVerified`. `PATCH /users/:id/verification` accepts `{ "isVerified": boolean }` and only changes operator accounts. `DELETE /users/:id` permanently removes the account and its authentication sessions while retaining order and payment history; the active administrator and last administrator cannot be deleted, and operator accounts with existing batches must have those batches reassigned or removed first.
- `GET /batches?status=...` returns all batches with operator/crop details, ISO harvest dates, sold/total kilograms, and status. `DELETE /batches/:id` removes a batch only when it has no confirmed, dispatched, or delivered orders; order and payment history is retained.
- `GET /transactions?status=PENDING|VALID|FAILED|CANCELLED|REFUND_PENDING` returns payment transactions and the overall `totalValidRevenue`, independent of the selected status filter.

Operator `/operator/crops` reads names from crop records currently marked active; batch creation and editing also reject inactive or missing crops.
