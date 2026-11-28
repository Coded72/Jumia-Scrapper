# Glitz Commerce Scrapper

Live Jumia Nigeria (`jumia.com.ng`) vendor intelligence, catalog scraper, pricing simulator, and product sell-probability analyzer.

## Local Development

```bash
npm install
npm run dev
```

App runs at `http://localhost:3000`.

## Pre-Deploy Verification

Run this before pushing updates or deploying live:

```bash
npm test && npm run lint && npm run build
```

## Production Deployment

This app runs an Express + Node backend (`server.ts`) that serves the built Vite frontend from `dist/`, runs a rotating 15-minute live feed scheduler across 24 Jumia Nigeria categories, and persists a local cache in `.cache/live-catalog.json`.

- **Build command**: `npm run build`
- **Start command**: `npm start` (runs `node server.ts`, respects `PORT` env var or defaults to `3000`)
- **Health check endpoint**: `GET /api/health`
- **Containerized deploy**: Use the included `Dockerfile` on Google Cloud Run, Railway, Render, or Fly.io.

## Connecting Cloudflare

Because this app uses a live Node backend (rather than static-only Cloudflare Pages), deploy the container/Node service on Cloud Run, Railway, or Render and place **Cloudflare** in front:

1. Point your custom domain/subdomain (`CNAME` or `A` record) in Cloudflare DNS to your backend host with **Proxied** enabled.
2. Set SSL/TLS mode in Cloudflare to **Full (strict)**.
3. API routes (`/api/*`) automatically send `Cache-Control: no-store` so Cloudflare serves fresh scraped Jumia data without edge-caching stale feeds.
4. For safe ongoing development, use a staging branch or preview subdomain (optionally protected with Cloudflare Access) before merging updates to `main`.
