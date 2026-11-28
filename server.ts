import crypto from 'crypto';
import express from 'express';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import {
  BENCHMARK_PRODUCTS,
  BENCHMARK_SEARCH_TERMS,
  JUMIA_CATEGORY_PRESETS,
} from './src/data/benchmarkMarketData.ts';
import type { FeedSyncStatus, JumiaProduct, ScrapeRunLog, SearchDemandTerm, TrafficCategory } from './src/types/market.ts';
import { serializeProductsToCsv } from './src/utils/analytics.ts';
import {
  estimateSalesAndDemand,
  extractProductPageStockInfo,
  extractProductsFromJumiaHtml,
  extractTotalListingsFromHtml,
} from './src/utils/jumiaParser.ts';
import {
  clampSyncIntervalMinutes,
  countDistinctCategories,
  DEFAULT_AUTO_SYNC_MINUTES,
  getSyncBatch,
  mergeAndPruneProducts,
  refreshSearchTermsFromProducts,
} from './src/utils/liveFeedHelpers.ts';
import { analyzeProductOpportunity } from './src/utils/opportunityAnalyzer.ts';
import {
  createDevSessionToken,
  extractBearerToken,
  hashDevPasscode,
  MIN_DEV_PASSCODE_LENGTH,
  verifyDeveloperPasscode,
  verifyDevSessionToken,
  type ClaimedDevCredential,
} from './src/utils/devAuth.ts';
import {
  createEmptyTrafficStore,
  hydrateTrafficStore,
  normalizeClientIp,
  recordTrafficEvent,
  serializeTrafficCsv,
  shouldRecordTrafficRequest,
  summarizeTrafficReport,
  type TrafficStoreState,
} from './src/utils/trafficRecorder.ts';
import { buildJumiaSearchUrl, buildPagedUrl, validateJumiaUrl } from './src/utils/urlValidator.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const CACHE_DIR = path.resolve(__dirname, '.cache');
const CACHE_FILE = path.join(CACHE_DIR, 'live-catalog.json');
const TRAFFIC_FILE = path.join(CACHE_DIR, 'traffic-log.json');
const DEV_AUTH_FILE = path.join(CACHE_DIR, 'dev-auth.json');
const TRAFFIC_HASH_SALT = process.env.TRAFFIC_HASH_SALT || crypto.randomBytes(32).toString('hex');
const DEV_SESSION_SECRET = process.env.DEV_SESSION_SECRET || crypto.randomBytes(32).toString('hex');

const BOT_USER_AGENT = 'VendorIntelBot/1.0 (+mailto:ayomidey0072@gmail.com)';
const MAX_PAGES_PER_SCRAPE = 5;
const REQUEST_TIMEOUT_MS = 25000;

interface MarketStore {
  products: JumiaProduct[];
  searchTerms: SearchDemandTerm[];
  scrapeLogs: ScrapeRunLog[];
  lastUpdated: string;
  lastSyncedAt: string | null;
  dataMode: 'live' | 'hydrating' | 'fallback';
  autoSyncEnabled: boolean;
  intervalMinutes: number;
  intervalUserConfigured: boolean;
  nextSyncAt: string | null;
  syncCycleIndex: number;
}

const store: MarketStore = {
  products: [...BENCHMARK_PRODUCTS],
  searchTerms: [...BENCHMARK_SEARCH_TERMS],
  scrapeLogs: [],
  lastUpdated: new Date().toISOString(),
  lastSyncedAt: null,
  dataMode: 'hydrating',
  autoSyncEnabled: true,
  intervalMinutes: DEFAULT_AUTO_SYNC_MINUTES,
  intervalUserConfigured: false,
  nextSyncAt: null,
  syncCycleIndex: 0,
};

function loadCachedCatalog(): boolean {
  try {
    if (!fs.existsSync(CACHE_FILE)) return false;
    const raw = fs.readFileSync(CACHE_FILE, 'utf-8');
    const parsed = JSON.parse(raw) as {
      products?: JumiaProduct[];
      searchTerms?: SearchDemandTerm[];
      scrapeLogs?: ScrapeRunLog[];
      lastUpdated?: string;
      lastSyncedAt?: string | null;
      syncCycleIndex?: number;
      autoSyncEnabled?: boolean;
      intervalMinutes?: number;
      intervalUserConfigured?: boolean;
    };
    if (!Array.isArray(parsed.products) || parsed.products.length === 0) return false;
    const liveOnly = mergeAndPruneProducts([], parsed.products, { replaceBenchmarks: true });
    if (liveOnly.length === 0) return false;

    store.products = liveOnly;
    if (Array.isArray(parsed.searchTerms) && parsed.searchTerms.length > 0) {
      store.searchTerms = refreshSearchTermsFromProducts(parsed.searchTerms, liveOnly);
    }
    if (Array.isArray(parsed.scrapeLogs)) {
      store.scrapeLogs = parsed.scrapeLogs.slice(0, 20);
    }
    store.lastUpdated = parsed.lastUpdated || new Date().toISOString();
    store.lastSyncedAt = parsed.lastSyncedAt ?? store.lastUpdated;
    store.syncCycleIndex = Number.isFinite(parsed.syncCycleIndex) ? Number(parsed.syncCycleIndex) : 0;
    if (typeof parsed.autoSyncEnabled === 'boolean') {
      store.autoSyncEnabled = parsed.autoSyncEnabled;
    }
    if (parsed.intervalUserConfigured === true && parsed.intervalMinutes !== undefined) {
      store.intervalMinutes = clampSyncIntervalMinutes(parsed.intervalMinutes);
      store.intervalUserConfigured = true;
    } else {
      store.intervalMinutes = DEFAULT_AUTO_SYNC_MINUTES;
      store.intervalUserConfigured = false;
    }
    store.dataMode = 'live';
    return true;
  } catch {
    return false;
  }
}

