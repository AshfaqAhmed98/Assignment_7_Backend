import "dotenv/config";

const port = Number(process.env.PORT ?? 5000);

if (!Number.isInteger(port) || port < 1 || port > 65535) {
  throw new Error("PORT must be an integer between 1 and 65535.");
}

const mongoUri = process.env.MONGODB_URI;

if (!mongoUri) {
  throw new Error("MONGODB_URI is required. Add it to Backend/.env.");
}

const mongoDnsServers = (process.env.MONGODB_DNS_SERVERS ?? "")
  .split(",")
  .map((server) => server.trim())
  .filter(Boolean);

const betterAuthSecret = process.env.BETTER_AUTH_SECRET;

if (!betterAuthSecret || betterAuthSecret.length < 32) {
  throw new Error("BETTER_AUTH_SECRET must be at least 32 characters long.");
}

const betterAuthApiKey = process.env.BETTER_AUTH_API_KEY;

const googleClientId = process.env.GOOGLE_CLIENT_ID;
const googleClientSecret = process.env.GOOGLE_CLIENT_SECRET;

if (Boolean(googleClientId) !== Boolean(googleClientSecret)) {
  throw new Error("GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET must be set together.");
}

const betterAuthUrl = process.env.BETTER_AUTH_URL ?? "http://localhost:5000";

const clientUrls = (process.env.CLIENT_URLS ?? "http://localhost:3000")
  .split(",")
  .map((url) => url.trim())
  .filter(Boolean);

if (clientUrls.length === 0) {
  throw new Error("CLIENT_URLS must contain at least one allowed frontend origin.");
}

const sslCommerzStoreId = process.env.SSLCOMMERZ_STORE_ID;
const sslCommerzStorePassword = process.env.SSLCOMMERZ_STORE_PASSWORD;
if (Boolean(sslCommerzStoreId) !== Boolean(sslCommerzStorePassword)) {
  throw new Error("SSLCOMMERZ_STORE_ID and SSLCOMMERZ_STORE_PASSWORD must be set together.");
}

const sslCommerzLiveValue = process.env.SSLCOMMERZ_IS_LIVE ?? "false";
if (sslCommerzLiveValue !== "true" && sslCommerzLiveValue !== "false") {
  throw new Error("SSLCOMMERZ_IS_LIVE must be either true or false.");
}

const publicApiUrl = process.env.PUBLIC_API_URL?.replace(/\/+$/, "");
const stripeSecretKey = process.env.STRIPE_SECRET_KEY;
const stripeWebhookSecret = process.env.STRIPE_WEBHOOK_SECRET;
if (
  stripeSecretKey &&
  !["sk_test_", "rk_test_", "rkcs_test_"].some((prefix) => stripeSecretKey.startsWith(prefix))
) {
  throw new Error("STRIPE_SECRET_KEY must be a Stripe test-mode secret key.");
}
if (stripeWebhookSecret && !stripeWebhookSecret.startsWith("whsec_")) {
  throw new Error("STRIPE_WEBHOOK_SECRET must be a Stripe webhook signing secret.");
}
const geminiApiKey = process.env.GEMINI_API_KEY;
const geminiModel = process.env.GEMINI_MODEL ?? "gemini-3.5-flash-lite";
const imgbbApiKey = process.env.IMGBB_API_KEY;

export const env = {
  port,
  mongoUri,
  mongoDnsServers,
  betterAuthSecret,
  betterAuthApiKey,
  googleClientId,
  googleClientSecret,
  betterAuthUrl,
  clientUrls,
  sslCommerzStoreId,
  sslCommerzStorePassword,
  sslCommerzIsLive: sslCommerzLiveValue === "true",
  publicApiUrl,
  stripeSecretKey,
  stripeWebhookSecret,
  geminiApiKey,
  geminiModel,
  imgbbApiKey,
};
