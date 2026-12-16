# KrishiHaat Backend

The backend is a TypeScript API built with Node.js, Express, and Mongoose.

## Setup

```powershell
npm install
Copy-Item .env.example .env
```

Set `MONGODB_URI` in `.env` to your MongoDB connection string, then run:

```powershell
npm run dev
```

The API starts on port `5000` by default. `GET /api/health` reports the API and MongoDB connection status.

## Scripts

- `npm run dev` — run the API with watch mode
- `npm run build` — compile TypeScript into `dist`
- `npm start` — run the compiled API
- `npm run typecheck` — check TypeScript without emitting files

## Configuration

Copy `.env.example` to `.env`. Keep real credentials out of source control; `.env` is ignored by Git. `CLIENT_URLS` accepts a comma-separated list of allowed frontend origins.

Feature modules belong in `src/modules`, with routes, controllers, services, and Mongoose models kept together by feature.