function persistCatalogSnapshot() {
  try {
    if (!fs.existsSync(CACHE_DIR)) {
      fs.mkdirSync(CACHE_DIR, { recursive: true });
    }
    const payload = {
      products: store.products,
      searchTerms: store.searchTerms,
      scrapeLogs: store.scrapeLogs.slice(0, 20),
      lastUpdated: store.lastUpdated,
      lastSyncedAt: store.lastSyncedAt,
      syncCycleIndex: store.syncCycleIndex,
      autoSyncEnabled: store.autoSyncEnabled,
      intervalMinutes: store.intervalMinutes,
      intervalUserConfigured: store.intervalUserConfigured,
    };
    fs.writeFileSync(CACHE_FILE, JSON.stringify(payload), 'utf-8');
  } catch (err) {
    console.warn('Could not persist live catalog snapshot:', err);
  }
}

let trafficStore: TrafficStoreState = createEmptyTrafficStore();
let trafficFlushTimer: NodeJS.Timeout | null = null;

function loadTrafficStore() {
  try {
    if (!fs.existsSync(TRAFFIC_FILE)) return;
    const raw = fs.readFileSync(TRAFFIC_FILE, 'utf-8');
    trafficStore = hydrateTrafficStore(JSON.parse(raw));
  } catch {
    trafficStore = createEmptyTrafficStore();
  }
}

function flushTrafficStoreNow() {
  if (trafficFlushTimer) {
    clearTimeout(trafficFlushTimer);
    trafficFlushTimer = null;
  }
  try {
    if (!fs.existsSync(CACHE_DIR)) {
      fs.mkdirSync(CACHE_DIR, { recursive: true });
    }
    fs.writeFileSync(TRAFFIC_FILE, JSON.stringify(trafficStore), 'utf-8');
  } catch (err) {
    console.warn('Could not persist backend traffic log:', err);
  }
}

function scheduleTrafficFlush() {
  if (trafficFlushTimer) return;
  trafficFlushTimer = setTimeout(() => {
    trafficFlushTimer = null;
    flushTrafficStoreNow();
  }, 2000);
  trafficFlushTimer.unref();
}

let claimedDevCredential: ClaimedDevCredential | null = null;
let devTokenVersion = 1;
const devLoginAttempts = new Map<string, { count: number; resetAtMs: number }>();

function loadDevCredential() {
  try {
    if (!fs.existsSync(DEV_AUTH_FILE)) return;
    const raw = JSON.parse(fs.readFileSync(DEV_AUTH_FILE, 'utf-8')) as Partial<ClaimedDevCredential>;
    if (typeof raw.saltHex === 'string' && typeof raw.hashHex === 'string') {
      claimedDevCredential = {
        saltHex: raw.saltHex,
        hashHex: raw.hashHex,
        claimedAt: typeof raw.claimedAt === 'string' ? raw.claimedAt : new Date().toISOString(),
      };
    }
  } catch {
    claimedDevCredential = null;
  }
}

function saveDevCredential(cred: ClaimedDevCredential) {
  if (!fs.existsSync(CACHE_DIR)) {
    fs.mkdirSync(CACHE_DIR, { recursive: true });
  }
  fs.writeFileSync(DEV_AUTH_FILE, JSON.stringify(cred), 'utf-8');
  claimedDevCredential = cred;
}

function extractClientIp(req: express.Request): string {
  const cfIp = req.headers['cf-connecting-ip'];
  if (typeof cfIp === 'string' && cfIp.trim()) {
    return normalizeClientIp(cfIp);
  }
  const forwardedFor = req.headers['x-forwarded-for'];
  if (Array.isArray(forwardedFor) && forwardedFor.length > 0) {
    return normalizeClientIp(forwardedFor[0]);
  }
  if (typeof forwardedFor === 'string' && forwardedFor.trim()) {
    return normalizeClientIp(forwardedFor);
  }
  return normalizeClientIp(req.ip || req.socket.remoteAddress || 'unknown');
}

function createVisitorFingerprint(req: express.Request, clientIp: string): string {
  const ua = req.get('user-agent') || '';
  return crypto
    .createHash('sha256')
    .update(`${TRAFFIC_HASH_SALT}:${clientIp}:${ua}`)
    .digest('hex')
    .slice(0, 12);
}

function isDevRequestAuthenticated(req: express.Request): boolean {
  const token = extractBearerToken(req.get('authorization'));
  return verifyDevSessionToken(token, DEV_SESSION_SECRET, devTokenVersion);
}

