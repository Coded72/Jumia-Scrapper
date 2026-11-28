import { useEffect, useState } from 'react';
import { ExternalLink, X } from 'lucide-react';
import type { JumiaProduct } from '../types/market';
import { formatNaira, simulateVendorMargin } from '../utils/analytics';

interface ProductDetailDrawerProps {
  product: JumiaProduct | null;
  onClose: () => void;
}

export function ProductDetailDrawer({ product, onClose }: ProductDetailDrawerProps) {
  const [targetPrice, setTargetPrice] = useState<number>(0);
  const [unitCost, setUnitCost] = useState<number>(0);
  const [commissionPct, setCommissionPct] = useState<number>(11);

  useEffect(() => {
    if (product) {
      setTargetPrice(Math.round(product.priceNgn * 0.96));
      setUnitCost(Math.round(product.priceNgn * 0.68));
      setCommissionPct(product.category === 'Phones & Tablets' || product.category === 'Computing' ? 8 : 12);
    }
  }, [product]);

  useEffect(() => {
    if (!product) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [product, onClose]);

  if (!product) return null;

  const sim = simulateVendorMargin({
    targetPriceNgn: targetPrice,
    unitCostNgn: unitCost,
    commissionPct,
    fulfillmentFeeNgn: product.isExpress ? 1400 : 1100,
    marketMedianPriceNgn: product.priceNgn,
  });

  // Transparent Demand Index breakdown matching jumiaParser.ts
  const reviewComponent = Math.min(
    40,
    Math.round((Math.log10(Math.max(1, product.reviewCount) + 1) / 4.5) * 40)
  );
  const rankComponent = Math.max(
    4,
    Math.min(25, Math.round(25 - (product.pageNumber - 1) * 5 - (product.pagePosition - 1) * 0.35))
  );
  const stockComponent =
    product.stockStatus === 'Critical Low'
      ? 20
      : product.stockStatus === 'Out of Stock'
        ? 18
        : product.stockStatus === 'Low Stock'
          ? 14
          : 8;
  const qualityComponent = Math.min(
    15,
    Math.round((product.rating / 5) * 10 + Math.min(5, product.discountPct / 10))
  );

  const safeExternalUrl = /^https:\/\/(www\.)?jumia\.com\.ng\//i.test(product.url)
    ? product.url
    : 'https://www.jumia.com.ng/';

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end bg-slate-900/35"
      role="dialog"
      aria-modal="true"
      aria-labelledby="drawer-product-title"
    >
      <div className="flex-1" onClick={onClose} aria-hidden="true" />
      <aside className="relative w-full max-w-xl bg-white border-l border-slate-200 h-full flex flex-col">
        <div className="flex items-start justify-between gap-4 px-6 py-4 border-b border-slate-200 shrink-0">
          <div className="min-w-0">
            <div className="text-xs text-slate-500 flex items-center gap-2 flex-wrap">
              <span>{product.category}</span>
              <span aria-hidden="true">·</span>
              <span>{product.subCategory}</span>
              <span aria-hidden="true">·</span>
              <span className="font-mono">{product.sku}</span>
            </div>
            <h2
              id="drawer-product-title"
              className="mt-1 text-base font-semibold text-slate-900 leading-snug"
            >
              {product.name}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close product details"
            className="p-2 text-slate-500 hover:text-slate-900 hover:bg-slate-100 rounded-md transition-colors shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-5 space-y-5 flex-1 overflow-y-auto">
          {/* Core Price & Stock Grid */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 pb-5 border-b border-slate-200">
            <div>
              <div className="text-xs text-slate-500">Current Price</div>
              <div className="mt-1 text-lg font-semibold font-mono tabular-nums text-slate-900">
                {formatNaira(product.priceNgn)}
              </div>
              {product.oldPriceNgn && (
                <div className="text-xs text-slate-400 line-through font-mono tabular-nums">
                  {formatNaira(product.oldPriceNgn)}
                </div>
              )}
            </div>
            <div>
              <div className="text-xs text-slate-500">Est. Monthly Sales</div>
              <div className="mt-1 text-lg font-semibold font-mono tabular-nums text-slate-900">
                {product.estimatedMonthlySales.toLocaleString()}
              </div>
              <div className="text-xs text-slate-500 font-mono tabular-nums">
                {product.reviewCount.toLocaleString()} reviews
              </div>
            </div>
            <div>
              <div className="text-xs text-slate-500">Inventory Signal</div>
              <div
                className={`mt-1 text-sm font-semibold ${
                  product.stockStatus === 'Out of Stock' || product.stockStatus === 'Critical Low'
                    ? 'text-red-700'
                    : product.stockStatus === 'Low Stock'
                      ? 'text-amber-700'
                      : 'text-emerald-700'
                }`}
              >
                {product.stockStatus}
              </div>
              <div className="text-xs text-slate-500">{product.stockText}</div>
            </div>
            <div>
              <div className="text-xs text-slate-500">Catalog Placement</div>
              <div className="mt-1 text-lg font-semibold font-mono tabular-nums text-slate-900">
                P{product.pageNumber} · #{product.pagePosition}
              </div>
              <div className="text-xs text-slate-500">{product.sellerLabel}</div>
            </div>
          </div>

          {/* Pricing Strategy & Signals */}
          <section className="space-y-3 pb-5 border-b border-slate-200">
            <h3 className="text-sm font-semibold text-slate-900">Competitor Pricing & Placement</h3>
            <dl className="grid grid-cols-2 gap-x-6 gap-y-2.5 text-sm">
              <div className="flex justify-between gap-2 py-1 border-b border-slate-100">
                <dt className="text-slate-500">Detected Strategy</dt>
                <dd className="font-medium text-slate-900">{product.pricingStrategy}</dd>
              </div>
              <div className="flex justify-between gap-2 py-1 border-b border-slate-100">
                <dt className="text-slate-500">Discount Depth</dt>
                <dd className="font-mono tabular-nums font-medium text-slate-900">
                  {product.discountPct}%
                </dd>
              </div>
              <div className="flex justify-between gap-2 py-1 border-b border-slate-100">
                <dt className="text-slate-500">Fulfillment</dt>
                <dd className="font-medium text-slate-900">
                  {product.isExpress ? 'Jumia Express' : '3P Drop-off'}
                </dd>
              </div>
              <div className="flex justify-between gap-2 py-1 border-b border-slate-100">
                <dt className="text-slate-500">Sponsored Boost</dt>
                <dd className="font-medium text-slate-900">
                  {product.isSponsored ? 'Active Ad Slot' : 'Organic'}
                </dd>
              </div>
            </dl>
          </section>

          {/* Transparent Demand Score Breakdown */}
          <section className="space-y-3 pb-5 border-b border-slate-200">
            <div className="flex items-baseline justify-between">
              <h3 className="text-sm font-semibold text-slate-900">Demand Index Breakdown</h3>
              <span className="text-sm font-mono tabular-nums font-semibold text-orange-700">
                {product.demandScore} / 100
              </span>
            </div>
            <div className="space-y-2 text-xs">
              {[
                { label: 'Review Velocity Weight', val: reviewComponent, max: 40 },
                { label: 'Page-1 Rank Prominence', val: rankComponent, max: 25 },
                { label: 'Stock Depletion Pressure', val: stockComponent, max: 20 },
                { label: 'Rating & Discount Appeal', val: qualityComponent, max: 15 },
              ].map((part) => (
                <div key={part.label} className="space-y-1">
                  <div className="flex justify-between text-slate-600">
                    <span>{part.label}</span>
                    <span className="font-mono tabular-nums">
                      {part.val} / {part.max}
                    </span>
                  </div>
                  <div className="h-1.5 bg-slate-100 rounded-sm overflow-hidden">
                    <div
                      className="h-full bg-slate-800"
                      style={{ width: `${Math.round((part.val / part.max) * 100)}%` }}
                    />
                  </div>
                </div>
              ))}
            </div>
          </section>

          {/* Vendor Margin & Undercut Simulator */}
          <section className="space-y-4">
            <div>
              <h3 className="text-sm font-semibold text-slate-900">Vendor Margin Simulator</h3>
              <p className="text-xs text-slate-500 mt-0.5">
                Model your landed cost and Jumia commission to test an undercut or Express price point.
              </p>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label htmlFor="sim-target-price" className="block text-xs font-medium text-slate-700">
                  Your Price (₦)
                </label>
                <input
                  id="sim-target-price"
                  type="number"
                  min={100}
                  step={100}
                  value={targetPrice}
                  onChange={(e) => setTargetPrice(Math.max(0, Number(e.target.value) || 0))}
                  className="mt-1 w-full px-3 py-2 text-sm font-mono tabular-nums border border-slate-200 rounded-md focus:outline-none focus:ring-2 focus:ring-orange-600"
                />
              </div>
              <div>
                <label htmlFor="sim-unit-cost" className="block text-xs font-medium text-slate-700">
                  Landed Cost (₦)
                </label>
                <input
                  id="sim-unit-cost"
                  type="number"
                  min={0}
                  step={100}
                  value={unitCost}
                  onChange={(e) => setUnitCost(Math.max(0, Number(e.target.value) || 0))}
                  className="mt-1 w-full px-3 py-2 text-sm font-mono tabular-nums border border-slate-200 rounded-md focus:outline-none focus:ring-2 focus:ring-orange-600"
                />
              </div>
              <div>
                <label htmlFor="sim-commission" className="block text-xs font-medium text-slate-700">
                  Commission (%)
                </label>
                <input
                  id="sim-commission"
                  type="number"
                  min={1}
                  max={30}
                  step={0.5}
                  value={commissionPct}
                  onChange={(e) => setCommissionPct(Math.max(0, Math.min(40, Number(e.target.value) || 0)))}
                  className="mt-1 w-full px-3 py-2 text-sm font-mono tabular-nums border border-slate-200 rounded-md focus:outline-none focus:ring-2 focus:ring-orange-600"
                />
              </div>
            </div>

            <div className="grid grid-cols-3 gap-3 p-4 bg-slate-50 border border-slate-200 rounded-md">
              <div>
                <div className="text-xs text-slate-500">Net Profit / Unit</div>
                <div
                  className={`mt-1 text-base font-semibold font-mono tabular-nums ${
                    sim.netProfitNgn >= 0 ? 'text-emerald-700' : 'text-red-700'
                  }`}
                >
                  {formatNaira(sim.netProfitNgn)}
                </div>
              </div>
              <div>
                <div className="text-xs text-slate-500">Net Margin</div>
                <div className="mt-1 text-base font-semibold font-mono tabular-nums text-slate-900">
                  {sim.marginPct}%
                </div>
              </div>
              <div>
                <div className="text-xs text-slate-500">vs Competitor</div>
                <div className="mt-1 text-sm font-medium text-slate-900">
                  {sim.priceGapPct > 0 ? `+${sim.priceGapPct}%` : `${sim.priceGapPct}%`} · {sim.positioningLabel}
                </div>
              </div>
            </div>
          </section>
        </div>

        <div className="px-6 py-4 border-t border-slate-200 bg-slate-50 flex items-center justify-between gap-4 shrink-0">
          <span className="text-xs text-slate-500">
            Source: {product.source === 'live-scrape' ? 'Live jumia.com.ng scrape' : product.source === 'html-import' ? 'Uploaded HTML snapshot' : 'Nigeria Market Benchmark'}
          </span>
          <a
            href={safeExternalUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-slate-900 hover:bg-slate-800 rounded-md transition-colors whitespace-nowrap shrink-0"
          >
            View on Jumia NG
            <ExternalLink className="w-3.5 h-3.5" />
          </a>
        </div>
      </aside>
    </div>
  );
}
