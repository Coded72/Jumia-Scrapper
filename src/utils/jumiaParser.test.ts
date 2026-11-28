import test from 'node:test';
import assert from 'node:assert/strict';
import {
  classifyPricingStrategy,
  extractProductsFromJumiaHtml,
  parseNairaAmount,
  parseReviewText,
  parseStockSignal,
} from './jumiaParser';

test('parseNairaAmount handles Naira symbols and commas', () => {
  assert.equal(parseNairaAmount('₦ 169,925'), 169925);
  assert.equal(parseNairaAmount('7800.00'), 7800);
  assert.equal(parseNairaAmount(''), 0);
});

test('parseStockSignal detects critical low, low, out of stock, and healthy stock', () => {
  assert.deepEqual(parseStockSignal('3 units left', true), {
    status: 'Critical Low',
    units: 3,
    stockText: '3 units left',
  });
  assert.deepEqual(parseStockSignal('11 units left', true), {
    status: 'Low Stock',
    units: 11,
    stockText: '11 units left',
  });
  assert.deepEqual(parseStockSignal('In stock', false), {
    status: 'Out of Stock',
    units: 0,
    stockText: 'In stock',
  });
  assert.deepEqual(parseStockSignal('In stock', true), {
    status: 'Healthy',
    units: null,
    stockText: 'In stock',
  });
});

test('parseReviewText parses rating and review count', () => {
  assert.deepEqual(parseReviewText('4.3  (15)'), { rating: 4.3, reviewCount: 15 });
  assert.deepEqual(parseReviewText('3.5 (52,113)'), { rating: 3.5, reviewCount: 52113 });
});

test('classifyPricingStrategy maps discount and threshold patterns accurately', () => {
  assert.equal(
    classifyPricingStrategy({
      priceNgn: 16990,
      oldPriceNgn: 28500,
      discountPct: 40,
      isExpress: true,
      isFlashOrDeal: false,
    }),
    'Anchor Strikethrough'
  );
  assert.equal(
    classifyPricingStrategy({
      priceNgn: 149990,
      oldPriceNgn: 175000,
      discountPct: 14,
      isExpress: true,
      isFlashOrDeal: false,
    }),
    'Threshold .990'
  );
  assert.equal(
    classifyPricingStrategy({
      priceNgn: 22000,
      oldPriceNgn: 35000,
      discountPct: 37,
      isExpress: true,
      isFlashOrDeal: true,
    }),
    'Flash Deal'
  );
});

test('extractProductsFromJumiaHtml parses window.__STORE__ payload', () => {
  const storePayload = {
    products: [
      {
        sku: 'OR537EA123NAFAMZ',
        displayName: 'Oraimo 20000mAh Power Bank',
        brand: 'Oraimo',
        isShopExpress: true,
        isBuyable: true,
        isSponsored: false,
        categories: ['Phones & Tablets', 'Accessories'],
        tags: 'JMALL|BLF',
        url: '/oraimo-power-bank.html',
        prices: {
          rawPrice: '16990.00',
          oldPrice: '28500.00',
          discount: '40%',
        },
        rating: { average: 4.6, totalRatings: 1200 },
        simples: [{ stockInfo: { text: '4 units left', type: 'lowStock' } }],
      },
    ],
  };
  const html = `<html><head><script>window.__STORE__ = ${JSON.stringify(storePayload)};</script></head><body></body></html>`;
  const parsed = extractProductsFromJumiaHtml(html, { pageNumber: 1, source: 'live-scrape' });

  assert.equal(parsed.length, 1);
  assert.equal(parsed[0].sku, 'OR537EA123NAFAMZ');
  assert.equal(parsed[0].priceNgn, 16990);
  assert.equal(parsed[0].stockStatus, 'Critical Low');
  assert.equal(parsed[0].stockUnits, 4);
  assert.equal(parsed[0].isOfficialStore, true);
  assert.equal(parsed[0].pricingStrategy, 'Flash Deal');
});

test('extractProductsFromJumiaHtml falls back cleanly to Cheerio DOM article.prd cards', () => {
  const html = `
    <section>
      <article class="prd _box _hvr">
        <a class="core" href="/hisense-tv.html" data-gtm-id="HI123NAFAMZ" data-gtm-name="Hisense 43 TV" data-gtm-brand="Hisense" data-gtm-category="Electronics/Televisions" data-gtm-position="2" data-gtm-dimension26="340" data-gtm-dimension27="4.5">
          <div class="name">Hisense 43 TV</div>
          <div class="prc">₦ 245,000</div>
          <div class="old">₦ 350,000</div>
          <div class="bdg _dsct">-30%</div>
          <div class="rev">4.5 (340)</div>
          <div class="stk">5 units left</div>
        </a>
      </article>
    </section>
  `;
  const parsed = extractProductsFromJumiaHtml(html, { pageNumber: 2, source: 'html-import' });
  assert.equal(parsed.length, 1);
  assert.equal(parsed[0].brand, 'Hisense');
  assert.equal(parsed[0].priceNgn, 245000);
  assert.equal(parsed[0].discountPct, 30);
  assert.equal(parsed[0].stockStatus, 'Critical Low');
  assert.equal(parsed[0].pageNumber, 2);
  assert.equal(parsed[0].source, 'html-import');
});