function requireDevAuth(
  req: express.Request,
  res: express.Response,
  next: express.NextFunction
) {
  if (!isDevRequestAuthenticated(req)) {
    res.status(401).json({ ok: false, error: 'Developer authentication required.' });
    return;
  }
  next();
}

function getFeedStatus(): FeedSyncStatus {
  return {
    autoSyncEnabled: store.autoSyncEnabled,
    intervalMinutes: store.intervalMinutes,
    nextSyncAt: store.autoSyncEnabled ? store.nextSyncAt : null,
    lastSyncedAt: store.lastSyncedAt,
    categoriesCovered: countDistinctCategories(store.products),
    totalCategories: JUMIA_CATEGORY_PRESETS.length,
  };
}

function mergeProductsIntoStore(incoming: JumiaProduct[], replaceBenchmarks = false) {
  store.products = mergeAndPruneProducts(store.products, incoming, { replaceBenchmarks });
  store.searchTerms = refreshSearchTermsFromProducts(store.searchTerms, store.products);
  store.lastUpdated = new Date().toISOString();
  persistCatalogSnapshot();
}

function sleep(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function fetchJumiaPage(
  url: string,
  timeoutMs = REQUEST_TIMEOUT_MS
): Promise<{
  ok: boolean;
  status: number;
  html?: string;
  blocked?: boolean;
  error?: string;
}> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const response = await fetch(url, {
      method: 'GET',
      redirect: 'follow',
      signal: controller.signal,
      headers: {
        'User-Agent': BOT_USER_AGENT,
        Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
        'Accept-Language': 'en-NG,en;q=0.9',
      },
    });

    if (response.url) {
      const redirectCheck = validateJumiaUrl(response.url);
      if (!redirectCheck.valid) {
        return {
          ok: false,
          status: 400,
          error: 'Redirected outside allowed jumia.com.ng domain.',
        };
      }
    }

    const html = await response.text();
    const isCfChallenge =
      response.status === 403 ||
      response.status === 503 ||
      /Just a moment\.\.\.|cf-chl-opt|Performing security verification/i.test(html);

    if (isCfChallenge) {
      return {
        ok: false,
        status: response.status,
        blocked: true,
        error: `Cloudflare verification challenge encountered (HTTP ${response.status}).`,
      };
    }

    if (!response.ok) {
      return {
        ok: false,
        status: response.status,
        error: `Jumia returned HTTP ${response.status}.`,
      };
    }

    return { ok: true, status: response.status, html };
  } catch (err) {
    const isAbort = err instanceof Error && err.name === 'AbortError';
    const message = isAbort
      ? 'Request to jumia.com.ng timed out after 25s. Try 1 page or use the HTML Snapshot Importer.'
      : err instanceof Error
        ? err.message
        : 'Network error while fetching Jumia page.';
    return { ok: false, status: 502, error: message };
  } finally {
    clearTimeout(timer);
  }
}

async function enrichStockFromProductPages(items: JumiaProduct[], maxCount = 6): Promise<JumiaProduct[]> {
  const head = items.slice(0, maxCount);
  const tail = items.slice(maxCount);

  const enrichedHead = await Promise.all(
    head.map(async (item) => {
      const validation = validateJumiaUrl(item.url);
      if (!validation.valid || !validation.normalizedUrl) return item;
      const res = await fetchJumiaPage(validation.normalizedUrl, 8000);
      if (!res.ok || !res.html) return item;
      const stock = extractProductPageStockInfo(res.html);
      if (!stock) return item;

      const updatedMetrics = estimateSalesAndDemand({
        reviewCount: item.reviewCount,
        rating: item.rating,
        pageNumber: item.pageNumber,
        pagePosition: item.pagePosition,
        discountPct: item.discountPct,
        stockStatus: stock.status,
        isExpress: item.isExpress,
      });

      return {
        ...item,
        stockStatus: stock.status,
        stockUnits: stock.units,
        stockText: stock.stockText,
        estimatedMonthlySales: updatedMetrics.estimatedMonthlySales,
        estimatedMonthlyRevenueNgn: updatedMetrics.estimatedMonthlySales * item.priceNgn,
        demandScore: updatedMetrics.demandScore,
      };
    })
  );

  return [...enrichedHead, ...tail];
}

let activeHydration: Promise<{ liveCount: number; ok: boolean }> | null = null;
let autoSyncTimer: NodeJS.Timeout | null = null;

function scheduleNextAutoSync() {
  if (autoSyncTimer) {
    clearTimeout(autoSyncTimer);
    autoSyncTimer = null;
  }
  if (!store.autoSyncEnabled) {
    store.nextSyncAt = null;
    return;
  }
  const delayMs = store.intervalMinutes * 60 * 1000;
  store.nextSyncAt = new Date(Date.now() + delayMs).toISOString();
  autoSyncTimer = setTimeout(() => {
    hydrateLiveCatalog('next')
      .catch((err) => {
        console.error('Scheduled live feed refresh failed:', err);
      })
      .finally(() => {
        scheduleNextAutoSync();
      });
  }, delayMs);
  autoSyncTimer.unref();
}

