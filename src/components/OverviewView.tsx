import { ArrowUpRight } from 'lucide-react';
import type { CategorySummary, JumiaProduct, SearchDemandTerm } from '../types/market';
import { formatCompactNumber, formatNaira } from '../utils/analytics';

interface OverviewViewProps {
  products: JumiaProduct[];
  categories: CategorySummary[];
  searchTerms: SearchDemandTerm[];
  onSelectProduct: (product: JumiaProduct) => void;
  onNavigate: (tab: 'overview' | 'opportunity' | 'sellers' | 'pricing' | 'search' | 'scraper') => void;
}

export function OverviewView({
  products,
  categories,
  searchTerms,
  onSelectProduct,
  onNavigate,
}: OverviewViewProps) {
  const totalEstSales = products.reduce((sum, p) => sum + p.estimatedMonthlySales, 0);
  const totalEstRevenue = products.reduce((sum, p) => sum + p.estimatedMonthlyRevenueNgn, 0);
  const lowStockOpportunities = products.filter(
    (p) =>
      (p.stockStatus === 'Critical Low' || p.stockStatus === 'Out of Stock') &&
      p.demandScore >= 80
  );
  const topCategory = categories[0];
  const topSearch = [...searchTerms].sort((a, b) => b.monthlySearchVolume - a.monthlySearchVolume)[0];

  const topSellers = [...products]
    .sort((a, b) => b.estimatedMonthlySales - a.estimatedMonthlySales)
    .slice(0, 7);

  const maxCategorySales = Math.max(1, ...categories.map((c) => c.totalEstimatedSales));

  return (
    <div className="space-y-8">
      {/* 4-Column KPI Strip */}
      <section aria-label="Key Market Metrics" className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <div className="bg-white border border-slate-200 rounded-lg p-5">
          <div className="text-xs font-medium text-slate-500">Est. Monthly Units (Tracked)</div>
          <div className="mt-2 text-2xl font-semibold font-mono tabular-nums text-slate-900">
            {totalEstSales.toLocaleString()}
          </div>
          <div className="mt-1.5 text-xs text-slate-500 font-mono tabular-nums">
            {formatNaira(totalEstRevenue)} gross run-rate
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-lg p-5">
          <div className="text-xs font-medium text-slate-500">Top Velocity Category</div>
          <div className="mt-2 text-xl font-semibold text-slate-900 truncate">
            {topCategory ? topCategory.category : '—'}
          </div>
          <div className="mt-2 text-xs text-slate-500 font-mono tabular-nums">
            {topCategory ? `${topCategory.totalEstimatedSales.toLocaleString()} units/mo · ${topCategory.expressSharePct}% Express` : 'No data'}
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-lg p-5">
          <div className="text-xs font-medium text-slate-500">Most Searched Query</div>
          <div className="mt-2 text-xl font-semibold text-slate-900 truncate" title={topSearch?.term}>
            {topSearch ? topSearch.term : '—'}
          </div>
          <div className="mt-2 text-xs text-emerald-700 font-mono tabular-nums">
            {topSearch ? `${formatCompactNumber(topSearch.monthlySearchVolume)} searches/mo · +${topSearch.growthPct}%` : 'No search terms'}
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-lg p-5">
          <div className="text-xs font-medium text-slate-500">High-Demand Stock Alerts</div>
          <div className="mt-2 text-2xl font-semibold font-mono tabular-nums text-orange-700">
            {lowStockOpportunities.length} SKUs
          </div>
          <div className="mt-1.5 text-xs text-slate-500">
            Competitors ≤5 units or stocked out
          </div>
        </div>
      </section>

      {/* Two-column Analytics Split: Category Demand vs. High-Demand Stockout Opportunities */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
        <section className="lg:col-span-7 bg-white border border-slate-200 rounded-lg p-6 flex flex-col">
          <div className="flex items-center justify-between gap-4 pb-4 border-b border-slate-100">
            <div>
              <h2 className="text-base font-semibold text-slate-900">Demand & Revenue by Category</h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Monthly sales velocity, search interest, and average category discount on jumia.com.ng
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('search')}
              className="text-xs font-medium text-orange-700 hover:text-orange-800 whitespace-nowrap shrink-0 inline-flex items-center gap-1"
            >
              Search Analytics
              <ArrowUpRight className="w-3.5 h-3.5" />
            </button>
          </div>

          <div className="mt-5 space-y-4 flex-1">
            {categories.map((cat) => {
              const barPct = Math.max(6, Math.round((cat.totalEstimatedSales / maxCategorySales) * 100));
              return (
                <div key={cat.category} className="space-y-1.5">
                  <div className="flex flex-col sm:flex-row sm:items-baseline sm:justify-between gap-1 sm:gap-4 text-sm">
                    <div className="font-medium text-slate-900 sm:truncate">{cat.category}</div>
                    <div className="text-xs text-slate-500 font-mono tabular-nums sm:whitespace-nowrap sm:shrink-0">
                      {cat.totalEstimatedSales.toLocaleString()} units · Avg -{cat.avgDiscountPct}% · {formatCompactNumber(cat.searchVolume)} searches
                    </div>
                  </div>
                  <div className="h-2.5 bg-slate-100 rounded-sm overflow-hidden">
                    <div
                      className="h-full bg-slate-900 transition-all duration-200"
                      style={{ width: `${barPct}%` }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        </section>

        <section className="lg:col-span-5 bg-white border border-slate-200 rounded-lg p-6 flex flex-col">
          <div className="flex items-center justify-between gap-4 pb-4 border-b border-slate-100">
            <div>
              <h2 className="text-base font-semibold text-slate-900">Competitor Stockout Opportunities</h2>
              <p className="text-xs text-slate-500 mt-0.5">
                High-demand SKUs where competing sellers are running out
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('pricing')}
              className="text-xs font-medium text-orange-700 hover:text-orange-800 whitespace-nowrap shrink-0 inline-flex items-center gap-1"
            >
              Inventory Monitor
              <ArrowUpRight className="w-3.5 h-3.5" />
            </button>
          </div>

          <div className="divide-y divide-slate-100 mt-2 flex-1">
            {lowStockOpportunities.slice(0, 5).map((item) => (
              <button
                key={item.sku}
                type="button"
                onClick={() => onSelectProduct(item)}
                className="w-full text-left py-3 hover:bg-slate-50 -mx-2 px-2 rounded-md transition-colors flex items-start justify-between gap-3"
              >
                <div className="min-w-0">
                  <div className="text-sm font-medium text-slate-900 truncate">{item.name}</div>
                  <div className="mt-1 text-xs text-slate-500 flex items-center gap-2">
                    <span>{item.category}</span>
                    <span aria-hidden="true">·</span>
                    <span className="font-mono tabular-nums">{formatNaira(item.priceNgn)}</span>
                    <span aria-hidden="true">·</span>
                    <span className="font-mono tabular-nums">Demand {item.demandScore}</span>
                  </div>
                </div>
                <span
                  className={`text-xs font-medium whitespace-nowrap shrink-0 ${
                    item.stockStatus === 'Out of Stock' ? 'text-red-700' : 'text-amber-700'
                  }`}
                >
                  {item.stockText}
                </span>
              </button>
            ))}
            {lowStockOpportunities.length === 0 && (
              <div className="py-8 text-center text-sm text-slate-500">
                No critical competitor stockouts detected in the current dataset.
              </div>
            )}
          </div>
        </section>
      </div>

      {/* Top Selling Products Table Preview */}
      <section className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        <div className="flex items-center justify-between gap-4 px-6 py-4 border-b border-slate-200">
          <div>
            <h2 className="text-base font-semibold text-slate-900">Top Selling Products on Jumia NG</h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Ranked by estimated monthly sales velocity. Select any product row to simulate margins.
            </p>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('sellers')}
            className="px-3 py-1.5 text-xs font-medium text-slate-700 border border-slate-200 rounded-md hover:bg-slate-50 whitespace-nowrap shrink-0"
          >
            View All {products.length} SKUs
          </button>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-xs font-medium text-slate-500">
                <th className="py-2.5 px-4">Product</th>
                <th className="py-2.5 px-3">Category</th>
                <th className="py-2.5 px-3 text-right">Price</th>
                <th className="py-2.5 px-3 text-right">Discount</th>
                <th className="py-2.5 px-3 text-right">Est. Sales/Mo</th>
                <th className="py-2.5 px-3 text-right">Reviews</th>
                <th className="py-2.5 px-3">Inventory</th>
                <th className="py-2.5 px-4 text-right">Demand</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-sm">
              {topSellers.map((p) => (
                <tr
                  key={p.sku}
                  className="hover:bg-slate-50 transition-colors cursor-pointer"
                  onClick={() => onSelectProduct(p)}
                >
                  <td className="py-3 px-4 max-w-xs">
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
                      {p.brand} · P{p.pageNumber} #{p.pagePosition} · {p.sellerLabel}
                    </div>
                  </td>
                  <td className="py-3 px-3 text-xs text-slate-600 whitespace-nowrap">{p.category}</td>
                  <td className="py-3 px-3 text-right font-mono tabular-nums font-medium text-slate-900 whitespace-nowrap">
                    {formatNaira(p.priceNgn)}
                  </td>
                  <td className="py-3 px-3 text-right font-mono tabular-nums text-slate-600 whitespace-nowrap">
                    -{p.discountPct}%
                  </td>
                  <td className="py-3 px-3 text-right font-mono tabular-nums font-semibold text-slate-900 whitespace-nowrap">
                    {p.estimatedMonthlySales.toLocaleString()}
                  </td>
                  <td className="py-3 px-3 text-right font-mono tabular-nums text-slate-600 whitespace-nowrap">
                    {p.reviewCount.toLocaleString()} ({p.rating.toFixed(1)})
                  </td>
                  <td className="py-3 px-3 text-xs whitespace-nowrap">
                    <span
                      className={
                        p.stockStatus === 'Out of Stock' || p.stockStatus === 'Critical Low'
                          ? 'text-red-700 font-medium'
                          : p.stockStatus === 'Low Stock'
                            ? 'text-amber-700 font-medium'
                            : 'text-emerald-700'
                      }
                    >
                      {p.stockText}
                    </span>
                  </td>
                  <td className="py-3 px-4 text-right font-mono tabular-nums font-semibold text-orange-700 whitespace-nowrap">
                    {p.demandScore}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
