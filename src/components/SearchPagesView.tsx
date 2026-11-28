import { useMemo, useState } from 'react';
import { Search } from 'lucide-react';
import type { CategorySummary, PageClickStat, SearchDemandTerm } from '../types/market';
import { formatCompactNumber, formatNaira } from '../utils/analytics';

interface SearchPagesViewProps {
  pageClickStats: PageClickStat[];
  searchTerms: SearchDemandTerm[];
  categories: CategorySummary[];
  onQuickScrapeKeyword: (keyword: string) => void;
}

export function SearchPagesView({
  pageClickStats,
  searchTerms,
  categories,
  onQuickScrapeKeyword,
}: SearchPagesViewProps) {
  const [termQuery, setTermQuery] = useState('');
  const [catFilter, setCatFilter] = useState('All');

  const termCategories = useMemo(() => {
    return ['All', ...Array.from(new Set(searchTerms.map((t) => t.category))).sort()];
  }, [searchTerms]);

  const filteredTerms = useMemo(() => {
    const q = termQuery.trim().toLowerCase();
    return searchTerms
      .filter((t) => {
        if (catFilter !== 'All' && t.category !== catFilter) return false;
        if (q && !t.term.toLowerCase().includes(q) && !t.topBrand.toLowerCase().includes(q)) return false;
        return true;
      })
      .sort((a, b) => b.monthlySearchVolume - a.monthlySearchVolume);
  }, [searchTerms, termQuery, catFilter]);

  const maxSearchCat = Math.max(1, ...categories.map((c) => c.searchVolume));

  return (
    <div className="space-y-8">
      {/* Page Click Distribution Funnel */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
        <section className="lg:col-span-7 bg-white border border-slate-200 rounded-lg p-6 flex flex-col">
          <div className="pb-4 border-b border-slate-100">
            <h2 className="text-base font-semibold text-slate-900">
              Which Jumia Pages Receive the Most Clicks
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Estimated shopper click-through distribution across catalog pagination (Page 1 captures ~64.2% of clicks)
            </p>
          </div>

          <div className="mt-5 space-y-4 flex-1">
            {pageClickStats.map((page) => (
              <div key={page.pageNumber} className="space-y-1.5">
                <div className="flex flex-col sm:flex-row sm:items-baseline sm:justify-between gap-1 sm:gap-4 text-sm">
                  <span className="font-medium text-slate-900">{page.label}</span>
                  <span className="text-xs font-mono tabular-nums text-slate-600 sm:whitespace-nowrap">
                    {page.estimatedClickSharePct}% total ({page.organicSharePct}% organic · {page.sponsoredSharePct}% ads)
                  </span>
                </div>
                <div className="h-3 bg-slate-100 rounded-sm overflow-hidden flex">
                  <div
                    className="h-full bg-slate-900"
                    style={{ width: `${page.organicSharePct}%` }}
                    title={`Organic: ${page.organicSharePct}%`}
                  />
                  <div
                    className="h-full bg-orange-500"
                    style={{ width: `${page.sponsoredSharePct}%` }}
                    title={`Sponsored Boost: ${page.sponsoredSharePct}%`}
                  />
                </div>
                <div className="text-xs text-slate-500 font-mono tabular-nums flex flex-wrap items-center gap-x-2.5 gap-y-1">
                  <span>Avg Discount: -{page.avgDiscountPct}%</span>
                  <span aria-hidden="true">·</span>
                  <span>Avg Reviews: {page.avgReviews.toLocaleString()}</span>
                  <span aria-hidden="true">·</span>
                  <span>{page.productCount} tracked SKUs on page</span>
                </div>
              </div>
            ))}
          </div>

          <div className="mt-5 pt-4 border-t border-slate-100 flex items-center justify-between text-xs text-slate-500 flex-wrap gap-3">
            <div className="flex items-center gap-4">
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 bg-slate-900 inline-block rounded-xs" />
                Organic Placement Clicks
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 bg-orange-500 inline-block rounded-xs" />
                Sponsored Ad Slots (TBOOST)
              </span>
            </div>
            <span>Model calibrated to 40-item Jumia NG catalog grids</span>
          </div>
        </section>

        <section className="lg:col-span-5 bg-white border border-slate-200 rounded-lg p-6 flex flex-col">
          <div className="pb-4 border-b border-slate-100">
            <h2 className="text-base font-semibold text-slate-900">Most Searched Categories</h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Relative monthly shopper search demand across major Jumia Nigeria verticals
            </p>
          </div>

          <div className="mt-5 space-y-4 flex-1">
            {[...categories]
              .sort((a, b) => b.searchVolume - a.searchVolume)
              .map((cat) => {
                const widthPct = Math.max(8, Math.round((cat.searchVolume / maxSearchCat) * 100));
                return (
                  <div key={cat.category} className="space-y-1.5">
                    <div className="flex flex-col sm:flex-row sm:items-baseline sm:justify-between gap-1 sm:gap-4 text-sm">
                      <span className="font-medium text-slate-900">{cat.category}</span>
                      <span className="text-xs font-mono tabular-nums text-slate-600 sm:whitespace-nowrap">
                        {formatCompactNumber(cat.searchVolume)} / mo · Avg {formatNaira(cat.avgPriceNgn)}
                      </span>
                    </div>
                    <div className="h-2.5 bg-slate-100 rounded-sm overflow-hidden">
                      <div className="h-full bg-orange-600" style={{ width: `${widthPct}%` }} />
                    </div>
                  </div>
                );
              })}
          </div>

          <div className="mt-5 pt-4 border-t border-slate-100 text-xs text-slate-500 leading-relaxed">
            Methodology note: Product prices, discounts, review counts, sponsored tags, and stock alerts come directly from Jumia Nigeria catalog pages. Click share and search volume are inferred from popularity rank and review velocity since Jumia keeps internal clickstream logs private.
          </div>
        </section>
      </div>

      {/* Top Searched Items Table */}
      <section className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h2 className="text-base font-semibold text-slate-900">Most Searched Items & Keywords</h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Click "Scrape Live" on any keyword to pull current page-1 competitor listings from jumia.com.ng.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="search"
                aria-label="Filter search keywords"
                value={termQuery}
                onChange={(e) => setTermQuery(e.target.value)}
                placeholder="Filter keywords..."
                className="pl-8 pr-3 py-1.5 text-xs border border-slate-200 rounded-md focus:outline-none focus:ring-2 focus:ring-orange-600"
              />
            </div>
            <select
              aria-label="Filter search keywords by category"
              value={catFilter}
              onChange={(e) => setCatFilter(e.target.value)}
              className="px-3 py-1.5 text-xs border border-slate-200 rounded-md bg-white focus:outline-none focus:ring-2 focus:ring-orange-600"
            >
              {termCategories.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-xs font-medium text-slate-500">
                <th className="py-2.5 px-4">Search Query</th>
                <th className="py-2.5 px-3">Category</th>
                <th className="py-2.5 px-3">Top Brand</th>
                <th className="py-2.5 px-3 text-right">Est. Monthly Searches</th>
                <th className="py-2.5 px-3 text-right">30d Trend</th>
                <th className="py-2.5 px-3 text-right">Avg Page-1 Price</th>
                <th className="py-2.5 px-3 text-right">Competitors</th>
                <th className="py-2.5 px-4 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-sm">
              {filteredTerms.map((term) => (
                <tr key={term.term} className="hover:bg-slate-50 transition-colors">
                  <td className="py-3 px-4 font-medium text-slate-900">{term.term}</td>
                  <td className="py-3 px-3 text-xs text-slate-600 whitespace-nowrap">
                    {term.category}
                  </td>
                  <td className="py-3 px-3 text-xs text-slate-700 whitespace-nowrap">
                    {term.topBrand}
                  </td>
                  <td className="py-3 px-3 text-right font-mono tabular-nums font-semibold text-slate-900 whitespace-nowrap">
                    {term.monthlySearchVolume.toLocaleString()}
                  </td>
                  <td className="py-3 px-3 text-right font-mono tabular-nums text-emerald-700 whitespace-nowrap">
                    +{term.growthPct}%
                  </td>
                  <td className="py-3 px-3 text-right font-mono tabular-nums text-slate-900 whitespace-nowrap">
                    {formatNaira(term.avgPage1PriceNgn)}
                  </td>
                  <td className="py-3 px-3 text-right font-mono tabular-nums text-slate-600 whitespace-nowrap">
                    {term.competingListings}
                  </td>
                  <td className="py-3 px-4 text-right whitespace-nowrap">
                    <button
                      type="button"
                      onClick={() => onQuickScrapeKeyword(term.term)}
                      className="px-3 py-1 text-xs font-medium text-orange-700 border border-orange-200 hover:bg-orange-50 rounded-md transition-colors"
                    >
                      Scrape Live
                    </button>
                  </td>
                </tr>
              ))}
              {filteredTerms.length === 0 && (
                <tr>
                  <td colSpan={8} className="py-10 text-center text-sm text-slate-500">
                    No search terms match your filter.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
