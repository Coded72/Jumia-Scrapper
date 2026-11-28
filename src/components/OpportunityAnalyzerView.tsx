import { useMemo, useState } from 'react';
import { JUMIA_CATEGORY_GROUPS, JUMIA_CATEGORY_PRESETS } from '../data/benchmarkMarketData';
import type { JumiaProduct } from '../types/market';
import { formatNaira } from '../utils/analytics';
import {
  analyzeProductOpportunity,
  type OpportunityAnalysisResult,
} from '../utils/opportunityAnalyzer';

interface OpportunityAnalyzerViewProps {
  onDataUpdated: () => Promise<void>;
  onSelectProduct: (product: JumiaProduct) => void;
}

const QUICK_PRODUCT_EXAMPLES = [
  'Silver Crest Air Fryer',
  'Oraimo 20000mAh Power Bank',
  'Hisense 43 Inch Smart TV',
  'Nivea Radiant Body Lotion',
  'HP EliteBook Core i5',
];

export function OpportunityAnalyzerView({
  onDataUpdated,
  onSelectProduct,
}: OpportunityAnalyzerViewProps) {
  const [mode, setMode] = useState<'product' | 'category'>('product');
  const [productQuery, setProductQuery] = useState('Silver Crest Air Fryer');
  const [selectedPresetUrl, setSelectedPresetUrl] = useState(JUMIA_CATEGORY_PRESETS[0].url);
  const [proposedPriceInput, setProposedPriceInput] = useState('');
  const [unitCostInput, setUnitCostInput] = useState('');
  const [useExpress, setUseExpress] = useState(true);

  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [baseReport, setBaseReport] = useState<OpportunityAnalysisResult | null>(null);
  const [scrapedAt, setScrapedAt] = useState<string | null>(null);

  // Interactive what-if sliders/inputs once report is loaded
  const [simPrice, setSimPrice] = useState<number>(0);
  const [simCost, setSimCost] = useState<number>(0);
  const [simExpress, setSimExpress] = useState<boolean>(true);

  const selectedPreset = useMemo(
    () => JUMIA_CATEGORY_PRESETS.find((c) => c.url === selectedPresetUrl) ?? JUMIA_CATEGORY_PRESETS[0],
    [selectedPresetUrl]
  );

  // Live reactive recalculation when user tweaks price/cost/Express on loaded competitor set
  const liveReport = useMemo(() => {
    if (!baseReport) return null;
    if (baseReport.competitorCount === 0) return baseReport;
    return analyzeProductOpportunity({
      query: baseReport.query,
      mode: baseReport.mode,
      competitors: baseReport.competitors,
      totalCatalogListings: baseReport.totalCatalogListings,
      proposedPriceNgn: simPrice > 0 ? simPrice : baseReport.effectivePriceNgn,
      unitCostNgn: simCost > 0 ? simCost : null,
      useExpress: simExpress,
    });
  }, [baseReport, simPrice, simCost, simExpress]);

  async function runAnalysis(customQuery?: string) {
    setErrorMsg(null);
    const activeQuery =
      mode === 'category'
        ? selectedPreset.label
        : (customQuery ?? productQuery).trim();

    if (mode === 'product' && !activeQuery) {
      setErrorMsg('Enter a product name to check live Jumia Nigeria demand and competitors.');
      return;
    }

    const parsedProposed = Number(proposedPriceInput.replace(/[^\d]/g, '')) || null;
    const parsedCost = Number(unitCostInput.replace(/[^\d]/g, '')) || null;

    setIsAnalyzing(true);
    try {
      const res = await fetch('/api/analyze-opportunity', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          query: activeQuery,
          mode,
          categoryUrl: mode === 'category' ? selectedPreset.url : undefined,
          proposedPriceNgn: parsedProposed,
          unitCostNgn: parsedCost,
          useExpress,
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.ok) {
        setErrorMsg(data.error || 'Could not retrieve live Jumia Nigeria competitor data.');
        return;
      }
      const rep = data.report as OpportunityAnalysisResult;
      setBaseReport(rep);
      setSimPrice(rep.effectivePriceNgn);
      setSimCost(parsedCost ?? Math.round(rep.effectivePriceNgn * 0.68));
      setSimExpress(useExpress);
      setScrapedAt(data.liveScrapedAt || new Date().toISOString());
      await onDataUpdated();
    } catch {
      setErrorMsg('Network error reaching the opportunity analyzer endpoint.');
    } finally {
      setIsAnalyzing(false);
    }
  }

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    runAnalysis();
  }

  const priceSpan =
    liveReport && liveReport.priceStats.maxPriceNgn > liveReport.priceStats.minPriceNgn
      ? liveReport.priceStats.maxPriceNgn - liveReport.priceStats.minPriceNgn
      : 1;

  const markerPct = liveReport
    ? Math.max(
        0,
        Math.min(
          100,
          Math.round(((liveReport.effectivePriceNgn - liveReport.priceStats.minPriceNgn) / priceSpan) * 100)
        )
      )
    : 50;

  return (
    <div className="space-y-8">
      {/* Query Builder Card */}
      <section className="bg-white border border-slate-200 rounded-lg p-6 space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-slate-100">
          <div>
            <h2 className="text-base font-semibold text-slate-900">
              Product Viability & Sell Probability Analyzer
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Enter any product name or Jumia Nigeria category to scrape live competitors, pricing tiers, monthly sales, and your sell probability.
            </p>
          </div>

          <div
            className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 rounded-md self-start max-w-full"
            role="group"
            aria-label="Analysis mode"
          >
            <button
              type="button"
              onClick={() => setMode('product')}
              className={`px-3 py-1.5 text-xs font-medium rounded transition-colors whitespace-nowrap shrink-0 ${
                mode === 'product' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              By Product Name
            </button>
            <button
              type="button"
              onClick={() => setMode('category')}
              className={`px-3 py-1.5 text-xs font-medium rounded transition-colors whitespace-nowrap shrink-0 ${
                mode === 'category' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              By Category
            </button>
          </div>
        </div>

        <form onSubmit={handleSubmit} className="space-y-5">
          <div className="grid grid-cols-1 md:grid-cols-12 gap-4 items-end">
            <div className="md:col-span-5">
              {mode === 'product' ? (
                <>
                  <label htmlFor="opp-product-input" className="block text-xs font-medium text-slate-700 mb-1.5">
                    Product Name or Keyword
                  </label>
                  <input
                    id="opp-product-input"
                    type="text"
                    value={productQuery}
                    onChange={(e) => setProductQuery(e.target.value)}
                    placeholder="e.g. Silver Crest Air Fryer, Redmi A7 Pro, Nivea Lotion"
                    className="w-full px-3 py-2 text-sm border border-slate-200 rounded-md focus:outline-none focus:ring-2 focus:ring-orange-600"
                  />
                </>
              ) : (
                <>
                  <label htmlFor="opp-category-select" className="block text-xs font-medium text-slate-700 mb-1.5">
                    Jumia Nigeria Category ({JUMIA_CATEGORY_PRESETS.length} categories)
                  </label>
                  <select
                    id="opp-category-select"
                    value={selectedPresetUrl}
                    onChange={(e) => setSelectedPresetUrl(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-slate-200 rounded-md bg-white focus:outline-none focus:ring-2 focus:ring-orange-600"
                  >
                    {JUMIA_CATEGORY_GROUPS.map((group) => (
                      <optgroup key={group} label={group}>
                        {JUMIA_CATEGORY_PRESETS.filter((c) => c.group === group).map((c) => (
                          <option key={c.slug} value={c.url}>
                            {c.label}
                          </option>
                        ))}
                      </optgroup>
                    ))}
                  </select>
                </>
              )}
            </div>

            <div className="md:col-span-3">
              <label htmlFor="opp-price-input" className="block text-xs font-medium text-slate-700 mb-1.5">
                Target Selling Price (₦, optional)
              </label>
              <input
                id="opp-price-input"
                type="number"
                min={0}
                step={100}
                value={proposedPriceInput}
                onChange={(e) => setProposedPriceInput(e.target.value)}
                placeholder="Auto: Market Median"
                className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-slate-200 rounded-md focus:outline-none focus:ring-2 focus:ring-orange-600"
              />
            </div>

            <div className="md:col-span-2">
              <label htmlFor="opp-cost-input" className="block text-xs font-medium text-slate-700 mb-1.5">
                Unit Cost (₦, optional)
              </label>
              <input
                id="opp-cost-input"
                type="number"
                min={0}
                step={100}
                value={unitCostInput}
                onChange={(e) => setUnitCostInput(e.target.value)}
                placeholder="Optional"
                className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-slate-200 rounded-md focus:outline-none focus:ring-2 focus:ring-orange-600"
              />
            </div>

            <div className="md:col-span-2">
              <label htmlFor="opp-express-select" className="block text-xs font-medium text-slate-700 mb-1.5">
                Fulfillment
              </label>
              <select
                id="opp-express-select"
                value={useExpress ? 'express' : '3p'}
                onChange={(e) => setUseExpress(e.target.value === 'express')}
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-md bg-white focus:outline-none focus:ring-2 focus:ring-orange-600"
              >
                <option value="express">Jumia Express</option>
                <option value="3p">3P Drop-off</option>
              </select>
            </div>
          </div>

          {mode === 'product' && (
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <span className="text-slate-500">Try live query:</span>
              {QUICK_PRODUCT_EXAMPLES.map((ex) => (
                <button
                  key={ex}
                  type="button"
                  onClick={() => {
                    setProductQuery(ex);
                    runAnalysis(ex);
                  }}
                  className="px-2.5 py-1 border border-slate-200 rounded-md text-slate-700 hover:bg-slate-50 transition-colors whitespace-nowrap"
                >
                  {ex}
                </button>
              ))}
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
            <button
              type="submit"
              disabled={isAnalyzing}
              className="px-5 py-2.5 text-sm font-medium text-white bg-orange-600 hover:bg-orange-700 disabled:opacity-60 rounded-md transition-colors whitespace-nowrap"
            >
              {isAnalyzing ? 'Scraping Live Competitors...' : 'Analyze Sell Probability'}
            </button>
            {scrapedAt && (
              <span className="text-xs text-slate-500 font-mono tabular-nums">
                Live jumia.com.ng check · {new Date(scrapedAt).toLocaleTimeString()}
              </span>
            )}
          </div>
        </form>

        {errorMsg && (
          <div role="alert" className="p-4 border border-red-200 bg-red-50 rounded-md text-sm text-red-800">
            {errorMsg}
          </div>
        )}
      </section>

      {/* Results View */}
      {liveReport && liveReport.competitorCount === 0 && (
        <div className="bg-white border border-slate-200 rounded-lg p-8 text-center space-y-2">
          <div className="text-sm font-semibold text-slate-900">
            No live Jumia Nigeria listings matched "{liveReport.query}".
          </div>
          <p className="text-xs text-slate-500">
            Try broadening the product keywords (e.g., "power bank" or "air fryer") or switch to Category mode.
          </p>
        </div>
      )}

      {liveReport && liveReport.competitorCount > 0 && (
        <div className="space-y-6">
          {/* 4-Column Opportunity Verdict Strip */}
          <section aria-label="Sell Probability Summary" className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
            <div className="bg-white border border-slate-200 rounded-lg p-5">
              <div className="text-xs font-medium text-slate-500">Sell Probability</div>
              <div className="mt-2 flex items-baseline gap-2.5">
                <span
                  className={`text-2xl font-semibold font-mono tabular-nums ${
                    liveReport.sellProbabilityPct >= 70
                      ? 'text-emerald-700'
                      : liveReport.sellProbabilityPct >= 50
                        ? 'text-orange-700'
                        : 'text-red-700'
                  }`}
                >
                  {liveReport.sellProbabilityPct}%
                </span>
                <span className="text-xs font-medium text-slate-700">{liveReport.verdictLabel}</span>
              </div>
              <div className="mt-1.5 text-xs text-slate-500">
                Based on {liveReport.competitorCount} Page-1 competitors
              </div>
            </div>

            <div className="bg-white border border-slate-200 rounded-lg p-5">
              <div className="text-xs font-medium text-slate-500">Projected Monthly Sales (You)</div>
              <div className="mt-2 text-2xl font-semibold font-mono tabular-nums text-slate-900">
                ~{liveReport.forecast.monthlyUnitsMid.toLocaleString()} units
              </div>
              <div className="mt-1.5 text-xs text-slate-500 font-mono tabular-nums">
                Range: {liveReport.forecast.monthlyUnitsLow.toLocaleString()}–{liveReport.forecast.monthlyUnitsHigh.toLocaleString()}/mo · {formatNaira(liveReport.forecast.monthlyRevenueNgn)}
              </div>
            </div>

            <div className="bg-white border border-slate-200 rounded-lg p-5">
              <div className="text-xs font-medium text-slate-500">
                {liveReport.forecast.monthlyProfitNgn !== null ? 'Est. Monthly Net Profit' : 'Recommended Entry Price'}
              </div>
              <div
                className={`mt-2 text-2xl font-semibold font-mono tabular-nums ${
                  liveReport.forecast.monthlyProfitNgn !== null
                    ? liveReport.forecast.monthlyProfitNgn >= 0
                      ? 'text-emerald-700'
                      : 'text-red-700'
                    : 'text-slate-900'
                }`}
              >
                {liveReport.forecast.monthlyProfitNgn !== null
                  ? formatNaira(liveReport.forecast.monthlyProfitNgn)
                  : formatNaira(liveReport.recommendedPriceNgn)}
              </div>
              <div className="mt-1.5 text-xs text-slate-500 font-mono tabular-nums">
                {liveReport.forecast.monthlyProfitNgn !== null
                  ? `${liveReport.forecast.netMarginPct}% margin · ${formatNaira(liveReport.forecast.unitNetProfitNgn ?? 0)}/unit`
                  : `Winning tactic: ${liveReport.recommendedStrategy}`}
              </div>
            </div>

            <div className="bg-white border border-slate-200 rounded-lg p-5">
              <div className="text-xs font-medium text-slate-500">Market Depth & Stock Gaps</div>
              <div className="mt-2 text-2xl font-semibold font-mono tabular-nums text-slate-900">
                {liveReport.totalCatalogListings.toLocaleString()} listings
              </div>
              <div className="mt-1.5 text-xs text-slate-500 font-mono tabular-nums">
                {liveReport.competitiveStructure.officialStoreSharePct}% Official · {liveReport.competitiveStructure.lowOrOutOfStockCount} low-stock alerts
              </div>
            </div>
          </section>

          {/* Factor Breakdown + Interactive What-If Price Positioning */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
            <section className="lg:col-span-6 bg-white border border-slate-200 rounded-lg p-6 space-y-4">
              <div className="pb-3 border-b border-slate-100">
                <h3 className="text-base font-semibold text-slate-900">
                  Probability Score Breakdown
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  Every factor is calculated directly from live scraped Jumia Nigeria competitor listings.
                </p>
              </div>
              <div className="space-y-4">
                {liveReport.factors.map((f) => (
                  <div key={f.label} className="space-y-1.5">
                    <div className="flex justify-between text-sm">
                      <span className="font-medium text-slate-900">{f.label}</span>
                      <span className="font-mono tabular-nums font-semibold text-slate-900">
                        {f.score} / {f.maxScore}
                      </span>
                    </div>
                    <div className="h-2 bg-slate-100 rounded-sm overflow-hidden">
                      <div
                        className="h-full bg-slate-900"
                        style={{ width: `${Math.round((f.score / f.maxScore) * 100)}%` }}
                      />
                    </div>
                    <div className="text-xs text-slate-500">{f.evidenceText}</div>
                  </div>
                ))}
              </div>
            </section>

            <section className="lg:col-span-6 bg-white border border-slate-200 rounded-lg p-6 space-y-5">
              <div className="pb-3 border-b border-slate-100">
                <h3 className="text-base font-semibold text-slate-900">
                  Live Competitor Pricing & What-If Simulator
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  Adjust your selling price or unit cost to test how it shifts sell probability and monthly profit.
                </p>
              </div>

              {/* Price Distribution Quartiles */}
              <div className="space-y-2">
                <div className="flex justify-between text-xs text-slate-500 font-mono tabular-nums">
                  <span>Min: {formatNaira(liveReport.priceStats.minPriceNgn)}</span>
                  <span>P25: {formatNaira(liveReport.priceStats.p25PriceNgn)}</span>
                  <span className="font-semibold text-slate-900">
                    Median: {formatNaira(liveReport.priceStats.medianPriceNgn)}
                  </span>
                  <span>Max: {formatNaira(liveReport.priceStats.maxPriceNgn)}</span>
                </div>
                <div className="relative h-3 bg-slate-100 rounded-sm">
                  <div
                    className="absolute top-0 bottom-0 bg-slate-300 rounded-sm"
                    style={{
                      left: `${Math.round(((liveReport.priceStats.p25PriceNgn - liveReport.priceStats.minPriceNgn) / priceSpan) * 100)}%`,
                      right: `${100 - Math.round(((liveReport.priceStats.p75PriceNgn - liveReport.priceStats.minPriceNgn) / priceSpan) * 100)}%`,
                    }}
                  />
                  <div
                    className="absolute -top-1 -bottom-1 w-1.5 bg-orange-600 rounded-xs"
                    style={{ left: `calc(${markerPct}% - 3px)` }}
                    title={`Your Price: ${formatNaira(liveReport.effectivePriceNgn)}`}
                  />
                </div>
                <div className="flex justify-between text-xs text-slate-500">
                  <span>Shaded band: middle 50% of competitors (P25–P75)</span>
                  <span className="font-medium text-orange-700 font-mono tabular-nums">
                    Your Price: {formatNaira(liveReport.effectivePriceNgn)} ({liveReport.forecast.positioningLabel})
                  </span>
                </div>
              </div>

              {/* Interactive Controls */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-1">
                <div>
                  <label htmlFor="live-sim-price" className="block text-xs font-medium text-slate-700">
                    Test Price (₦)
                  </label>
                  <input
                    id="live-sim-price"
                    type="number"
                    min={100}
                    step={500}
                    value={simPrice}
                    onChange={(e) => setSimPrice(Math.max(0, Number(e.target.value) || 0))}
                    className="mt-1 w-full px-3 py-2 text-sm font-mono tabular-nums border border-slate-200 rounded-md focus:outline-none focus:ring-2 focus:ring-orange-600"
                  />
                </div>
                <div>
                  <label htmlFor="live-sim-cost" className="block text-xs font-medium text-slate-700">
                    Landed Cost (₦)
                  </label>
                  <input
                    id="live-sim-cost"
                    type="number"
                    min={0}
                    step={500}
                    value={simCost}
                    onChange={(e) => setSimCost(Math.max(0, Number(e.target.value) || 0))}
                    className="mt-1 w-full px-3 py-2 text-sm font-mono tabular-nums border border-slate-200 rounded-md focus:outline-none focus:ring-2 focus:ring-orange-600"
                  />
                </div>
                <div>
                  <label htmlFor="live-sim-express" className="block text-xs font-medium text-slate-700">
                    Channel
                  </label>
                  <select
                    id="live-sim-express"
                    value={simExpress ? 'express' : '3p'}
                    onChange={(e) => setSimExpress(e.target.value === 'express')}
                    className="mt-1 w-full px-3 py-2 text-sm border border-slate-200 rounded-md bg-white focus:outline-none focus:ring-2 focus:ring-orange-600"
                  >
                    <option value="express">Jumia Express</option>
                    <option value="3p">3P Drop-off</option>
                  </select>
                </div>
              </div>

              {/* Competitor Monthly Volume Summary */}
              <div className="grid grid-cols-3 gap-3 p-4 bg-slate-50 border border-slate-200 rounded-md text-xs">
                <div>
                  <div className="text-slate-500">Page-1 Sales/Mo</div>
                  <div className="mt-1 text-sm font-semibold font-mono tabular-nums text-slate-900">
                    {liveReport.marketVelocity.totalMonthlySales.toLocaleString()}
                  </div>
                </div>
                <div>
                  <div className="text-slate-500">Market Revenue/Mo</div>
                  <div className="mt-1 text-sm font-semibold font-mono tabular-nums text-slate-900">
                    {formatNaira(liveReport.marketVelocity.totalMonthlyRevenueNgn)}
                  </div>
                </div>
                <div>
                  <div className="text-slate-500">Top Seller/Mo</div>
                  <div className="mt-1 text-sm font-semibold font-mono tabular-nums text-slate-900">
                    {liveReport.marketVelocity.topCompetitorSales.toLocaleString()} units
                  </div>
                </div>
              </div>
            </section>
          </div>

          {/* Competitor Pricing Strategies Used */}
          <section className="bg-white border border-slate-200 rounded-lg p-6 space-y-4">
            <h3 className="text-base font-semibold text-slate-900">
              Pricing Strategies Used by Competitors for "{liveReport.query}"
            </h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
              {liveReport.strategies
                .filter((s) => s.productCount > 0)
                .map((s) => (
                  <div key={s.strategy} className="p-3.5 border border-slate-200 rounded-md space-y-1.5">
                    <div className="text-xs font-semibold text-slate-900">{s.strategy}</div>
                    <div className="text-lg font-semibold font-mono tabular-nums text-slate-900">
                      {s.sharePct}%
                    </div>
                    <div className="text-xs text-slate-500 font-mono tabular-nums">
                      {s.productCount} SKUs · Avg -{s.avgDiscountPct}% · {s.avgEstimatedSales.toLocaleString()} sales/mo
                    </div>
                  </div>
                ))}
            </div>
          </section>

          {/* Real Live Competitor Products Table */}
          <section className="bg-white border border-slate-200 rounded-lg overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between gap-4">
              <div>
                <h3 className="text-base font-semibold text-slate-900">
                  Live Competing Products on jumia.com.ng ({liveReport.competitors.length})
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  Sorted by estimated monthly sales volume. Click any competitor to inspect and simulate undercutting.
                </p>
              </div>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50 text-xs font-medium text-slate-500">
                    <th className="py-2.5 px-4">Competitor Product</th>
                    <th className="py-2.5 px-3">Strategy</th>
                    <th className="py-2.5 px-3 text-right">Price</th>
                    <th className="py-2.5 px-3 text-right">Discount</th>
                    <th className="py-2.5 px-3 text-right">Est. Sales/Mo</th>
                    <th className="py-2.5 px-3 text-right">Est. Revenue/Mo</th>
                    <th className="py-2.5 px-3 text-right">Reviews</th>
                    <th className="py-2.5 px-4">Inventory</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-sm">
                  {liveReport.competitors.map((c) => (
                    <tr
                      key={c.sku}
                      onClick={() => onSelectProduct(c)}
                      className="hover:bg-slate-50 transition-colors cursor-pointer"
                    >
                      <td className="py-3 px-4 max-w-sm">
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            onSelectProduct(c);
                          }}
                          className="text-left font-medium text-slate-900 hover:text-orange-700 line-clamp-1"
                        >
                          {c.name}
                        </button>
                        <div className="text-xs text-slate-500 mt-0.5">
                          {c.brand} · {c.sellerLabel} · Rank #{c.pagePosition}
                        </div>
                      </td>
                      <td className="py-3 px-3 text-xs text-slate-700 whitespace-nowrap">
                        {c.pricingStrategy}
                      </td>
                      <td className="py-3 px-3 text-right font-mono tabular-nums font-medium text-slate-900 whitespace-nowrap">
                        <div>{formatNaira(c.priceNgn)}</div>
                        {c.oldPriceNgn && (
                          <div className="text-xs text-slate-400 line-through">
                            {formatNaira(c.oldPriceNgn)}
                          </div>
                        )}
                      </td>
                      <td className="py-3 px-3 text-right font-mono tabular-nums text-slate-600 whitespace-nowrap">
                        -{c.discountPct}%
                      </td>
                      <td className="py-3 px-3 text-right font-mono tabular-nums font-semibold text-slate-900 whitespace-nowrap">
                        {c.estimatedMonthlySales.toLocaleString()}
                      </td>
                      <td className="py-3 px-3 text-right font-mono tabular-nums text-slate-700 whitespace-nowrap">
                        {formatNaira(c.estimatedMonthlyRevenueNgn)}
                      </td>
                      <td className="py-3 px-3 text-right font-mono tabular-nums text-slate-600 whitespace-nowrap">
                        {c.reviewCount.toLocaleString()} · {c.rating.toFixed(1)}★
                      </td>
                      <td className="py-3 px-4 text-xs whitespace-nowrap">
                        <span
                          className={
                            c.stockStatus === 'Out of Stock' || c.stockStatus === 'Critical Low'
                              ? 'text-red-700 font-medium'
                              : c.stockStatus === 'Low Stock'
                                ? 'text-amber-700 font-medium'
                                : 'text-emerald-700'
                          }
                        >
                          {c.stockText}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        </div>
      )}
    </div>
  );
}
