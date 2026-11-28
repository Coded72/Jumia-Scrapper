import { useEffect, useMemo, useState } from 'react';
import {
  JUMIA_CATEGORY_GROUPS,
  JUMIA_CATEGORY_PRESETS,
  type JumiaCategoryGroup,
} from '../data/benchmarkMarketData';
import type { JumiaProduct, ScrapeRunLog } from '../types/market';
import { formatNaira } from '../utils/analytics';

interface LiveScraperViewProps {
  initialKeyword?: string;
  scrapeLogs: ScrapeRunLog[];
  onDataUpdated: () => Promise<void>;
  onSelectProduct: (product: JumiaProduct) => void;
}

const SAMPLE_JUMIA_HTML = `<section>
  <article class="prd _box _hvr">
    <a class="core" href="/oraimo-watch-4-plus.html" data-gtm-id="OR537EA999TESTNG" data-gtm-name="Oraimo Watch 4 Plus 2.01 AMOLED Smart Watch" data-gtm-brand="Oraimo" data-gtm-category="Phones & Tablets/Wearables" data-gtm-position="1" data-gtm-dimension26="1420" data-gtm-dimension27="4.6" data-ga4-tags="JMALL|BLF">
      <div class="name">Oraimo Watch 4 Plus 2.01 AMOLED Smart Watch</div>
      <div class="prc">₦ 34,990</div>
      <div class="old">₦ 52,000</div>
      <div class="bdg _dsct">-33%</div>
      <div class="rev">4.6 (1420)</div>
      <div class="stk">3 units left</div>
    </a>
  </article>
  <article class="prd _box _hvr">
    <a class="core" href="/binatone-air-fryer-5l.html" data-gtm-id="BI311HA888TESTNG" data-gtm-name="Binatone 5.5L Rapid Air Fryer Digital Touch Control" data-gtm-brand="Binatone" data-gtm-category="Appliances/Kitchen Appliances" data-gtm-position="2" data-gtm-dimension26="615" data-gtm-dimension27="4.4" data-ga4-tags="JMALL">
      <div class="name">Binatone 5.5L Rapid Air Fryer Digital Touch Control</div>
      <div class="prc">₦ 74,500</div>
      <div class="old">₦ 98,000</div>
      <div class="bdg _dsct">-24%</div>
      <div class="rev">4.4 (615)</div>
      <div class="stk">8 units left</div>
    </a>
  </article>
</section>`;

