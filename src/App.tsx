import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  BarChart3,
  Download,
  Globe,
  Layers,
  Menu,
  PackageSearch,
  RefreshCw,
  Tag,
  TrendingUp,
  X,
} from 'lucide-react';
import { BackendTrafficView } from './components/BackendTrafficView';
import { LiveScraperView } from './components/LiveScraperView';
import { OpportunityAnalyzerView } from './components/OpportunityAnalyzerView';
import { OverviewView } from './components/OverviewView';
import { PricingInventoryView } from './components/PricingInventoryView';
import { ProductDetailDrawer } from './components/ProductDetailDrawer';
import { SearchPagesView } from './components/SearchPagesView';
import { TopSellersView } from './components/TopSellersView';
import type { JumiaProduct, MarketDatasetResponse } from './types/market';
import {
  computePageClickStats,
  summarizeCategories,
  summarizePricingStrategies,
} from './utils/analytics';

type ActiveTab = 'overview' | 'opportunity' | 'sellers' | 'pricing' | 'search' | 'scraper';

const NAV_ITEMS: Array<{ id: ActiveTab; label: string; icon: typeof BarChart3 }> = [
  { id: 'overview', label: 'Market Overview', icon: BarChart3 },
  { id: 'opportunity', label: 'Product Viability', icon: TrendingUp },
  { id: 'sellers', label: 'Top Sellers & Demand', icon: PackageSearch },
  { id: 'pricing', label: 'Pricing & Inventory', icon: Tag },
  { id: 'search', label: 'Search & Page Clicks', icon: Layers },
  { id: 'scraper', label: 'Live Jumia Scraper', icon: Globe },
];

function isDevTrafficLocation(): boolean {
  const pathname = window.location.pathname.replace(/\/+$/, '') || '/';
  return (
    pathname === '/dev' ||
    pathname === '/dev/traffic' ||
    new URLSearchParams(window.location.search).get('dev') === 'traffic'
  );
}

