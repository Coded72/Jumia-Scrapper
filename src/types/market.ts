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
