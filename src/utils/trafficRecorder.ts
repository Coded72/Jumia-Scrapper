import type {
  TrafficBreakdownItem,
  TrafficCategory,
  TrafficClientType,
  TrafficDailySummary,
  TrafficEndpointSummary,
  TrafficEvent,
  TrafficIpSummary,
  TrafficReportResponse,
} from '../types/market.ts';
import { sanitizeCsvCell } from './analytics.ts';

export const MAX_RECENT_TRAFFIC_EVENTS = 500;
export const MAX_DAILY_TRAFFIC_DAYS = 90;
export const MAX_TRACKED_ENDPOINTS = 200;
export const MAX_DAILY_VISITOR_HASHES = 5000;

export interface TrafficDailyBucketInternal {
  date: string;
  requests: number;
  pageViews: number;
  apiCalls: number;
  errors: number;
  visitorIds: string[];
}

export interface TrafficEndpointInternal {
  key: string;
  method: string;
  path: string;
  category: TrafficCategory;
  count: number;
  errorCount: number;
  totalDurationMs: number;
  maxDurationMs: number;
  lastSeenAt: string;
}

export interface TrafficStoreState {
  recordingEnabled: boolean;
  startedAt: string;
  lastRecordedAt: string | null;
  totalRequests: number;
  totalErrors: number;
  knownVisitorIds: string[];
  dailyBuckets: Record<string, TrafficDailyBucketInternal>;
  endpoints: Record<string, TrafficEndpointInternal>;
  recentEvents: TrafficEvent[];
}

export interface RecordTrafficInput {
  method: string;
  path: string;
  statusCode: number;
  durationMs: number;
  userAgent?: string;
  referer?: string;
  ipAddress?: string;
  visitorId: string;
  timestamp?: string;
}

export interface TrafficFilterOptions {
  category?: 'all' | TrafficCategory;
  statusGroup?: 'all' | '2xx' | '3xx' | '4xx' | '5xx';
  search?: string;
  limit?: number;
  nowMs?: number;
}

const STATIC_EXTENSION_RE =
  /\.(?:js|mjs|cjs|ts|tsx|jsx|css|map|png|jpg|jpeg|gif|webp|svg|ico|woff|woff2|ttf|eot|txt|json)$/i;

export function createEmptyTrafficStore(startedAt = new Date().toISOString()): TrafficStoreState {
  return {
    recordingEnabled: true,
    startedAt,
    lastRecordedAt: null,
    totalRequests: 0,
    totalErrors: 0,
    knownVisitorIds: [],
    dailyBuckets: {},
    endpoints: {},
    recentEvents: [],
  };
}

export function sanitizeTrafficPath(rawPath: string): string {
  const pathOnly = (rawPath || '/').split('?')[0].trim() || '/';
  const normalized = pathOnly.startsWith('/') ? pathOnly : `/${pathOnly}`;
  return normalized.slice(0, 180);
}

export function normalizeClientIp(rawIp = ''): string {
  const first = rawIp.split(',')[0].trim();
  if (!first) return 'unknown';
  const stripped = first.startsWith('::ffff:') ? first.slice(7) : first;
  return stripped.slice(0, 64) || 'unknown';
}

export function shouldRecordTrafficRequest(
  rawPath: string,
  method: string,
  acceptHeader = ''
): boolean {
  const upperMethod = (method || 'GET').toUpperCase();
  if (upperMethod === 'OPTIONS' || upperMethod === 'HEAD') return false;

  const pathname = sanitizeTrafficPath(rawPath);

  // Skip self-inspection, developer auth, and developer console routes
  if (
    pathname === '/api/traffic' ||
    pathname.startsWith('/api/traffic/') ||
    pathname === '/api/dev-auth' ||
    pathname.startsWith('/api/dev-auth/') ||
    pathname === '/dev' ||
    pathname.startsWith('/dev/')
  ) {
    return false;
  }

  // Skip Vite dev runtime / static assets
  if (
    pathname.startsWith('/@') ||
    pathname.startsWith('/src/') ||
    pathname.startsWith('/node_modules/') ||
    pathname.startsWith('/assets/') ||
    pathname === '/favicon.ico' ||
    STATIC_EXTENSION_RE.test(pathname)
  ) {
    return false;
  }

  // Record all API & export routes
  if (pathname.startsWith('/api/')) {
    return true;
  }

  // Record navigation / HTML page loads
  if (upperMethod === 'GET') {
    if (!acceptHeader || acceptHeader.includes('text/html') || acceptHeader.includes('*/*')) {
      return true;
    }
  }

  return false;
}

