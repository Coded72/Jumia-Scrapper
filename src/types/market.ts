export type StockStatus = 'Out of Stock' | 'Critical Low' | 'Low Stock' | 'Healthy';

export type PricingStrategy =
  | 'Anchor Strikethrough'
  | 'Threshold .990'
  | 'Express Premium'
  | 'Value Penetration'
  | 'Flash Deal';

export type DataSourceType = 'live-scrape' | 'html-import' | 'benchmark';

export interface JumiaProduct {
  sku: string;
  name: string;
  brand: string;
  category: string;
  subCategory: string;
  priceNgn: number;
  oldPriceNgn: number | null;
  discountPct: number;
  rating: number;
  reviewCount: number;
  isExpress: boolean;
  isOfficialStore: boolean;
  isSponsored: boolean;
  pageNumber: number;
  pagePosition: number;
  sellerLabel: string;
  stockStatus: StockStatus;
  stockUnits: number | null;
  stockText: string;
  estimatedMonthlySales: number;
  estimatedMonthlyRevenueNgn: number;
  demandScore: number;
  pricingStrategy: PricingStrategy;
  url: string;
  imageUrl: string | null;
  source: DataSourceType;
  scrapedAt: string;
}

export interface SearchDemandTerm {
  term: string;
  category: string;
  monthlySearchVolume: number;
  growthPct: number;
  avgPage1PriceNgn: number;
  competingListings: number;
  topBrand: string;
}

export interface PageClickStat {
  pageNumber: number;
  label: string;
  estimatedClickSharePct: number;
  organicSharePct: number;
  sponsoredSharePct: number;
  avgDiscountPct: number;
  avgReviews: number;
  productCount: number;
}

export interface CategorySummary {
  category: string;
  productCount: number;
  avgPriceNgn: number;
  avgDiscountPct: number;
  totalEstimatedSales: number;
  totalEstimatedRevenueNgn: number;
  searchVolume: number;
  lowStockCount: number;
  expressSharePct: number;
  avgDemandScore: number;
}

export interface PricingStrategySummary {
  strategy: PricingStrategy;
  productCount: number;
  sharePct: number;
  avgDiscountPct: number;
  avgEstimatedSales: number;
  avgRating: number;
  tacticNote: string;
}

export interface ScrapeRunLog {
  id: string;
  targetUrl: string;
  categoryOrQuery: string;
  pagesRequested: number;
  productsExtracted: number;
  source: 'live-scrape' | 'html-import';
  status: 'success' | 'blocked' | 'error';
  message: string;
  timestamp: string;
}

export interface FeedSyncStatus {
  autoSyncEnabled: boolean;
  intervalMinutes: number;
  nextSyncAt: string | null;
  lastSyncedAt: string | null;
  categoriesCovered: number;
  totalCategories: number;
}

export interface MarketDatasetResponse {
  products: JumiaProduct[];
  searchTerms: SearchDemandTerm[];
  scrapeLogs: ScrapeRunLog[];
  lastUpdated: string;
  dataMode?: 'live' | 'hydrating' | 'fallback';
  liveCount?: number;
  feedStatus?: FeedSyncStatus;
}

export type TrafficCategory = 'page' | 'api' | 'export' | 'health';

export type TrafficClientType = 'Desktop' | 'Mobile' | 'Bot / CLI' | 'Unknown';

export interface TrafficEvent {
  id: string;
  timestamp: string;
  method: string;
  path: string;
  category: TrafficCategory;
  statusCode: number;
  durationMs: number;
  clientType: TrafficClientType;
  referrer: string;
  ipAddress: string;
  visitorId: string;
}

export interface TrafficIpSummary {
  ipAddress: string;
  hits: number;
  errorCount: number;
  lastClientType: TrafficClientType;
  lastSeenAt: string;
}

export interface TrafficDailySummary {
  date: string;
  requests: number;
  pageViews: number;
  apiCalls: number;
  errors: number;
  uniqueVisitors: number;
}

export interface TrafficEndpointSummary {
  key: string;
  method: string;
  path: string;
  category: TrafficCategory;
  count: number;
  errorCount: number;
  avgDurationMs: number;
  maxDurationMs: number;
  lastSeenAt: string;
}

export interface TrafficBreakdownItem {
  label: string;
  count: number;
  sharePct: number;
}

export interface TrafficReportSummary {
  totalRequests: number;
  totalErrors: number;
  totalUniqueVisitors: number;
  requests24h: number;
  pageViews24h: number;
  apiCalls24h: number;
  uniqueVisitors24h: number;
  errorCount24h: number;
  errorRatePct: number;
  avgLatencyMs: number;
  p95LatencyMs: number;
  startedAt: string;
  lastRecordedAt: string | null;
}

export interface TrafficReportResponse {
  ok: boolean;
  recordingEnabled: boolean;
  summary: TrafficReportSummary;
  dailySeries: TrafficDailySummary[];
  topEndpoints: TrafficEndpointSummary[];
  topIps: TrafficIpSummary[];
  statusBreakdown: TrafficBreakdownItem[];
  clientBreakdown: TrafficBreakdownItem[];
  recentEvents: TrafficEvent[];
}