export default function App() {
  const [isDevConsole, setIsDevConsole] = useState<boolean>(() => isDevTrafficLocation());
  const [activeTab, setActiveTab] = useState<ActiveTab>('overview');
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [dataset, setDataset] = useState<MarketDatasetResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [selectedProduct, setSelectedProduct] = useState<JumiaProduct | null>(null);
  const [quickScrapeKeyword, setQuickScrapeKeyword] = useState('');
  const [isSyncingLive, setIsSyncingLive] = useState(false);
  const [syncScopeLabel, setSyncScopeLabel] = useState<string | null>(null);
  const [isTogglingAutoSync, setIsTogglingAutoSync] = useState(false);

  const fetchMarketData = useCallback(async () => {
    try {
      setLoadError(null);
      const res = await fetch('/api/market-data');
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const json = (await res.json()) as MarketDatasetResponse;
      setDataset(json);
    } catch {
      setLoadError('Unable to load market intelligence dataset from server.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    const onPopState = () => {
      setIsDevConsole(isDevTrafficLocation());
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.shiftKey && e.key.toLowerCase() === 'd') {
        e.preventDefault();
        if (!isDevTrafficLocation()) {
          window.history.pushState({}, '', '/dev/traffic');
          setIsDevConsole(true);
        }
      }
    };
    window.addEventListener('popstate', onPopState);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('popstate', onPopState);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, []);

  useEffect(() => {
    if (isDevConsole) return;
    fetchMarketData();
  }, [fetchMarketData, isDevConsole]);

  useEffect(() => {
    if (dataset?.dataMode !== 'hydrating') return;
    const timer = setInterval(() => {
      fetchMarketData();
    }, 2500);
    return () => clearInterval(timer);
  }, [dataset?.dataMode, fetchMarketData]);

  // Keep client automatically updated with rotating background server feeds
  useEffect(() => {
    const interval = setInterval(() => {
      if (document.visibilityState === 'visible') {
        fetchMarketData();
      }
    }, 60_000);

    const handleVisibility = () => {
      if (document.visibilityState === 'visible') {
        fetchMarketData();
      }
    };
    document.addEventListener('visibilitychange', handleVisibility);
    return () => {
      clearInterval(interval);
      document.removeEventListener('visibilitychange', handleVisibility);
    };
  }, [fetchMarketData]);

  async function handleManualLiveSync(scope: 'core' | 'next' | 'all' = 'core') {
    setIsSyncingLive(true);
    setSyncScopeLabel(scope === 'all' ? 'Syncing All 24...' : 'Syncing Live...');
    try {
      const res = await fetch('/api/sync-live', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ scope }),
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      await fetchMarketData();
    } catch {
      setLoadError('Live feed sync encountered a temporary network issue. Please retry.');
    } finally {
      setIsSyncingLive(false);
      setSyncScopeLabel(null);
    }
  }

  async function handleToggleAutoSync() {
    if (!dataset?.feedStatus) return;
    setIsTogglingAutoSync(true);
    try {
      const res = await fetch('/api/feed-settings', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          autoSyncEnabled: !dataset.feedStatus.autoSyncEnabled,
        }),
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      await fetchMarketData();
    } catch {
      setLoadError('Could not update auto-refresh settings.');
    } finally {
      setIsTogglingAutoSync(false);
    }
  }

  const products = dataset?.products ?? [];
  const searchTerms = dataset?.searchTerms ?? [];
  const scrapeLogs = dataset?.scrapeLogs ?? [];

  const categories = useMemo(
    () => summarizeCategories(products, searchTerms),
    [products, searchTerms]
  );
  const pageClickStats = useMemo(() => computePageClickStats(products), [products]);
  const pricingStrategies = useMemo(() => summarizePricingStrategies(products), [products]);

  const liveCount = useMemo(
    () => products.filter((p) => p.source !== 'benchmark').length,
    [products]
  );

  const activeNavLabel = NAV_ITEMS.find((n) => n.id === activeTab)?.label ?? 'Market Overview';

  function handleSelectTab(tab: ActiveTab) {
    setActiveTab(tab);
    setMobileNavOpen(false);
  }

  function handleQuickScrapeKeyword(keyword: string) {
    setQuickScrapeKeyword(keyword);
    setActiveTab('scraper');
    setMobileNavOpen(false);
  }

  function handleExitDevConsole() {
    window.history.pushState({}, '', '/');
    setIsDevConsole(false);
    fetchMarketData();
  }

  if (isDevConsole) {
    return <BackendTrafficView onBackToApp={handleExitDevConsole} />;
  }

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 flex">
      {/* Desktop Sidebar (240px) */}
      <aside className="hidden lg:flex lg:w-60 lg:flex-col lg:fixed lg:inset-y-0 bg-white border-r border-slate-200 z-30">
        <div className="h-14 px-4 flex items-center border-b border-slate-200">
          <a
            href="#overview"
            onClick={(e) => {
              e.preventDefault();
              handleSelectTab('overview');
            }}
            className="text-[15px] font-bold tracking-tight text-slate-900 whitespace-nowrap shrink-0"
          >
            Glitz Commerce Scrapper
          </a>
        </div>

        <nav aria-label="Primary Navigation" className="flex-1 px-3 py-4 space-y-1">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => handleSelectTab(item.id)}
                aria-current={active ? 'page' : undefined}
                className={`w-full flex items-center gap-2.5 px-3 py-2 text-sm font-medium rounded-md transition-colors text-left whitespace-nowrap ${
                  active
                    ? 'bg-slate-900 text-white'
                    : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100'
                }`}
              >
                <Icon className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span className="truncate">{item.label}</span>
              </button>
            );
          })}
        </nav>

        <div className="p-4 border-t border-slate-200 text-xs text-slate-500 space-y-2.5">
          <div>
            <div className="font-medium text-slate-700">
              {dataset?.dataMode === 'hydrating'
                ? 'Syncing live Jumia NG...'
                : dataset?.dataMode === 'live'
                  ? 'Live Jumia NG Feed'
                  : 'Fallback Market Feed'}
            </div>
            <div className="font-mono tabular-nums mt-0.5">
              {products.length} SKUs · {liveCount} live
            </div>
            {dataset?.feedStatus && (
              <div className="text-[11px] text-slate-500 mt-0.5 font-mono tabular-nums">
                {dataset.feedStatus.lastSyncedAt
                  ? `Synced ${new Date(dataset.feedStatus.lastSyncedAt).toLocaleTimeString([], {
                      hour: '2-digit',
                      minute: '2-digit',
                    })}`
                  : 'Syncing baseline'}
                {' · '}
                {dataset.feedStatus.categoriesCovered}/{dataset.feedStatus.totalCategories} cats
              </div>
            )}
          </div>
          <div className="space-y-1.5">
            <button
              type="button"
              onClick={() => handleManualLiveSync('next')}
              disabled={isSyncingLive || dataset?.dataMode === 'hydrating'}
              className="w-full inline-flex items-center justify-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-slate-700 border border-slate-200 rounded-md hover:bg-slate-50 disabled:opacity-60 transition-colors whitespace-nowrap"
            >
              <RefreshCw
                className={`w-3.5 h-3.5 ${isSyncingLive ? 'animate-spin' : ''}`}
                aria-hidden="true"
              />
              {isSyncingLive || dataset?.dataMode === 'hydrating'
                ? syncScopeLabel || 'Syncing Live...'
                : 'Sync Next Feed Batch'}
            </button>
            <button
              type="button"
              onClick={() => handleManualLiveSync('all')}
              disabled={isSyncingLive || dataset?.dataMode === 'hydrating'}
              className="w-full px-2.5 py-1.5 text-xs font-medium text-orange-700 border border-orange-200 rounded-md hover:bg-orange-50 disabled:opacity-60 transition-colors whitespace-nowrap"
            >
              Sync All 24 Categories
            </button>
            {dataset?.feedStatus && (
              <button
                type="button"
                onClick={handleToggleAutoSync}
                disabled={isTogglingAutoSync}
                className="w-full px-2.5 py-1 text-[11px] font-medium text-slate-600 hover:text-slate-900 rounded transition-colors text-left flex items-center justify-between"
              >
                <span>Auto-Refresh ({dataset.feedStatus.intervalMinutes}m)</span>
                <span
                  className={
                    dataset.feedStatus.autoSyncEnabled
                      ? 'text-emerald-700 font-semibold'
                      : 'text-slate-400'
                  }
                >
                  {dataset.feedStatus.autoSyncEnabled ? 'ON' : 'OFF'}
                </span>
              </button>
            )}
          </div>
        </div>
      </aside>

      {/* Mobile Navigation Drawer */}
      {mobileNavOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-slate-900/40"
            onClick={() => setMobileNavOpen(false)}
            aria-hidden="true"
          />
          <aside className="relative w-64 max-w-[80vw] bg-white h-full border-r border-slate-200 flex flex-col z-10">
            <div className="h-14 px-4 flex items-center justify-between border-b border-slate-200">
              <span className="text-[15px] font-bold tracking-tight text-slate-900 whitespace-nowrap">Glitz Commerce Scrapper</span>
              <button
                type="button"
                onClick={() => setMobileNavOpen(false)}
                aria-label="Close navigation menu"
                className="p-1.5 text-slate-500 hover:text-slate-900 rounded-md"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <nav aria-label="Mobile Navigation" className="p-3 space-y-1 flex-1">
              {NAV_ITEMS.map((item) => {
                const Icon = item.icon;
                const active = activeTab === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => handleSelectTab(item.id)}
                    aria-current={active ? 'page' : undefined}
                    className={`w-full flex items-center gap-2.5 px-3 py-2.5 text-sm font-medium rounded-md transition-colors text-left ${
                      active
                        ? 'bg-slate-900 text-white'
                        : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100'
                    }`}
                  >
                    <Icon className="w-4 h-4 shrink-0" aria-hidden="true" />
                    <span>{item.label}</span>
                  </button>
                );
              })}
            </nav>
            <div className="p-4 border-t border-slate-200 text-xs text-slate-500 space-y-2">
              <div className="font-mono tabular-nums">
                {products.length} SKUs · {liveCount} live
                {dataset?.feedStatus
                  ? ` · Auto ${dataset.feedStatus.autoSyncEnabled ? `${dataset.feedStatus.intervalMinutes}m` : 'OFF'}`
                  : ''}
              </div>
              <button
                type="button"
                onClick={() => handleManualLiveSync('next')}
                disabled={isSyncingLive || dataset?.dataMode === 'hydrating'}
                className="w-full inline-flex items-center justify-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-slate-700 border border-slate-200 rounded-md hover:bg-slate-50 disabled:opacity-60"
              >
                <RefreshCw
                  className={`w-3.5 h-3.5 ${isSyncingLive ? 'animate-spin' : ''}`}
                  aria-hidden="true"
                />
                {isSyncingLive ? syncScopeLabel || 'Syncing...' : 'Sync Live Feed'}
              </button>
            </div>
          </aside>
        </div>
      )}

      {/* Main Content Area */}
      <div className="flex-1 lg:pl-60 flex flex-col min-w-0">
        <header className="h-14 bg-white border-b border-slate-200 px-4 sm:px-6 flex items-center justify-between gap-4 sticky top-0 z-20">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileNavOpen(true)}
              aria-label="Open navigation menu"
              className="lg:hidden p-2 -ml-2 text-slate-600 hover:text-slate-900 rounded-md"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="text-sm text-slate-500 flex items-center gap-2 min-w-0 truncate">
              <span className="hidden sm:inline text-slate-400">Jumia Nigeria</span>
              <span className="hidden sm:inline text-slate-300" aria-hidden="true">
                /
              </span>
              <h1 className="font-semibold text-slate-900 truncate">{activeNavLabel}</h1>
            </div>
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
            <a
              href="/api/export.csv"
              className="hidden sm:inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 border border-slate-200 rounded-md hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0"
            >
              <Download className="w-3.5 h-3.5" aria-hidden="true" />
              Export CSV
            </a>
            <button
              type="button"
              onClick={() => handleSelectTab('opportunity')}
              className="px-3.5 py-1.5 text-xs font-medium text-white bg-orange-600 hover:bg-orange-700 rounded-md transition-colors whitespace-nowrap shrink-0"
            >
              Check Product
            </button>
          </div>
        </header>

        <main className="flex-1 p-4 sm:p-6 lg:p-8 max-w-[1360px] w-full mx-auto">
          {loading ? (
            <div className="space-y-6" aria-busy="true" aria-label="Loading market analytics">
              <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
                {[1, 2, 3, 4].map((i) => (
                  <div
                    key={i}
                    className="h-28 bg-white border border-slate-200 rounded-lg animate-pulse"
                  />
                ))}
              </div>
              <div className="h-80 bg-white border border-slate-200 rounded-lg animate-pulse" />
            </div>
          ) : loadError ? (
            <div
              role="alert"
              className="bg-white border border-red-200 rounded-lg p-6 text-center space-y-3"
            >
              <p className="text-sm font-medium text-red-800">{loadError}</p>
              <button
                type="button"
                onClick={fetchMarketData}
                className="px-4 py-2 text-xs font-medium text-white bg-slate-900 rounded-md hover:bg-slate-800"
              >
                Retry Loading Data
              </button>
            </div>
          ) : (
            <>
              {activeTab === 'overview' && (
                <OverviewView
                  products={products}
                  categories={categories}
                  searchTerms={searchTerms}
                  onSelectProduct={setSelectedProduct}
                  onNavigate={handleSelectTab}
                />
              )}
              {activeTab === 'opportunity' && (
                <OpportunityAnalyzerView
                  onDataUpdated={fetchMarketData}
                  onSelectProduct={setSelectedProduct}
                />
              )}
              {activeTab === 'sellers' && (
                <TopSellersView
                  products={products}
                  onSelectProduct={setSelectedProduct}
                  onGoToScraper={() => handleSelectTab('scraper')}
                />
              )}
              {activeTab === 'pricing' && (
                <PricingInventoryView
                  products={products}
                  strategies={pricingStrategies}
                  onSelectProduct={setSelectedProduct}
                />
              )}
              {activeTab === 'search' && (
                <SearchPagesView
                  pageClickStats={pageClickStats}
                  searchTerms={searchTerms}
                  categories={categories}
                  onQuickScrapeKeyword={handleQuickScrapeKeyword}
                />
              )}
              {activeTab === 'scraper' && (
                <LiveScraperView
                  initialKeyword={quickScrapeKeyword}
                  scrapeLogs={scrapeLogs}
                  onDataUpdated={fetchMarketData}
                  onSelectProduct={setSelectedProduct}
                />
              )}
            </>
          )}
        </main>
      </div>

      <ProductDetailDrawer
        product={selectedProduct}
        onClose={() => setSelectedProduct(null)}
      />
    </div>
  );
}
