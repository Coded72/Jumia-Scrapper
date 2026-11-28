import { useMemo, useState } from 'react';
import type { JumiaProduct, PricingStrategy, PricingStrategySummary } from '../types/market';
import { formatNaira } from '../utils/analytics';

interface PricingInventoryViewProps {
  products: JumiaProduct[];
  strategies: PricingStrategySummary[];
  onSelectProduct: (product: JumiaProduct) => void;
}

export function PricingInventoryView({
  products,
  strategies,
  onSelectProduct,
}: PricingInventoryViewProps) {
  const [selectedStrategy, setSelectedStrategy] = useState<PricingStrategy | 'All'>('All');
  const [inventoryScope, setInventoryScope] = useState<'all' | 'critical' | 'low' | 'out'>('all');

  const stockCounts = useMemo(() => {
    return {
      out: products.filter((p) => p.stockStatus === 'Out of Stock').length,
      critical: products.filter((p) => p.stockStatus === 'Critical Low').length,
      low: products.filter((p) => p.stockStatus === 'Low Stock').length,
      healthy: products.filter((p) => p.stockStatus === 'Healthy').length,
    };
  }, [products]);

  const displayedProducts = useMemo(() => {
    return products
      .filter((p) => {
        if (selectedStrategy !== 'All' && p.pricingStrategy !== selectedStrategy) return false;
        if (inventoryScope === 'out' && p.stockStatus !== 'Out of Stock') return false;
        if (inventoryScope === 'critical' && p.stockStatus !== 'Critical Low') return false;
        if (
          inventoryScope === 'low' &&
          p.stockStatus !== 'Low Stock' &&
          p.stockStatus !== 'Critical Low' &&
          p.stockStatus !== 'Out of Stock'
        ) {
          return false;
        }
        return true;
      })
      .sort((a, b) => {
        const rank = (s: JumiaProduct['stockStatus']) =>
          s === 'Out of Stock' ? 0 : s === 'Critical Low' ? 1 : s === 'Low Stock' ? 2 : 3;
        const rDiff = rank(a.stockStatus) - rank(b.stockStatus);
        if (rDiff !== 0) return rDiff;
        return b.demandScore - a.demandScore;
      });
  }, [products, selectedStrategy, inventoryScope]);

  return (
    <div className="space-y-8">
      {/* Competitor Pricing Strategies Grid */}
      <section className="bg-white border border-slate-200 rounded-lg p-6 space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-slate-100">
          <div>
            <h2 className="text-base font-semibold text-slate-900">Competitor Pricing Strategies</h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Click any strategy row to filter the competitor inventory and pricing table below.
            </p>
          </div>
          {selectedStrategy !== 'All' && (
            <button
              type="button"
              onClick={() => setSelectedStrategy('All')}
              className="px-3 py-1.5 text-xs font-medium text-slate-700 border border-slate-200 rounded-md hover:bg-slate-50 whitespace-nowrap shrink-0 self-start"
            >
              Show All Strategies
            </button>
          )}
        </div>

        <div className="divide-y divide-slate-100">
          {strategies.map((s) => {
            const isSelected = selectedStrategy === s.strategy;
            return (
              <button
                key={s.strategy}
                type="button"
                onClick={() =>
                  setSelectedStrategy((prev) => (prev === s.strategy ? 'All' : s.strategy))
                }
                className={`w-full text-left py-4 px-3 -mx-3 rounded-md transition-colors grid grid-cols-1 lg:grid-cols-12 gap-3 items-center ${
                  isSelected ? 'bg-orange-50/70' : 'hover:bg-slate-50'
                }`}
              >
                <div className="lg:col-span-4">
                  <div className="flex items-center gap-2">
                    <span className="text-sm font-semibold text-slate-900">{s.strategy}</span>
                    <span className="text-xs font-mono tabular-nums text-slate-500">
                      {s.sharePct}% share
                    </span>
                  </div>
                  <p className="text-xs text-slate-500 mt-1 leading-relaxed">{s.tacticNote}</p>
                </div>

                <div className="lg:col-span-4">
                  <div className="flex justify-between text-xs text-slate-500 mb-1">
                    <span>Catalog Adoption</span>
                    <span className="font-mono tabular-nums text-slate-700">{s.productCount} SKUs</span>
                  </div>
                  <div className="h-2 bg-slate-100 rounded-sm overflow-hidden">
                    <div
                      className={`h-full ${isSelected ? 'bg-orange-600' : 'bg-slate-800'}`}
                      style={{ width: `${Math.max(4, s.sharePct)}%` }}
                    />
                  </div>
                </div>

                <div className="lg:col-span-4 grid grid-cols-3 gap-2 text-right font-mono tabular-nums">
                  <div>
                    <div className="text-[11px] text-slate-500 font-sans">Avg Discount</div>
                    <div className="text-sm font-semibold text-slate-900">-{s.avgDiscountPct}%</div>
                  </div>
                  <div>
                    <div className="text-[11px] text-slate-500 font-sans">Avg Sales/Mo</div>
                    <div className="text-sm font-semibold text-slate-900">
                      {s.avgEstimatedSales.toLocaleString()}
                    </div>
                  </div>
                  <div>
                    <div className="text-[11px] text-slate-500 font-sans">Avg Rating</div>
                    <div className="text-sm font-semibold text-slate-900">{s.avgRating}★</div>
                  </div>
                </div>
              </button>
            );
          })}
        </div>
      </section>

      {/* Current Inventory Levels & Competitor Stock Monitor */}
      <section className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-200 flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div>
            <h2 className="text-base font-semibold text-slate-900">
              Competitor Inventory Levels & Stock Alerts
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Out-of-stock ({stockCounts.out}) · Critical ≤5 units ({stockCounts.critical}) · Low 6–15 units ({stockCounts.low}) · Healthy ({stockCounts.healthy})
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 rounded-md self-start max-w-full" role="group" aria-label="Inventory status filter">
            {(
              [
                { id: 'all', label: 'All Stock' },
                { id: 'low', label: 'All Alerts' },
                { id: 'critical', label: 'Critical ≤5' },
                { id: 'out', label: 'Out of Stock' },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setInventoryScope(tab.id)}
                className={`px-3 py-1.5 text-xs font-medium rounded transition-colors whitespace-nowrap shrink-0 ${
                  inventoryScope === tab.id
                    ? 'bg-white text-slate-900 shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-xs font-medium text-slate-500">
                <th className="py-2.5 px-4">Product</th>
                <th className="py-2.5 px-3">Pricing Strategy</th>
                <th className="py-2.5 px-3 text-right">Current Price</th>
                <th className="py-2.5 px-3 text-right">List Price</th>
                <th className="py-2.5 px-3 text-right">Discount</th>
                <th className="py-2.5 px-3">Stock Level</th>
                <th className="py-2.5 px-4 text-right">Demand Score</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-sm">
              {displayedProducts.map((p) => (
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
                      {p.category} · {p.sellerLabel}
                    </div>
                  </td>
                  <td className="py-3 px-3 text-xs text-slate-700 whitespace-nowrap">
                    {p.pricingStrategy}
                  </td>
                  <td className="py-3 px-3 text-right font-mono tabular-nums font-medium text-slate-900 whitespace-nowrap">
                    {formatNaira(p.priceNgn)}
                  </td>
                  <td className="py-3 px-3 text-right font-mono tabular-nums text-slate-400 whitespace-nowrap">
                    {p.oldPriceNgn ? formatNaira(p.oldPriceNgn) : '—'}
                  </td>
                  <td className="py-3 px-3 text-right font-mono tabular-nums text-slate-600 whitespace-nowrap">
                    -{p.discountPct}%
                  </td>
                  <td className="py-3 px-3 text-xs whitespace-nowrap">
                    <span
                      className={
                        p.stockStatus === 'Out of Stock' || p.stockStatus === 'Critical Low'
                          ? 'text-red-700 font-semibold'
                          : p.stockStatus === 'Low Stock'
                            ? 'text-amber-700 font-semibold'
                            : 'text-emerald-700'
                      }
                    >
                      {p.stockStatus} ({p.stockText})
                    </span>
                  </td>
                  <td className="py-3 px-4 text-right font-mono tabular-nums font-semibold text-orange-700 whitespace-nowrap">
                    {p.demandScore}
                  </td>
                </tr>
              ))}
              {displayedProducts.length === 0 && (
                <tr>
                  <td colSpan={7} className="py-10 text-center text-sm text-slate-500">
                    No SKUs match the selected pricing strategy and stock alert filter.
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