async function hydrateLiveCatalog(
  scope: 'core' | 'next' | 'all' = 'core'
): Promise<{ liveCount: number; ok: boolean }> {
  if (activeHydration) return activeHydration;
  const hadLiveBefore = store.products.some((p) => p.source !== 'benchmark');
  if (!hadLiveBefore) {
    store.dataMode = 'hydrating';
  }

  activeHydration = (async () => {
    let targetPresets = JUMIA_CATEGORY_PRESETS;
    let cycleLabel = `All ${JUMIA_CATEGORY_PRESETS.length} Categories`;

    if (scope === 'core') {
      const coreSlugs = new Set([
        'phones-tablets',
        'home-office-appliances',
        'electronics',
        'computing',
        'home-office',
        'health-beauty',
        'groceries',
        'womens-fashion',
      ]);
      targetPresets = JUMIA_CATEGORY_PRESETS.filter((p) => coreSlugs.has(p.slug));
      cycleLabel = `${targetPresets.length} Core Categories`;
    } else if (scope === 'next') {
      const batchIndex = store.syncCycleIndex;
      const totalBatches = Math.ceil(JUMIA_CATEGORY_PRESETS.length / 8);
      targetPresets = getSyncBatch(JUMIA_CATEGORY_PRESETS, batchIndex, 8);
      cycleLabel = `Feed Cycle ${(batchIndex % totalBatches) + 1}/${totalBatches} (${targetPresets.length} Categories)`;
      store.syncCycleIndex = (batchIndex + 1) % totalBatches;
    }

    const collected: JumiaProduct[] = [];
    for (let i = 0; i < targetPresets.length; i += 4) {
      const batch = targetPresets.slice(i, i + 4);
      const batchResults = await Promise.all(
        batch.map(async (preset) => {
          const res = await fetchJumiaPage(preset.url, 18000);
          if (!res.ok || !res.html) return [];
          const items = extractProductsFromJumiaHtml(res.html, {
            pageNumber: 1,
            source: 'live-scrape',
            fallbackCategory: preset.label,
          });
          // Enrich top 2 items per category for real live stock signals while keeping all 40 page-1 listings
          return enrichStockFromProductPages(items, 2);
        })
      );
      for (const list of batchResults) {
        collected.push(...list);
      }
      if (i + 4 < targetPresets.length) {
        await sleep(350);
      }
    }

    if (collected.length > 0) {
      store.lastSyncedAt = new Date().toISOString();
      store.dataMode = 'live';
      const logEntry: ScrapeRunLog = {
        id: `sync-${Date.now()}`,
        targetUrl: 'https://www.jumia.com.ng/',
        categoryOrQuery: `Live Feed Sync: ${cycleLabel}`,
        pagesRequested: targetPresets.length,
        productsExtracted: collected.length,
        source: 'live-scrape',
        status: 'success',
        message: `Synced ${collected.length} live products across ${cycleLabel}.`,
        timestamp: store.lastSyncedAt,
      };
      store.scrapeLogs = [logEntry, ...store.scrapeLogs].slice(0, 20);
      mergeProductsIntoStore(collected, true);
      return { liveCount: collected.length, ok: true };
    }

    const existingLive = store.products.filter((p) => p.source !== 'benchmark').length;
    store.dataMode = existingLive > 0 ? 'live' : 'fallback';
    return { liveCount: existingLive, ok: existingLive > 0 };
  })().finally(() => {
    activeHydration = null;
  });

  return activeHydration;
}