export function LiveScraperView({
  initialKeyword = '',
  scrapeLogs,
  onDataUpdated,
  onSelectProduct,
}: LiveScraperViewProps) {
  const [mode, setMode] = useState<'live' | 'html'>('live');
  const [inputMode, setInputMode] = useState<'keyword' | 'url'>(initialKeyword ? 'keyword' : 'url');
  const [targetUrl, setTargetUrl] = useState(JUMIA_CATEGORY_PRESETS[1].url);
  const [keyword, setKeyword] = useState(initialKeyword);
  const [pages, setPages] = useState(1);
  const [fallbackCategory, setFallbackCategory] = useState(JUMIA_CATEGORY_PRESETS[1].label);
  const [categoryGroupFilter, setCategoryGroupFilter] = useState<'All' | JumiaCategoryGroup>('All');
  const [categorySearch, setCategorySearch] = useState('');
  const [rawHtml, setRawHtml] = useState('');
  const [isRunning, setIsRunning] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [blockedNotice, setBlockedNotice] = useState(false);
  const [latestExtracted, setLatestExtracted] = useState<JumiaProduct[]>([]);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);

  const visiblePresets = useMemo(() => {
    const q = categorySearch.trim().toLowerCase();
    return JUMIA_CATEGORY_PRESETS.filter((preset) => {
      if (categoryGroupFilter !== 'All' && preset.group !== categoryGroupFilter) return false;
      if (q && !preset.label.toLowerCase().includes(q) && !preset.slug.toLowerCase().includes(q)) {
        return false;
      }
      return true;
    });
  }, [categoryGroupFilter, categorySearch]);

  useEffect(() => {
    if (initialKeyword) {
      setMode('live');
      setInputMode('keyword');
      setKeyword(initialKeyword);
    }
  }, [initialKeyword]);

  async function handleRunLiveScrape(e: React.FormEvent) {
    e.preventDefault();
    setErrorMsg(null);
    setStatusMessage(null);
    setBlockedNotice(false);

    if (inputMode === 'keyword' && !keyword.trim()) {
      setErrorMsg('Enter a product keyword to search on jumia.com.ng.');
      return;
    }
    if (inputMode === 'url' && !targetUrl.trim()) {
      setErrorMsg('Enter a valid https://www.jumia.com.ng/ URL.');
      return;
    }

    setIsRunning(true);
    try {
      const res = await fetch('/api/scrape', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(
          inputMode === 'keyword'
            ? { keyword: keyword.trim(), pages, fallbackCategory: `Search: ${keyword.trim()}` }
            : { targetUrl: targetUrl.trim(), pages, fallbackCategory }
        ),
      });
      const data = await res.json();
      if (!res.ok || !data.ok) {
        if (data.blockedByProtection) {
          setBlockedNotice(true);
        }
        setErrorMsg(data.error || 'Scrape did not return products.');
        await onDataUpdated();
      } else {
        setLatestExtracted(data.newProducts || []);
        setStatusMessage(
          `Extracted ${data.productsAdded} live listings from jumia.com.ng. Total catalog now tracks ${data.totalProducts} SKUs.`
        );
        await onDataUpdated();
      }
    } catch {
      setErrorMsg('Network error communicating with scraper backend.');
    } finally {
      setIsRunning(false);
    }
  }

  async function handleParseHtml(e: React.FormEvent) {
    e.preventDefault();
    setErrorMsg(null);
    setStatusMessage(null);

    if (rawHtml.trim().length < 20) {
      setErrorMsg('Paste HTML from a Jumia Nigeria page or load the sample snippet first.');
      return;
    }

    setIsRunning(true);
    try {
      const res = await fetch('/api/parse-html', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          html: rawHtml,
          pageNumber: 1,
          fallbackCategory,
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.ok) {
        setErrorMsg(data.error || 'Could not parse Jumia products from the supplied HTML.');
      } else {
        setLatestExtracted(data.newProducts || []);
        setStatusMessage(
          `Parsed ${data.productsAdded} listings into your live intelligence catalog (${data.totalProducts} total SKUs).`
        );
        await onDataUpdated();
      }
    } catch {
      setErrorMsg('Failed to submit HTML snapshot to parser.');
    } finally {
      setIsRunning(false);
    }
  }

  async function handleResetBenchmark() {
    setIsRunning(true);
    setErrorMsg(null);
    setStatusMessage(null);
    try {
      await fetch('/api/reset-demo', { method: 'POST' });
      setLatestExtracted([]);
      setStatusMessage('Restored baseline Nigeria market benchmark dataset.');
      await onDataUpdated();
    } finally {
      setIsRunning(false);
    }
  }

  return (
    <div className="space-y-8">
      <div className="bg-white border border-slate-200 rounded-lg p-6 space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-slate-100">
          <div>
            <h2 className="text-base font-semibold text-slate-900">
              Jumia Nigeria Live Catalog Scraper & HTML Parser
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Fetches live catalog & search pages from www.jumia.com.ng respecting robots.txt rate limits, or parses saved page HTML.
            </p>
          </div>

          <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-md self-start" role="group" aria-label="Scraper mode">
            <button
              type="button"
              onClick={() => {
                setMode('live');
                setErrorMsg(null);
              }}
              className={`px-3 py-1.5 text-xs font-medium rounded transition-colors whitespace-nowrap shrink-0 ${
                mode === 'live' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Live URL / Keyword
            </button>
            <button
              type="button"
              onClick={() => {
                setMode('html');
                setErrorMsg(null);
              }}
              className={`px-3 py-1.5 text-xs font-medium rounded transition-colors whitespace-nowrap shrink-0 ${
                mode === 'html' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              HTML Snapshot Importer
            </button>
          </div>
        </div>

        {mode === 'live' ? (
          <form onSubmit={handleRunLiveScrape} className="space-y-5">
            {/* All Jumia Nigeria Site Categories */}
            <div className="space-y-3">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <div className="text-xs font-medium text-slate-600">
                  All Jumia Nigeria Site Categories ({JUMIA_CATEGORY_PRESETS.length} verified · Sorted by Popularity)
                </div>
                <input
                  type="search"
                  aria-label="Filter Jumia categories"
                  value={categorySearch}
                  onChange={(e) => setCategorySearch(e.target.value)}
                  placeholder="Filter categories (e.g. Gaming, Fashion, Auto)..."
                  className="w-full sm:w-64 px-2.5 py-1.5 text-xs border border-slate-200 rounded-md focus:outline-none focus:ring-2 focus:ring-orange-600"
                />
              </div>

              <div
                className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 rounded-md max-w-full"
                role="group"
                aria-label="Category group filter"
              >
                <button
                  type="button"
                  onClick={() => setCategoryGroupFilter('All')}
                  className={`px-2.5 py-1 text-xs font-medium rounded transition-colors whitespace-nowrap shrink-0 ${
                    categoryGroupFilter === 'All'
                      ? 'bg-white text-slate-900 shadow-sm'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  All ({JUMIA_CATEGORY_PRESETS.length})
                </button>
                {JUMIA_CATEGORY_GROUPS.map((group) => (
                  <button
                    key={group}
                    type="button"
                    onClick={() => setCategoryGroupFilter(group)}
                    className={`px-2.5 py-1 text-xs font-medium rounded transition-colors whitespace-nowrap shrink-0 ${
                      categoryGroupFilter === group
                        ? 'bg-white text-slate-900 shadow-sm'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {group}
                  </button>
                ))}
              </div>

              <div className="flex flex-wrap gap-2">
                {visiblePresets.map((preset) => (
                  <button
                    key={preset.slug}
                    type="button"
                    onClick={() => {
                      setInputMode('url');
                      setTargetUrl(preset.url);
                      setFallbackCategory(preset.label);
                    }}
                    className={`px-3 py-1.5 text-xs font-medium rounded-md border transition-colors whitespace-nowrap shrink-0 ${
                      inputMode === 'url' && targetUrl === preset.url
                        ? 'border-orange-600 bg-orange-50 text-orange-800'
                        : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                    }`}
                  >
                    {preset.label}
                  </button>
                ))}
                {visiblePresets.length === 0 && (
                  <span className="text-xs text-slate-500 py-1">
                    No category matched "{categorySearch}". You can paste any jumia.com.ng subcategory URL or switch to Search Keyword below.
                  </span>
                )}
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-12 gap-4 items-end">
              <div className="md:col-span-3">
                <label htmlFor="scrape-target-type" className="block text-xs font-medium text-slate-700 mb-1.5">
                  Target Type
                </label>
                <select
                  id="scrape-target-type"
                  value={inputMode}
                  onChange={(e) => setInputMode(e.target.value as 'keyword' | 'url')}
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-md bg-white focus:outline-none focus:ring-2 focus:ring-orange-600"
                >
                  <option value="url">Jumia Category URL</option>
                  <option value="keyword">Search Keyword</option>
                </select>
              </div>

              <div className="md:col-span-6">
                {inputMode === 'url' ? (
                  <>
                    <label htmlFor="scrape-url-input" className="block text-xs font-medium text-slate-700 mb-1.5">
                      Jumia Nigeria URL (https://www.jumia.com.ng/...)
                    </label>
                    <input
                      id="scrape-url-input"
                      type="url"
                      value={targetUrl}
                      onChange={(e) => setTargetUrl(e.target.value)}
                      placeholder="https://www.jumia.com.ng/phones-tablets/?sort=popularity"
                      className="w-full px-3 py-2 text-sm font-mono border border-slate-200 rounded-md focus:outline-none focus:ring-2 focus:ring-orange-600"
                    />
                  </>
                ) : (
                  <>
                    <label htmlFor="scrape-keyword-input" className="block text-xs font-medium text-slate-700 mb-1.5">
                      Product Search Keyword
                    </label>
                    <input
                      id="scrape-keyword-input"
                      type="text"
                      value={keyword}
                      onChange={(e) => setKeyword(e.target.value)}
                      placeholder="e.g. oraimo power bank, air fryer, hisense tv"
                      className="w-full px-3 py-2 text-sm border border-slate-200 rounded-md focus:outline-none focus:ring-2 focus:ring-orange-600"
                    />
                  </>
                )}
              </div>

              <div className="md:col-span-3">
                <label htmlFor="scrape-pages-select" className="block text-xs font-medium text-slate-700 mb-1.5">
                  Pages to Crawl
                </label>
                <select
                  id="scrape-pages-select"
                  value={pages}
                  onChange={(e) => setPages(Number(e.target.value))}
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-md bg-white focus:outline-none focus:ring-2 focus:ring-orange-600"
                >
                  <option value={1}>Page 1 (Top 40 items)</option>
                  <option value={2}>Pages 1–2 (Top 80 items)</option>
                  <option value={3}>Pages 1–3 (Top 120 items)</option>
                  <option value={4}>Pages 1–4 (Top 160 items)</option>
                  <option value={5}>Pages 1–5 (Top 200 items)</option>
                </select>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
              <div className="flex items-center gap-3">
                <button
                  type="submit"
                  disabled={isRunning}
                  className="px-4 py-2 text-sm font-medium text-white bg-orange-600 hover:bg-orange-700 disabled:opacity-60 rounded-md transition-colors whitespace-nowrap"
                >
                  {isRunning ? 'Scraping jumia.com.ng...' : 'Start Live Scrape'}
                </button>
                <button
                  type="button"
                  onClick={handleResetBenchmark}
                  disabled={isRunning}
                  className="px-4 py-2 text-xs font-medium text-slate-700 border border-slate-200 hover:bg-slate-50 rounded-md transition-colors whitespace-nowrap"
                >
                  Reset Benchmark Data
                </button>
              </div>
              <span className="text-xs text-slate-500">
                Polite crawl: 350ms delay between pages · SSRF-restricted to jumia.com.ng
              </span>
            </div>
          </form>
        ) : (
          <form onSubmit={handleParseHtml} className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <label htmlFor="html-snapshot-input" className="text-xs font-medium text-slate-700">
                Paste HTML source from a Jumia Nigeria catalog or search page
              </label>
              <button
                type="button"
                onClick={() => {
                  setRawHtml(SAMPLE_JUMIA_HTML);
                  setErrorMsg(null);
                }}
                className="text-xs font-medium text-orange-700 hover:text-orange-800"
              >
                Load Sample Jumia HTML
              </button>
            </div>
            <textarea
              id="html-snapshot-input"
              rows={7}
              value={rawHtml}
              onChange={(e) => setRawHtml(e.target.value)}
              placeholder='Paste page source containing <article class="prd"> cards or window.__STORE__ JSON...'
              className="w-full p-3 text-xs font-mono border border-slate-200 rounded-md focus:outline-none focus:ring-2 focus:ring-orange-600"
            />
            <div className="flex items-center gap-3">
              <button
                type="submit"
                disabled={isRunning}
                className="px-4 py-2 text-sm font-medium text-white bg-orange-600 hover:bg-orange-700 disabled:opacity-60 rounded-md transition-colors"
              >
                {isRunning ? 'Parsing HTML...' : 'Parse & Merge Products'}
              </button>
              <button
                type="button"
                onClick={() => setRawHtml('')}
                className="px-4 py-2 text-xs font-medium text-slate-700 border border-slate-200 hover:bg-slate-50 rounded-md"
              >
                Clear
              </button>
            </div>
          </form>
        )}

        {errorMsg && (
          <div role="alert" className="p-4 border border-red-200 bg-red-50 rounded-md text-sm text-red-800 space-y-2">
            <div className="font-medium">{errorMsg}</div>
            {blockedNotice && (
              <div className="text-xs text-red-700">
                Cloudflare challenged the server request. Switch to the HTML Snapshot Importer tab and paste page source from your browser session to analyze those listings immediately.
              </div>
            )}
          </div>
        )}

        {statusMessage && (
          <div role="status" className="p-4 border border-emerald-200 bg-emerald-50 rounded-md text-sm text-emerald-900">
            {statusMessage}
          </div>
        )}
      </div>

      {/* Extracted Preview */}
      {latestExtracted.length > 0 && (
        <section className="bg-white border border-slate-200 rounded-lg overflow-hidden">
          <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between gap-3">
            <h3 className="text-base font-semibold text-slate-900">
              Latest Extracted Products ({latestExtracted.length})
            </h3>
            {latestExtracted.length > 25 && (
              <span className="text-xs text-slate-500">
                Showing top 25 here · all {latestExtracted.length} merged into catalog
              </span>
            )}
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-xs font-medium text-slate-500">
                  <th className="py-2.5 px-4">Product</th>
                  <th className="py-2.5 px-3">Strategy</th>
                  <th className="py-2.5 px-3 text-right">Price</th>
                  <th className="py-2.5 px-3 text-right">Discount</th>
                  <th className="py-2.5 px-3 text-right">Reviews</th>
                  <th className="py-2.5 px-3">Inventory</th>
                  <th className="py-2.5 px-4 text-right">Demand</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-sm">
                {latestExtracted.slice(0, 25).map((p) => (
                  <tr
                    key={p.sku}
                    onClick={() => onSelectProduct(p)}
                    className="hover:bg-slate-50 cursor-pointer"
                  >
                    <td className="py-3 px-4 max-w-sm">
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onSelectProduct(p);
                        }}
                        className="text-left font-medium text-slate-900 hover:text-orange-700 line-clamp-1"
                      >
                        {p.name}
                      </button>
                      <div className="text-xs text-slate-500 mt-0.5">
                        {p.brand} · P{p.pageNumber} #{p.pagePosition}
                      </div>
                    </td>
                    <td className="py-3 px-3 text-xs text-slate-700 whitespace-nowrap">
                      {p.pricingStrategy}
                    </td>
                    <td className="py-3 px-3 text-right font-mono tabular-nums font-medium text-slate-900 whitespace-nowrap">
                      {formatNaira(p.priceNgn)}
                    </td>
                    <td className="py-3 px-3 text-right font-mono tabular-nums text-slate-600 whitespace-nowrap">
                      -{p.discountPct}%
                    </td>
                    <td className="py-3 px-3 text-right font-mono tabular-nums text-slate-600 whitespace-nowrap">
                      {p.reviewCount.toLocaleString()}
                    </td>
                    <td className="py-3 px-3 text-xs whitespace-nowrap">{p.stockText}</td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums font-semibold text-orange-700 whitespace-nowrap">
                      {p.demandScore}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {/* Recent Scrape History */}
      <section className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-200">
          <h3 className="text-base font-semibold text-slate-900">Recent Scrape & Import Runs</h3>
        </div>
        {scrapeLogs.length > 0 ? (
          <div className="divide-y divide-slate-100">
            {scrapeLogs.map((log) => (
              <div key={log.id} className="px-6 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-sm">
                <div>
                  <div className="font-medium text-slate-900">{log.categoryOrQuery}</div>
                  <div className="text-xs text-slate-500 mt-0.5">{log.message}</div>
                </div>
                <div className="text-xs font-mono tabular-nums text-slate-500 whitespace-nowrap">
                  {log.productsExtracted} SKUs · {log.status.toUpperCase()} · {new Date(log.timestamp).toLocaleTimeString()}
                </div>
              </div>
            ))}
          </div>
        ) : (
          <div className="px-6 py-8 text-center text-xs text-slate-500">
            No live scrapes executed yet in this session. Select a Jumia category preset above or run a keyword search.
          </div>
        )}
      </section>
    </div>
  );
}
