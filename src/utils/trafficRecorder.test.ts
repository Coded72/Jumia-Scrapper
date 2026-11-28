import assert from 'node:assert/strict';
import test from 'node:test';
import {
  classifyClientType,
  classifyTrafficRoute,
  createEmptyTrafficStore,
  extractReferrerHost,
  hydrateTrafficStore,
  normalizeClientIp,
  recordTrafficEvent,
  serializeTrafficCsv,
  shouldRecordTrafficRequest,
  summarizeTrafficReport,
} from './trafficRecorder.ts';

test('shouldRecordTrafficRequest records pages and APIs while skipping static assets, /api/traffic, and /dev', () => {
  assert.equal(shouldRecordTrafficRequest('/', 'GET', 'text/html'), true);
  assert.equal(shouldRecordTrafficRequest('/api/market-data', 'GET', 'application/json'), true);
  assert.equal(shouldRecordTrafficRequest('/api/scrape', 'POST', 'application/json'), true);
  assert.equal(shouldRecordTrafficRequest('/api/export.csv', 'GET', '*/*'), true);

  assert.equal(shouldRecordTrafficRequest('/api/traffic', 'GET', 'application/json'), false);
  assert.equal(shouldRecordTrafficRequest('/api/traffic/clear', 'POST', 'application/json'), false);
  assert.equal(shouldRecordTrafficRequest('/api/dev-auth/login', 'POST', 'application/json'), false);
  assert.equal(shouldRecordTrafficRequest('/dev', 'GET', 'text/html'), false);
  assert.equal(shouldRecordTrafficRequest('/dev/traffic', 'GET', 'text/html'), false);
  assert.equal(shouldRecordTrafficRequest('/src/App.tsx', 'GET', '*/*'), false);
  assert.equal(shouldRecordTrafficRequest('/@vite/client', 'GET', '*/*'), false);
  assert.equal(shouldRecordTrafficRequest('/assets/index-123.js', 'GET', '*/*'), false);
  assert.equal(shouldRecordTrafficRequest('/api/market-data', 'OPTIONS', '*/*'), false);
});

test('normalizeClientIp, classifyTrafficRoute, and classifyClientType normalize IPs and categorize requests', () => {
  assert.equal(normalizeClientIp('::ffff:197.210.70.12'), '197.210.70.12');
  assert.equal(normalizeClientIp('102.89.32.5, 172.16.0.1'), '102.89.32.5');
  assert.equal(normalizeClientIp(''), 'unknown');

  assert.equal(classifyTrafficRoute('/'), 'page');
  assert.equal(classifyTrafficRoute('/api/market-data'), 'api');
  assert.equal(classifyTrafficRoute('/api/export.csv'), 'export');
  assert.equal(classifyTrafficRoute('/api/health'), 'health');

  assert.equal(
    classifyClientType('Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/125.0'),
    'Desktop'
  );
  assert.equal(
    classifyClientType('Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) Mobile/15E148'),
    'Mobile'
  );
  assert.equal(classifyClientType('curl/8.5.0'), 'Bot / CLI');
  assert.equal(classifyClientType(''), 'Unknown');
  assert.equal(extractReferrerHost('https://glitzcommerce.com/pricing'), 'glitzcommerce.com');
  assert.equal(extractReferrerHost('not-a-url'), 'Direct');
});

test('recordTrafficEvent and summarizeTrafficReport aggregate requests, IPs, visitors, latency, and errors', () => {
  const nowIso = '2026-11-28T10:00:00.000Z';
  const nowMs = Date.parse(nowIso);
  let state = createEmptyTrafficStore('2026-11-27T00:00:00.000Z');

  state = recordTrafficEvent(state, {
    method: 'GET',
    path: '/',
    statusCode: 200,
    durationMs: 12.4,
    userAgent: 'Mozilla/5.0 Chrome/125.0',
    referer: 'https://google.com/search?q=glitz',
    ipAddress: '102.89.32.10',
    visitorId: 'vis-a',
    timestamp: '2026-11-28T09:10:00.000Z',
  });
  state = recordTrafficEvent(state, {
    method: 'GET',
    path: '/api/market-data',
    statusCode: 200,
    durationMs: 24.6,
    userAgent: 'Mozilla/5.0 (iPhone; Mobile)',
    ipAddress: '::ffff:197.210.70.44',
    visitorId: 'vis-b',
    timestamp: '2026-11-28T09:15:00.000Z',
  });
  state = recordTrafficEvent(state, {
    method: 'POST',
    path: '/api/scrape',
    statusCode: 502,
    durationMs: 120.2,
    userAgent: 'curl/8.4.0',
    ipAddress: '197.210.70.44',
    visitorId: 'vis-b',
    timestamp: '2026-11-28T09:20:00.000Z',
  });

  const report = summarizeTrafficReport(state, { nowMs, search: '197.210' });
  assert.equal(report.summary.totalRequests, 3);
  assert.equal(report.summary.totalErrors, 1);
  assert.equal(report.summary.totalUniqueVisitors, 2);
  assert.equal(report.summary.pageViews24h, 1);
  assert.equal(report.summary.apiCalls24h, 2);
  assert.equal(report.topIps[0].ipAddress, '197.210.70.44');
  assert.equal(report.topIps[0].hits, 2);
  assert.equal(report.topIps[0].errorCount, 1);
  assert.equal(report.recentEvents.length, 2);
  assert.equal(report.recentEvents[0].ipAddress, '197.210.70.44');
});

test('recordTrafficEvent respects recordingEnabled=false and serializeTrafficCsv escapes formulas', () => {
  let state = createEmptyTrafficStore();
  state.recordingEnabled = false;
  state = recordTrafficEvent(state, {
    method: 'GET',
    path: '/api/market-data',
    statusCode: 200,
    durationMs: 5,
    ipAddress: '127.0.0.1',
    visitorId: 'vis-1',
  });
  assert.equal(state.totalRequests, 0);

  const csv = serializeTrafficCsv([
    {
      id: '1',
      timestamp: '2026-11-28T10:00:00.000Z',
      method: 'GET',
      path: '/=CMD()',
      category: 'page',
      statusCode: 404,
      durationMs: 3.2,
      clientType: 'Bot / CLI',
      referrer: '+evil.com',
      ipAddress: '102.89.32.10',
      visitorId: '=CMD()',
    },
  ]);
  assert.match(csv, /'=CMD\(\)/);
  assert.match(csv, /'\+evil\.com/);
  assert.match(csv, /102\.89\.32\.10/);

  const hydrated = hydrateTrafficStore({
    totalRequests: 7,
    recordingEnabled: false,
    recentEvents: [{ id: '1', path: '/' }],
  });
  assert.equal(hydrated.totalRequests, 7);
  assert.equal(hydrated.recordingEnabled, false);
  assert.equal(hydrated.recentEvents[0].ipAddress, 'unknown');
});
