import { useMemo, useState } from 'react';
import { ArrowDownUp, Search } from 'lucide-react';
import type { JumiaProduct } from '../types/market';
import { formatNaira } from '../utils/analytics';

interface TopSellersViewProps {
  products: JumiaProduct[];
  onSelectProduct: (product: JumiaProduct) => void;
  onGoToScraper: () => void;
}

type SortKey = 'sales' | 'demand' | 'price' | 'discount' | 'reviews';

export function TopSellersView({ products, onSelectProduct, onGoToScraper }: TopSellersViewProps) {
  const [searchQuery, setSearchQuery] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('All');
  const [fulfillmentFilter, setFulfillmentFilter] = useState<'all' | 'express' | 'official' | 'marketplace'>('all');
  const [stockFilter, setStockFilter] = useState<'all' | 'alert' | 'healthy'>('all');
  const [sortBy, setSortBy] = useState<SortKey>('sales');
  const [sortAsc, setSortAsc] = useState(false);

  const categories = useMemo(() => {
    const unique = Array.from(new Set(products.map((p) => p.category))).sort();
    return ['All', ...unique];
  }, [products]);

  const filtered = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return products
      .filter((p) => {
        if (categoryFilter !== 'All' && p.category !== categoryFilter) return false;
        if (fulfillmentFilter === 'express' && !p.isExpress) return false;
        if (fulfillmentFilter === 'official' && !p.isOfficialStore) return false;
        if (fulfillmentFilter === 'marketplace' && (p.isOfficialStore || p.isExpress)) return false;
        if (
          stockFilter === 'alert' &&
          p.stockStatus !== 'Critical Low' &&
          p.stockStatus !== 'Low Stock' &&
          p.stockStatus !== 'Out of Stock'
        ) {
          return false;
        }
        if (stockFilter === 'healthy' && p.stockStatus !== 'Healthy') return false;
        if (q) {
          const hay = `${p.name} ${p.brand} ${p.sku} ${p.category} ${p.subCategory}`.toLowerCase();
          if (!hay.includes(q)) return false;
        }
        return true;
      })
      .sort((a, b) => {
        let diff = 0;
        if (sortBy === 'sales') diff = a.estimatedMonthlySales - b.estimatedMonthlySales;
        else if (sortBy === 'demand') diff = a.demandScore - b.demandScore;
        else if (sortBy === 'price') diff = a.priceNgn - b.priceNgn;
        else if (sortBy === 'discount') diff = a.discountPct - b.discountPct;
        else if (sortBy === 'reviews') diff = a.reviewCount - b.reviewCount;
        return sortAsc ? diff : -diff;
      });
  }, [products, searchQuery, categoryFilter, fulfillmentFilter, stockFilter, sortBy, sortAsc]);

  function toggleSort(nextKey: SortKey) {
    if (sortBy === nextKey) {
      setSortAsc(!sortAsc);
    } else {
      setSortBy(nextKey);
      setSortAsc(false);
    }
  }

  return (
    <div className="space-y-6">
      <div className="bg-white border border-slate-200 rounded-lg p-5 space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4">
          <div className="flex-1 min-w-0">
            <label htmlFor="catalog-search" className="block text-xs font-medium text-slate-600 mb-1.5">
              Search tracked Jumia SKUs, brands, or subcategories
            </label>
            <div className="relative">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                id="catalog-search"
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Filter by product name, brand (Oraimo, Xiaomi, Hisense), or SKU..."
                className="w-full pl-9 pr-3 py-2 text-sm border border-slate-200 rounded-md focus:outline-none focus:ring-2 focus:ring-orange-600"
              />
            </div>
          </div>

          <div className="flex flex-wrap items-end gap-3">
            <div>
              <label htmlFor="category-select" className="block text-xs font-medium text-slate-600 mb-1.5">
                Category
              </label>
              <select
                id="category-select"
                value={categoryFilter}
                onChange={(e) => setCategoryFilter(e.target.value)}
                className="px-3 py-2 text-sm border border-slate-200 rounded-md bg-white focus:outline-none focus:ring-2 focus:ring-orange-600"
              >
                {categories.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label htmlFor="stock-select" className="block text-xs font-medium text-slate-600 mb-1.5">
                Inventory
              </label>
              <select
                id="stock-select"
                value={stockFilter}
                onChange={(e) => setStockFilter(e.target.value as 'all' | 'alert' | 'healthy')}
                className="px-3 py-2 text-sm border border-slate-200 rounded-md bg-white focus:outline-none focus:ring-2 focus:ring-orange-600"
              >
                <option value="all">All Stock Levels</option>
                <option value="alert">Low / Out of Stock</option>
                <option value="healthy">Healthy Stock</option>
              </select>
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-slate-100">
          <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 rounded-md max-w-full" role="group" aria-label="Fulfillment filter">
            {(
              [
                { id: 'all', label: 'All Sellers' },
                { id: 'express', label: 'Jumia Express' },
                { id: 'official', label: 'Official Store' },
                { id: 'marketplace', label: '3P Drop-off' },
              ] as const
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setFulfillmentFilter(opt.id)}
                className={`px-3 py-1.5 text-xs font-medium rounded transition-colors whitespace-nowrap shrink-0 ${
                  fulfillmentFilter === opt.id
                    ? 'bg-white text-slate-900 shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>

          <div className="text-xs text-slate-500 font-mono tabular-nums">
            Showing {filtered.length} of {products.length} tracked listings
          </div>
        </div>
      </div>

      {/* Results Table */}
      <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        {filtered.length > 0 ? (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-xs font-medium text-slate-500">
                  <th className="py-3 px-4">Product & Seller</th>
                  <th className="py-3 px-3">Strategy</th>
                  <th className="py-3 px-3 text-right">
                    <button
                      type="button"
                      onClick={() => toggleSort('price')}
                      className="inline-flex items-center gap-1 hover:text-slate-900 whitespace-nowrap"
                    >
                      Price <ArrowDownUp className="w-3 h-3" />
                    </button>
                  </th>
                  <th className="py-3 px-3 text-right">
                    <button
                      type="button"
                      onClick={() => toggleSort('discount')}
                      className="inline-flex items-center gap-1 hover:text-slate-900 whitespace-nowrap"
                    >
                      Discount <ArrowDownUp className="w-3 h-3" />
                    </button>
                  </th>
                  <th className="py-3 px-3 text-right">
                    <button
                      type="button"
                      onClick={() => toggleSort('sales')}
                      className="inline-flex items-center gap-1 hover:text-slate-900 whitespace-nowrap"
                    >
                      Est. Sales/Mo <ArrowDownUp className="w-3 h-3" />
                    </button>
                  </th>
                  <th className="py-3 px-3 text-right">
                    <button
                      type="button"
                      onClick={() => toggleSort('reviews')}
                      className="inline-flex items-center gap-1 hover:text-slate-900 whitespace-nowrap"
                    >
                      Reviews <ArrowDownUp className="w-3 h-3" />
                    </button>
                  </th>
                  <th className="py-3 px-3">Inventory</th>
                  <th className="py-3 px-4 text-right">
                    <button
                      type="button"
                      onClick={() => toggleSort('demand')}
                      className="inline-flex items-center gap-1 hover:text-slate-900 whitespace-nowrap"
                    >
                      Demand <ArrowDownUp className="w-3 h-3" />
                    </button>
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-sm">
                {filtered.map((p) => (
                  <tr
                    key={p.sku}
                    onClick={() => onSelectProduct(p)}
                    className="hover:bg-slate-50 transition-colors cursor-pointer"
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
                        {p.category} · {p.sellerLabel} · P{p.pageNumber} #{p.pagePosition}
                      </div>
                    </td>
                    <td className="py-3 px-3 text-xs text-slate-700 whitespace-nowrap">
                      {p.pricingStrategy}
                    </td>
                    <td className="py-3 px-3 text-right font-mono tabular-nums font-medium text-slate-900 whitespace-nowrap">
                      <div>{formatNaira(p.priceNgn)}</div>
                      {p.oldPriceNgn && (
                        <div className="text-xs text-slate-400 line-through">
                          {formatNaira(p.oldPriceNgn)}
                        </div>
                      )}
                    </td>
                    <td className="py-3 px-3 text-right font-mono tabular-nums text-slate-600 whitespace-nowrap">
                      -{p.discountPct}%
                    </td>
                    <td className="py-3 px-3 text-right font-mono tabular-nums font-semibold text-slate-900 whitespace-nowrap">
                      {p.estimatedMonthlySales.toLocaleString()}
                    </td>
                    <td className="py-3 px-3 text-right font-mono tabular-nums text-slate-600 whitespace-nowrap">
                      {p.reviewCount.toLocaleString()} · {p.rating.toFixed(1)}★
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
        ) : (
          <div className="py-12 px-6 text-center space-y-3">
            <p className="text-sm font-medium text-slate-900">
              No tracked products match "{searchQuery || categoryFilter}".
            </p>
            <p className="text-xs text-slate-500">
              Clear your filters or scrape jumia.com.ng directly for this keyword.
            </p>
            <div className="flex items-center justify-center gap-3 pt-1">
              <button
                type="button"
                onClick={() => {
                  setSearchQuery('');
                  setCategoryFilter('All');
                  setFulfillmentFilter('all');
                  setStockFilter('all');
                }}
                className="px-4 py-2 text-xs font-medium text-slate-700 border border-slate-200 rounded-md hover:bg-slate-50"
              >
                Reset Filters
              </button>
              <button
                type="button"
                onClick={onGoToScraper}
                className="px-4 py-2 text-xs font-medium text-white bg-orange-600 hover:bg-orange-700 rounded-md"
              >
                Scrape This Keyword Live
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