export function classifyTrafficRoute(pathname: string): TrafficCategory {
  if (pathname === '/api/health') return 'health';
  if (pathname.endsWith('.csv') || pathname.includes('/export')) return 'export';
  if (pathname.startsWith('/api/')) return 'api';
  return 'page';
}

export function classifyClientType(userAgent = ''): TrafficClientType {
  const ua = userAgent.trim();
  if (!ua) return 'Unknown';
  if (
    /bot|crawl|spider|curl|wget|python|httpie|postman|insomnia|axios|node-fetch|undici|go-http-client|headless/i.test(
      ua
    )
  ) {
    return 'Bot / CLI';
  }
  if (/mobile|android|iphone|ipad|ipod|opera mini|iemobile/i.test(ua)) {
    return 'Mobile';
  }
  if (/mozilla|chrome|safari|firefox|edg|opr/i.test(ua)) {
    return 'Desktop';
  }
  return 'Unknown';
}

export function extractReferrerHost(referer = ''): string {
  const trimmed = referer.trim();
  if (!trimmed) return 'Direct';
  try {
    const parsed = new URL(trimmed);
    return (parsed.hostname || 'Direct').slice(0, 80);
  } catch {
    return 'Direct';
  }
}

export function recordTrafficEvent(
  state: TrafficStoreState,
  input: RecordTrafficInput
): TrafficStoreState {
  if (!state.recordingEnabled) return state;

  const timestamp = input.timestamp || new Date().toISOString();
  const dateKey = timestamp.slice(0, 10);
  const method = (input.method || 'GET').toUpperCase().slice(0, 12);
  const path = sanitizeTrafficPath(input.path);
  const category = classifyTrafficRoute(path);
  const statusCode = Number.isFinite(input.statusCode)
    ? Math.max(100, Math.min(599, Math.round(input.statusCode)))
    : 200;
  const durationMs = Number.isFinite(input.durationMs)
    ? Math.max(0, Math.round(input.durationMs * 10) / 10)
    : 0;
  const clientType = classifyClientType(input.userAgent);
  const referrer = extractReferrerHost(input.referer);
  const ipAddress = normalizeClientIp(input.ipAddress);
  const visitorId = (input.visitorId || 'anon').slice(0, 24);
  const isError = statusCode >= 400;

  const event: TrafficEvent = {
    id: `trf-${Date.parse(timestamp) || Date.now()}-${state.totalRequests + 1}`,
    timestamp,
    method,
    path,
    category,
    statusCode,
    durationMs,
    clientType,
    referrer,
    ipAddress,
    visitorId,
  };

  // Update recent ring buffer
  const nextRecent = [event, ...state.recentEvents].slice(0, MAX_RECENT_TRAFFIC_EVENTS);

  // Update known visitors set (bounded to keep memory & disk compact)
  const visitorSet = new Set(state.knownVisitorIds);
  if (visitorSet.size < 20_000) {
    visitorSet.add(visitorId);
  }

  // Update daily bucket
  const prevBucket = state.dailyBuckets[dateKey] ?? {
    date: dateKey,
    requests: 0,
    pageViews: 0,
    apiCalls: 0,
    errors: 0,
    visitorIds: [],
  };
  const dayVisitorSet = new Set(prevBucket.visitorIds);
  if (dayVisitorSet.size < MAX_DAILY_VISITOR_HASHES) {
    dayVisitorSet.add(visitorId);
  }

  const nextBuckets: Record<string, TrafficDailyBucketInternal> = {
    ...state.dailyBuckets,
    [dateKey]: {
      date: dateKey,
      requests: prevBucket.requests + 1,
      pageViews: prevBucket.pageViews + (category === 'page' ? 1 : 0),
      apiCalls: prevBucket.apiCalls + (category === 'api' || category === 'export' ? 1 : 0),
      errors: prevBucket.errors + (isError ? 1 : 0),
      visitorIds: Array.from(dayVisitorSet),
    },
  };

  // Prune daily buckets beyond retention window
  const bucketKeys = Object.keys(nextBuckets).sort();
  if (bucketKeys.length > MAX_DAILY_TRAFFIC_DAYS) {
    for (const oldKey of bucketKeys.slice(0, bucketKeys.length - MAX_DAILY_TRAFFIC_DAYS)) {
      delete nextBuckets[oldKey];
    }
  }

  // Update endpoint summary
  const endpointKey = `${method} ${path}`;
  const prevEndpoint = state.endpoints[endpointKey] ?? {
    key: endpointKey,
    method,
    path,
    category,
    count: 0,
    errorCount: 0,
    totalDurationMs: 0,
    maxDurationMs: 0,
    lastSeenAt: timestamp,
  };

  const nextEndpoints: Record<string, TrafficEndpointInternal> = {
    ...state.endpoints,
    [endpointKey]: {
      ...prevEndpoint,
      count: prevEndpoint.count + 1,
      errorCount: prevEndpoint.errorCount + (isError ? 1 : 0),
      totalDurationMs: Math.round((prevEndpoint.totalDurationMs + durationMs) * 10) / 10,
      maxDurationMs: Math.max(prevEndpoint.maxDurationMs, durationMs),
      lastSeenAt: timestamp,
    },
  };

  const endpointEntries = Object.entries(nextEndpoints);
  if (endpointEntries.length > MAX_TRACKED_ENDPOINTS) {
    endpointEntries.sort((a, b) => b[1].count - a[1].count);
    for (const [dropKey] of endpointEntries.slice(MAX_TRACKED_ENDPOINTS)) {
      delete nextEndpoints[dropKey];
    }
  }

  return {
    recordingEnabled: state.recordingEnabled,
    startedAt: state.startedAt,
    lastRecordedAt: timestamp,
    totalRequests: state.totalRequests + 1,
    totalErrors: state.totalErrors + (isError ? 1 : 0),
    knownVisitorIds: Array.from(visitorSet),
    dailyBuckets: nextBuckets,
    endpoints: nextEndpoints,
    recentEvents: nextRecent,
  };
}