async function createApp() {
  const app = express();
  app.set('trust proxy', 1);
  app.disable('x-powered-by');
  app.use(express.json({ limit: '4mb' }));

  app.use((req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    if (req.path.startsWith('/api/')) {
      res.setHeader('Cache-Control', 'no-store');
    }

    if (shouldRecordTrafficRequest(req.path, req.method, req.get('accept') || '')) {
      const startNs = process.hrtime.bigint();
      const ipAddress = extractClientIp(req);
      const visitorId = createVisitorFingerprint(req, ipAddress);
      const userAgent = req.get('user-agent') || '';
      const referer = req.get('referer') || '';
      const method = req.method;
      const reqPath = req.path;

      res.on('finish', () => {
        if (!trafficStore.recordingEnabled) return;
        const durationMs = Number(process.hrtime.bigint() - startNs) / 1_000_000;
        trafficStore = recordTrafficEvent(trafficStore, {
          method,
          path: reqPath,
          statusCode: res.statusCode,
          durationMs,
          userAgent,
          referer,
          ipAddress,
          visitorId,
        });
        scheduleTrafficFlush();
      });
    }

    next();
  });

  app.get('/api/health', (_req, res) => {
    const liveCount = store.products.filter((p) => p.source !== 'benchmark').length;
    res.json({
      ok: true,
      dataMode: store.dataMode,
      liveCount,
      lastSyncedAt: store.lastSyncedAt,
    });
  });

  app.get('/api/market-data', (_req, res) => {
    const lastSyncAgeMs = store.lastSyncedAt ? Date.now() - Date.parse(store.lastSyncedAt) : Infinity;
    if (
      store.autoSyncEnabled &&
      !activeHydration &&
      lastSyncAgeMs > store.intervalMinutes * 60 * 1000
    ) {
      hydrateLiveCatalog('next')
        .catch((err) => {
          console.error('Background stale feed refresh failed:', err);
        })
        .finally(() => {
          scheduleNextAutoSync();
        });
    }

    const liveCount = store.products.filter((p) => p.source !== 'benchmark').length;
    res.json({
      products: store.products,
      searchTerms: store.searchTerms,
      scrapeLogs: store.scrapeLogs,
      lastUpdated: store.lastUpdated,
      dataMode: store.dataMode,
      liveCount,
      feedStatus: getFeedStatus(),
    });
  });

  app.post('/api/sync-live', async (req, res) => {
    const body = (req.body || {}) as { scope?: string };
    const scope =
      body.scope === 'all' ? 'all' : body.scope === 'next' ? 'next' : 'core';
    const result = await hydrateLiveCatalog(scope);
    scheduleNextAutoSync();
    const liveCount = store.products.filter((p) => p.source !== 'benchmark').length;
    res.json({
      ok: result.ok,
      liveCount,
      totalProducts: store.products.length,
      dataMode: store.dataMode,
      feedStatus: getFeedStatus(),
    });
  });

  app.post('/api/feed-settings', (req, res) => {
    const body = (req.body || {}) as {
      autoSyncEnabled?: boolean;
      intervalMinutes?: number;
    };
    if (typeof body.autoSyncEnabled === 'boolean') {
      store.autoSyncEnabled = body.autoSyncEnabled;
    }
    if (body.intervalMinutes !== undefined) {
      store.intervalMinutes = clampSyncIntervalMinutes(body.intervalMinutes);
      store.intervalUserConfigured = true;
    }
    scheduleNextAutoSync();
    persistCatalogSnapshot();
    res.json({
      ok: true,
      feedStatus: getFeedStatus(),
    });
  });

  app.post('/api/analyze-opportunity', async (req, res) => {
    const body = req.body as {
      query?: string;
      mode?: 'product' | 'category';
      categoryUrl?: string;
      proposedPriceNgn?: number | null;
      unitCostNgn?: number | null;
      useExpress?: boolean;
    };

    const mode = body.mode === 'category' ? 'category' : 'product';
    const rawQuery = typeof body.query === 'string' ? body.query.trim().slice(0, 120) : '';
    if (!rawQuery && !body.categoryUrl) {
      res.status(400).json({
        ok: false,
        error: 'Enter a product name or select a category to analyze.',
      });
      return;
    }

    let targetUrl = '';
    if (mode === 'category' && body.categoryUrl) {
      const validation = validateJumiaUrl(body.categoryUrl);
      if (!validation.valid || !validation.normalizedUrl) {
        res.status(400).json({ ok: false, error: validation.error || 'Invalid category URL.' });
        return;
      }
      targetUrl = validation.normalizedUrl;
    } else {
      const preset = JUMIA_CATEGORY_PRESETS.find(
        (c) => c.label.toLowerCase() === rawQuery.toLowerCase()
      );
      targetUrl = mode === 'category' && preset ? preset.url : buildJumiaSearchUrl(rawQuery, 1);
    }

    const pageRes = await fetchJumiaPage(targetUrl);
    if (!pageRes.ok || !pageRes.html) {
      res.status(pageRes.blocked ? 503 : 502).json({
        ok: false,
        blockedByProtection: Boolean(pageRes.blocked),
        error: pageRes.error || 'Failed to fetch live competitor data from jumia.com.ng.',
      });
      return;
    }

    const totalCatalogListings = extractTotalListingsFromHtml(pageRes.html);
    let extracted = extractProductsFromJumiaHtml(pageRes.html, {
      pageNumber: 1,
      source: 'live-scrape',
      fallbackCategory: mode === 'category' ? rawQuery : `Query: ${rawQuery}`,
    });

    if (extracted.length > 0) {
      extracted = await enrichStockFromProductPages(extracted, 6);
      mergeProductsIntoStore(extracted, false);
      store.dataMode = 'live';

      if (mode === 'product' && rawQuery.length > 1) {
        const avgPrice = Math.round(
          extracted.reduce((s, p) => s + p.priceNgn, 0) / extracted.length
        );
        const topBrand = extracted[0]?.brand || 'Mixed';
        const cleanTerm = rawQuery.toLowerCase();
        const existingIdx = store.searchTerms.findIndex((t) => t.term.toLowerCase() === cleanTerm);
        const updatedTerm: SearchDemandTerm = {
          term: cleanTerm,
          category: extracted[0]?.category || 'Marketplace',
          monthlySearchVolume: Math.max(8500, Math.round((extracted[0]?.reviewCount || 400) * 7.5)),
          growthPct: 22,
          avgPage1PriceNgn: avgPrice,
          competingListings: totalCatalogListings ?? extracted.length,
          topBrand,
        };
        if (existingIdx >= 0) store.searchTerms[existingIdx] = updatedTerm;
        else store.searchTerms = [updatedTerm, ...store.searchTerms];
      }
    }

    const logEntry: ScrapeRunLog = {
      id: `opp-${Date.now()}`,
      targetUrl,
      categoryOrQuery: `Opportunity Check: ${rawQuery}`,
      pagesRequested: 1,
      productsExtracted: extracted.length,
      source: 'live-scrape',
      status: extracted.length > 0 ? 'success' : 'error',
      message:
        extracted.length > 0
          ? `Analyzed ${extracted.length} live competitors (${(totalCatalogListings ?? extracted.length).toLocaleString()} total on Jumia) for "${rawQuery}".`
          : `No live listings found on jumia.com.ng for "${rawQuery}".`,
      timestamp: new Date().toISOString(),
    };
    store.scrapeLogs = [logEntry, ...store.scrapeLogs].slice(0, 20);

    const report = analyzeProductOpportunity({
      query: rawQuery,
      mode,
      competitors: extracted,
      totalCatalogListings: totalCatalogListings ?? extracted.length,
      proposedPriceNgn:
        typeof body.proposedPriceNgn === 'number' && Number.isFinite(body.proposedPriceNgn)
          ? body.proposedPriceNgn
          : null,
      unitCostNgn:
        typeof body.unitCostNgn === 'number' && Number.isFinite(body.unitCostNgn)
          ? body.unitCostNgn
          : null,
      useExpress: body.useExpress !== false,
    });

    res.json({
      ok: true,
      report,
      liveScrapedAt: new Date().toISOString(),
      totalTrackedProducts: store.products.length,
    });
  });

  app.post('/api/scrape', async (req, res) => {
    const body = req.body as {
      targetUrl?: string;
      keyword?: string;
      pages?: number;
      fallbackCategory?: string;
    };

    const pagesRequested = Math.min(MAX_PAGES_PER_SCRAPE, Math.max(1, Number(body.pages) || 1));
    const rawTarget =
      typeof body.keyword === 'string' && body.keyword.trim().length > 0
        ? buildJumiaSearchUrl(body.keyword.trim(), 1)
        : typeof body.targetUrl === 'string'
          ? body.targetUrl
          : '';

    const validation = validateJumiaUrl(rawTarget);
    if (!validation.valid || !validation.normalizedUrl) {
      res.status(400).json({
        ok: false,
        error: validation.error || 'Invalid Jumia Nigeria URL.',
      });
      return;
    }

    const extractedAll: JumiaProduct[] = [];
    let blockedByProtection = false;
    let lastError = '';

    for (let page = 1; page <= pagesRequested; page++) {
      const pagedUrl = buildPagedUrl(validation.normalizedUrl, page);
      const result = await fetchJumiaPage(pagedUrl);

      if (!result.ok || !result.html) {
        if (result.blocked) blockedByProtection = true;
        lastError = result.error || 'Failed to fetch page.';
        break;
      }

      const items = extractProductsFromJumiaHtml(result.html, {
        pageNumber: page,
        source: 'live-scrape',
        fallbackCategory: body.fallbackCategory || 'Scraped Catalog',
      });

      const enriched = page === 1 ? await enrichStockFromProductPages(items, 4) : items;
      extractedAll.push(...enriched);

      if (page < pagesRequested) {
        await sleep(350);
      }
    }

    const logEntry: ScrapeRunLog = {
      id: `run-${Date.now()}`,
      targetUrl: validation.normalizedUrl,
      categoryOrQuery: body.keyword?.trim() || body.fallbackCategory || validation.normalizedUrl,
      pagesRequested,
      productsExtracted: extractedAll.length,
      source: 'live-scrape',
      status: extractedAll.length > 0 ? 'success' : blockedByProtection ? 'blocked' : 'error',
      message:
        extractedAll.length > 0
          ? `Extracted ${extractedAll.length} live products across ${pagesRequested} page(s) from jumia.com.ng.`
          : lastError || 'No product cards matched on the target page.',
      timestamp: new Date().toISOString(),
    };

    store.scrapeLogs = [logEntry, ...store.scrapeLogs].slice(0, 20);

    if (extractedAll.length > 0) {
      mergeProductsIntoStore(extractedAll, false);
      store.dataMode = 'live';
      if (body.keyword && body.keyword.trim().length > 1) {
        const cleanTerm = body.keyword.trim().toLowerCase();
        const avgPrice = Math.round(
          extractedAll.reduce((s, p) => s + p.priceNgn, 0) / extractedAll.length
        );
        const topBrand = extractedAll[0]?.brand || 'Mixed';
        const existingIdx = store.searchTerms.findIndex((t) => t.term.toLowerCase() === cleanTerm);
        const newTerm: SearchDemandTerm = {
          term: cleanTerm,
          category: extractedAll[0]?.category || 'General',
          monthlySearchVolume: Math.max(12500, Math.round(extractedAll[0]?.reviewCount * 8) || 18000),
          growthPct: 24,
          avgPage1PriceNgn: avgPrice,
          competingListings: extractedAll.length,
          topBrand,
        };
        if (existingIdx >= 0) {
          store.searchTerms[existingIdx] = newTerm;
        } else {
          store.searchTerms = [newTerm, ...store.searchTerms];
        }
      }
    }

    res.json({
      ok: extractedAll.length > 0,
      blockedByProtection,
      productsAdded: extractedAll.length,
      totalProducts: store.products.length,
      newProducts: extractedAll.slice(0, 200),
      log: logEntry,
      error: extractedAll.length === 0 ? logEntry.message : undefined,
    });
  });

  app.post('/api/parse-html', (req, res) => {
    const body = req.body as {
      html?: string;
      pageNumber?: number;
      fallbackCategory?: string;
    };

    if (typeof body.html !== 'string' || body.html.trim().length < 20) {
      res.status(400).json({
        ok: false,
        error: 'Paste valid HTML from a Jumia Nigeria catalog or search page.',
      });
      return;
    }

    const pageNumber = Math.min(10, Math.max(1, Number(body.pageNumber) || 1));
    const extracted = extractProductsFromJumiaHtml(body.html, {
      pageNumber,
      source: 'html-import',
      fallbackCategory: body.fallbackCategory || 'Imported HTML',
    });

    if (extracted.length === 0) {
      res.status(422).json({
        ok: false,
        error: 'No Jumia product cards (article.prd or __STORE__) were found in the supplied HTML.',
      });
      return;
    }

    const logEntry: ScrapeRunLog = {
      id: `imp-${Date.now()}`,
      targetUrl: 'https://www.jumia.com.ng/ (HTML Snapshot)',
      categoryOrQuery: body.fallbackCategory || extracted[0]?.category || 'HTML Import',
      pagesRequested: 1,
      productsExtracted: extracted.length,
      source: 'html-import',
      status: 'success',
      message: `Parsed ${extracted.length} products from uploaded Jumia HTML snapshot.`,
      timestamp: new Date().toISOString(),
    };

    store.scrapeLogs = [logEntry, ...store.scrapeLogs].slice(0, 20);
    mergeProductsIntoStore(extracted, false);
    store.dataMode = 'live';

    res.json({
      ok: true,
      productsAdded: extracted.length,
      totalProducts: store.products.length,
      newProducts: extracted,
      log: logEntry,
    });
  });

  app.post('/api/reset-demo', (_req, res) => {
    store.products = [...BENCHMARK_PRODUCTS];
    store.searchTerms = [...BENCHMARK_SEARCH_TERMS];
    store.scrapeLogs = [];
    store.dataMode = 'fallback';
    store.lastSyncedAt = null;
    store.syncCycleIndex = 0;
    store.lastUpdated = new Date().toISOString();
    try {
      if (fs.existsSync(CACHE_FILE)) fs.unlinkSync(CACHE_FILE);
    } catch {
      // Ignore cache removal failure
    }
    res.json({
      ok: true,
      products: store.products,
      searchTerms: store.searchTerms,
      scrapeLogs: store.scrapeLogs,
      lastUpdated: store.lastUpdated,
      dataMode: store.dataMode,
      liveCount: 0,
      feedStatus: getFeedStatus(),
    });
  });

  app.get('/api/dev-auth/status', (req, res) => {
    const configuredViaEnv = Boolean(process.env.DEV_TRAFFIC_PASSCODE?.trim());
    res.json({
      ok: true,
      configuredViaEnv,
      claimed: Boolean(claimedDevCredential),
      authenticated: isDevRequestAuthenticated(req),
    });
  });

  app.post('/api/dev-auth/claim', (req, res) => {
    if (process.env.DEV_TRAFFIC_PASSCODE?.trim()) {
      res.status(409).json({
        ok: false,
        error: 'Developer passcode is configured via environment variables.',
      });
      return;
    }
    if (claimedDevCredential) {
      res.status(409).json({
        ok: false,
        error: 'Developer passcode has already been claimed. Sign in instead.',
      });
      return;
    }
    const body = (req.body || {}) as { passcode?: unknown };
    const passcode = typeof body.passcode === 'string' ? body.passcode.trim() : '';
    if (passcode.length < MIN_DEV_PASSCODE_LENGTH) {
      res.status(400).json({
        ok: false,
        error: `Developer passcode must be at least ${MIN_DEV_PASSCODE_LENGTH} characters.`,
      });
      return;
    }

    try {
      const hashed = hashDevPasscode(passcode);
      saveDevCredential(hashed);
      const session = createDevSessionToken(DEV_SESSION_SECRET, devTokenVersion);
      res.json({ ok: true, token: session.token, expiresAt: session.expiresAt });
    } catch {
      res.status(500).json({ ok: false, error: 'Failed to save developer credential.' });
    }
  });

  app.post('/api/dev-auth/login', (req, res) => {
    const clientIp = extractClientIp(req);
    const now = Date.now();
    const record = devLoginAttempts.get(clientIp);
    if (record && record.resetAtMs > now && record.count >= 10) {
      res.status(429).json({
        ok: false,
        error: 'Too many sign-in attempts. Wait 15 minutes and try again.',
      });
      return;
    }

    const body = (req.body || {}) as { passcode?: unknown };
    const passcode = typeof body.passcode === 'string' ? body.passcode.trim() : '';
    const envPasscode = process.env.DEV_TRAFFIC_PASSCODE;

    if (!envPasscode?.trim() && !claimedDevCredential) {
      res.status(400).json({
        ok: false,
        error: 'No developer passcode configured yet. Claim your developer passcode first.',
      });
      return;
    }

    const valid = verifyDeveloperPasscode(passcode, envPasscode, claimedDevCredential);
    if (!valid) {
      const nextCount = record && record.resetAtMs > now ? record.count + 1 : 1;
      devLoginAttempts.set(clientIp, {
        count: nextCount,
        resetAtMs: record && record.resetAtMs > now ? record.resetAtMs : now + 15 * 60 * 1000,
      });
      res.status(401).json({ ok: false, error: 'Invalid developer passcode.' });
      return;
    }

    devLoginAttempts.delete(clientIp);
    const session = createDevSessionToken(DEV_SESSION_SECRET, devTokenVersion);
    res.json({ ok: true, token: session.token, expiresAt: session.expiresAt });
  });

  app.post('/api/dev-auth/logout', requireDevAuth, (_req, res) => {
    devTokenVersion += 1;
    res.json({ ok: true });
  });

  app.get('/api/traffic', requireDevAuth, (req, res) => {
    const rawCategory = typeof req.query.category === 'string' ? req.query.category : 'all';
    const category: 'all' | TrafficCategory =
      rawCategory === 'page' || rawCategory === 'api' || rawCategory === 'export' || rawCategory === 'health'
        ? rawCategory
        : 'all';

    const rawStatus = typeof req.query.statusGroup === 'string' ? req.query.statusGroup : 'all';
    const statusGroup =
      rawStatus === '2xx' || rawStatus === '3xx' || rawStatus === '4xx' || rawStatus === '5xx'
        ? rawStatus
        : 'all';

    const search = typeof req.query.search === 'string' ? req.query.search.slice(0, 100) : '';
    const limit = Number(req.query.limit) || 80;

    res.json(
      summarizeTrafficReport(trafficStore, {
        category,
        statusGroup,
        search,
        limit,
      })
    );
  });

  app.post('/api/traffic/settings', requireDevAuth, (req, res) => {
    const body = (req.body || {}) as { recordingEnabled?: unknown };
    if (typeof body.recordingEnabled !== 'boolean') {
      res.status(400).json({ ok: false, error: 'recordingEnabled boolean is required.' });
      return;
    }
    trafficStore = {
      ...trafficStore,
      recordingEnabled: body.recordingEnabled,
    };
    flushTrafficStoreNow();
    res.json({
      ok: true,
      recordingEnabled: trafficStore.recordingEnabled,
    });
  });

  app.post('/api/traffic/clear', requireDevAuth, (_req, res) => {
    const preservedEnabled = trafficStore.recordingEnabled;
    trafficStore = {
      ...createEmptyTrafficStore(),
      recordingEnabled: preservedEnabled,
    };
    flushTrafficStoreNow();
    res.json({
      ok: true,
      report: summarizeTrafficReport(trafficStore),
    });
  });

  app.get('/api/traffic/export.csv', requireDevAuth, (_req, res) => {
    const csv = serializeTrafficCsv(trafficStore.recentEvents);
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', 'attachment; filename="glitz-backend-traffic.csv"');
    res.send(csv);
  });

  app.get('/api/export.csv', (_req, res) => {
    const csv = serializeProductsToCsv(store.products);
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', 'attachment; filename="jumia-ng-vendor-intel.csv"');
    res.send(csv);
  });

  app.all('/api/*', (_req, res) => {
    res.status(404).json({ ok: false, error: 'API endpoint not found.' });
  });

  app.use((err: unknown, _req: express.Request, res: express.Response, next: express.NextFunction) => {
    if (err && typeof err === 'object' && 'status' in err && (err as { status?: number }).status === 400) {
      res.status(400).json({ ok: false, error: 'Malformed JSON request payload.' });
      return;
    }
    next(err);
  });

  const isProduction =
    process.env.NODE_ENV === 'production' ||
    process.argv.includes('--prod') ||
    process.env.npm_lifecycle_event === 'start';

  if (!isProduction) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    const indexHtmlPath = path.join(distPath, 'index.html');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      if (!fs.existsSync(indexHtmlPath)) {
        res.status(503).send('Production build missing. Run "npm run build" before starting.');
        return;
      }
      res.sendFile(indexHtmlPath);
    });
  }

  const PORT = Number(process.env.PORT) || 3000;
  loadDevCredential();
  loadTrafficStore();
  const loadedFromDisk = loadCachedCatalog();
  const lastSyncAgeMs = store.lastSyncedAt ? Date.now() - Date.parse(store.lastSyncedAt) : Infinity;

  const server = app.listen(PORT, '0.0.0.0', () => {
    console.log(`Glitz Commerce Scrapper server listening on http://localhost:${PORT}`);
    scheduleNextAutoSync();

    // Hydrate immediately on boot if cache is missing or older than the configured interval
    if (!loadedFromDisk || lastSyncAgeMs > store.intervalMinutes * 60 * 1000) {
      hydrateLiveCatalog('core')
        .catch((err) => {
          console.error('Initial live hydration error:', err);
        })
        .finally(() => {
          scheduleNextAutoSync();
        });
    }
  });

  const shutdown = () => {
    if (autoSyncTimer) {
      clearTimeout(autoSyncTimer);
      autoSyncTimer = null;
    }
    flushTrafficStoreNow();
    server.close(() => {
      process.exit(0);
    });
    setTimeout(() => process.exit(0), 5000).unref();
  };

  process.on('SIGTERM', shutdown);
  process.on('SIGINT', shutdown);
}

createApp();