function buildBreakdown(counts: Array<{ label: string; count: number }>, total: number): TrafficBreakdownItem[] {
  const safeTotal = Math.max(1, total);
  return counts.map((item) => ({
    label: item.label,
    count: item.count,
    sharePct: total > 0 ? Math.round((item.count / safeTotal) * 100) : 0,
  }));
}

export function summarizeTrafficReport(
  state: TrafficStoreState,
  filters: TrafficFilterOptions = {}
): TrafficReportResponse {
  const nowMs = filters.nowMs ?? Date.now();
  const cutoff24hMs = nowMs - 24 * 60 * 60 * 1000;

  const events24h = state.recentEvents.filter((ev) => {
    const ts = Date.parse(ev.timestamp);
    return Number.isFinite(ts) && ts >= cutoff24hMs;
  });

  const durations = state.recentEvents
    .map((ev) => ev.durationMs)
    .filter((d) => Number.isFinite(d))
    .sort((a, b) => a - b);

  const avgLatencyMs =
    durations.length > 0
      ? Math.round((durations.reduce((sum, d) => sum + d, 0) / durations.length) * 10) / 10
      : 0;
  const p95Index = durations.length > 0 ? Math.min(durations.length - 1, Math.floor(durations.length * 0.95)) : 0;
  const p95LatencyMs = durations.length > 0 ? durations[p95Index] : 0;

  const pageViews24h = events24h.filter((ev) => ev.category === 'page').length;
  const apiCalls24h = events24h.filter((ev) => ev.category === 'api' || ev.category === 'export').length;
  const errorCount24h = events24h.filter((ev) => ev.statusCode >= 400).length;
  const uniqueVisitors24h = new Set(events24h.map((ev) => ev.visitorId)).size;

  const errorRatePct =
    state.totalRequests > 0
      ? Math.round((state.totalErrors / state.totalRequests) * 1000) / 10
      : 0;

  // Build 14-day daily series ending today (UTC)
  const dailySeries: TrafficDailySummary[] = [];
  for (let offset = 13; offset >= 0; offset--) {
    const dayDate = new Date(nowMs - offset * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
    const bucket = state.dailyBuckets[dayDate];
    dailySeries.push({
      date: dayDate,
      requests: bucket?.requests ?? 0,
      pageViews: bucket?.pageViews ?? 0,
      apiCalls: bucket?.apiCalls ?? 0,
      errors: bucket?.errors ?? 0,
      uniqueVisitors: bucket?.visitorIds.length ?? 0,
    });
  }

  const topEndpoints: TrafficEndpointSummary[] = Object.values(state.endpoints)
    .map((ep) => ({
      key: ep.key,
      method: ep.method,
      path: ep.path,
      category: ep.category,
      count: ep.count,
      errorCount: ep.errorCount,
      avgDurationMs: ep.count > 0 ? Math.round((ep.totalDurationMs / ep.count) * 10) / 10 : 0,
      maxDurationMs: ep.maxDurationMs,
      lastSeenAt: ep.lastSeenAt,
    }))
    .sort((a, b) => b.count - a.count)
    .slice(0, 15);

  const statusCounts = { '2xx': 0, '3xx': 0, '4xx': 0, '5xx': 0 };
  const clientCounts: Record<TrafficClientType, number> = {
    Desktop: 0,
    Mobile: 0,
    'Bot / CLI': 0,
    Unknown: 0,
  };

  for (const ev of state.recentEvents) {
    if (ev.statusCode >= 500) statusCounts['5xx']++;
    else if (ev.statusCode >= 400) statusCounts['4xx']++;
    else if (ev.statusCode >= 300) statusCounts['3xx']++;
    else statusCounts['2xx']++;

    clientCounts[ev.clientType] = (clientCounts[ev.clientType] ?? 0) + 1;
  }

  const recentTotal = state.recentEvents.length;
  const statusBreakdown = buildBreakdown(
    [
      { label: '2xx Success', count: statusCounts['2xx'] },
      { label: '3xx Redirect', count: statusCounts['3xx'] },
      { label: '4xx Client Error', count: statusCounts['4xx'] },
      { label: '5xx Server Error', count: statusCounts['5xx'] },
    ],
    recentTotal
  );

  const clientBreakdown = buildBreakdown(
    [
      { label: 'Desktop', count: clientCounts.Desktop },
      { label: 'Mobile', count: clientCounts.Mobile },
      { label: 'Bot / CLI', count: clientCounts['Bot / CLI'] },
      { label: 'Unknown', count: clientCounts.Unknown },
    ],
    recentTotal
  );

  const ipMap = new Map<string, TrafficIpSummary>();
  for (const ev of state.recentEvents) {
    const ip = ev.ipAddress || 'unknown';
    const existing = ipMap.get(ip);
    const isErr = ev.statusCode >= 400 ? 1 : 0;
    if (!existing) {
      ipMap.set(ip, {
        ipAddress: ip,
        hits: 1,
        errorCount: isErr,
        lastClientType: ev.clientType,
        lastSeenAt: ev.timestamp,
      });
    } else {
      existing.hits += 1;
      existing.errorCount += isErr;
      if (ev.timestamp > existing.lastSeenAt) {
        existing.lastSeenAt = ev.timestamp;
        existing.lastClientType = ev.clientType;
      }
    }
  }
  const topIps = Array.from(ipMap.values())
    .sort((a, b) => b.hits - a.hits)
    .slice(0, 15);

  const categoryFilter = filters.category ?? 'all';
  const statusFilter = filters.statusGroup ?? 'all';
  const searchQuery = (filters.search ?? '').trim().toLowerCase();
  const limit = Math.min(200, Math.max(10, Number(filters.limit) || 60));

  const filteredEvents = state.recentEvents
    .filter((ev) => {
      if (categoryFilter !== 'all' && ev.category !== categoryFilter) return false;
      if (statusFilter === '2xx' && (ev.statusCode < 200 || ev.statusCode >= 300)) return false;
      if (statusFilter === '3xx' && (ev.statusCode < 300 || ev.statusCode >= 400)) return false;
      if (statusFilter === '4xx' && (ev.statusCode < 400 || ev.statusCode >= 500)) return false;
      if (statusFilter === '5xx' && ev.statusCode < 500) return false;
      if (searchQuery) {
        const hay = `${ev.method} ${ev.path} ${ev.referrer} ${ev.clientType} ${ev.ipAddress || ''}`.toLowerCase();
        if (!hay.includes(searchQuery)) return false;
      }
      return true;
    })
    .slice(0, limit);

  return {
    ok: true,
    recordingEnabled: state.recordingEnabled,
    summary: {
      totalRequests: state.totalRequests,
      totalErrors: state.totalErrors,
      totalUniqueVisitors: state.knownVisitorIds.length,
      requests24h: events24h.length,
      pageViews24h,
      apiCalls24h,
      uniqueVisitors24h,
      errorCount24h,
      errorRatePct,
      avgLatencyMs,
      p95LatencyMs,
      startedAt: state.startedAt,
      lastRecordedAt: state.lastRecordedAt,
    },
    dailySeries,
    topEndpoints,
    topIps,
    statusBreakdown,
    clientBreakdown,
    recentEvents: filteredEvents,
  };
}

export function serializeTrafficCsv(events: TrafficEvent[]): string {
  const headers = [
    'timestamp',
    'method',
    'path',
    'category',
    'statusCode',
    'durationMs',
    'clientType',
    'referrer',
    'ipAddress',
    'visitorId',
  ];
  const rows = events.map((ev) =>
    [
      sanitizeCsvCell(ev.timestamp),
      sanitizeCsvCell(ev.method),
      sanitizeCsvCell(ev.path),
      sanitizeCsvCell(ev.category),
      sanitizeCsvCell(ev.statusCode),
      sanitizeCsvCell(ev.durationMs),
      sanitizeCsvCell(ev.clientType),
      sanitizeCsvCell(ev.referrer),
      sanitizeCsvCell(ev.ipAddress || 'unknown'),
      sanitizeCsvCell(ev.visitorId),
    ].join(',')
  );
  return [headers.join(','), ...rows].join('\n');
}

export function hydrateTrafficStore(raw: unknown): TrafficStoreState {
  const base = createEmptyTrafficStore();
  if (!raw || typeof raw !== 'object') return base;
  const obj = raw as Partial<TrafficStoreState>;
  return {
    recordingEnabled: typeof obj.recordingEnabled === 'boolean' ? obj.recordingEnabled : true,
    startedAt: typeof obj.startedAt === 'string' && obj.startedAt ? obj.startedAt : base.startedAt,
    lastRecordedAt: typeof obj.lastRecordedAt === 'string' ? obj.lastRecordedAt : null,
    totalRequests: Number.isFinite(obj.totalRequests) ? Math.max(0, Number(obj.totalRequests)) : 0,
    totalErrors: Number.isFinite(obj.totalErrors) ? Math.max(0, Number(obj.totalErrors)) : 0,
    knownVisitorIds: Array.isArray(obj.knownVisitorIds)
      ? obj.knownVisitorIds.filter((v): v is string => typeof v === 'string').slice(0, 20_000)
      : [],
    dailyBuckets:
      obj.dailyBuckets && typeof obj.dailyBuckets === 'object' ? obj.dailyBuckets : {},
    endpoints: obj.endpoints && typeof obj.endpoints === 'object' ? obj.endpoints : {},
    recentEvents: Array.isArray(obj.recentEvents)
      ? obj.recentEvents.slice(0, MAX_RECENT_TRAFFIC_EVENTS).map((ev) => ({
          ...ev,
          ipAddress: typeof ev?.ipAddress === 'string' && ev.ipAddress ? ev.ipAddress : 'unknown',
        }))
      : [],
  };
}
