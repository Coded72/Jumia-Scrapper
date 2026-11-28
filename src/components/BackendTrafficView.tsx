import { useCallback, useEffect, useState, type FormEvent } from 'react';
import {
  ArrowLeft,
  Download,
  KeyRound,
  Lock,
  Pause,
  Play,
  RefreshCw,
  Search,
  Shield,
  Trash2,
} from 'lucide-react';
import type { TrafficCategory, TrafficReportResponse } from '../types/market';

interface DevAuthStatus {
  configuredViaEnv: boolean;
  claimed: boolean;
  authenticated: boolean;
}

interface BackendTrafficViewProps {
  onBackToApp: () => void;
}

export function BackendTrafficView({ onBackToApp }: BackendTrafficViewProps) {
  const [authStatus, setAuthStatus] = useState<DevAuthStatus | null>(null);
  const [authToken, setAuthToken] = useState<string | null>(null);
  const [passcodeInput, setPasscodeInput] = useState('');
  const [confirmPasscodeInput, setConfirmPasscodeInput] = useState('');
  const [authError, setAuthError] = useState<string | null>(null);
  const [authSubmitting, setAuthSubmitting] = useState(false);

  const [report, setReport] = useState<TrafficReportResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [categoryFilter, setCategoryFilter] = useState<'all' | TrafficCategory>('all');
  const [statusFilter, setStatusFilter] = useState<'all' | '2xx' | '3xx' | '4xx' | '5xx'>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [isToggling, setIsToggling] = useState(false);
  const [isExporting, setIsExporting] = useState(false);
  const [confirmClear, setConfirmClear] = useState(false);
  const [isClearing, setIsClearing] = useState(false);

  const fetchAuthStatus = useCallback(async (token: string | null) => {
    try {
      const headers: Record<string, string> = {};
      if (token) headers.Authorization = `Bearer ${token}`;
      const res = await fetch('/api/dev-auth/status', { headers });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const json = (await res.json()) as DevAuthStatus & { ok: boolean };
      setAuthStatus({
        configuredViaEnv: json.configuredViaEnv,
        claimed: json.claimed,
        authenticated: json.authenticated,
      });
      if (!json.authenticated && token) {
        setAuthToken(null);
      }
    } catch {
      setError('Unable to reach developer authentication service.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchAuthStatus(authToken);
  }, [fetchAuthStatus, authToken]);

  const fetchTrafficReport = useCallback(async () => {
    if (!authToken) return;
    setIsRefreshing(true);
    try {
      setError(null);
      const params = new URLSearchParams({
        category: categoryFilter,
        statusGroup: statusFilter,
        search: searchQuery.trim(),
        limit: '80',
      });
      const res = await fetch(`/api/traffic?${params.toString()}`, {
        headers: { Authorization: `Bearer ${authToken}` },
      });
      if (res.status === 401) {
        setAuthToken(null);
        setAuthStatus((prev) => (prev ? { ...prev, authenticated: false } : prev));
        return;
      }
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const json = (await res.json()) as TrafficReportResponse;
      setReport(json);
    } catch {
      setError('Unable to load backend traffic logs from the server.');
    } finally {
      setLoading(false);
      setIsRefreshing(false);
    }
  }, [authToken, categoryFilter, statusFilter, searchQuery]);

  useEffect(() => {
    if (authToken) {
      fetchTrafficReport();
    }
  }, [authToken, fetchTrafficReport]);

  async function handleClaimSubmit(e: FormEvent) {
    e.preventDefault();
    setAuthError(null);
    const trimmed = passcodeInput.trim();
    if (trimmed.length < 8) {
      setAuthError('Passcode must be at least 8 characters.');
      return;
    }
    if (trimmed !== confirmPasscodeInput.trim()) {
      setAuthError('Passcodes do not match.');
      return;
    }
    setAuthSubmitting(true);
    try {
      const res = await fetch('/api/dev-auth/claim', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ passcode: trimmed }),
      });
      const json = (await res.json()) as { ok?: boolean; token?: string; error?: string };
      if (!res.ok || !json.token) {
        setAuthError(json.error || 'Could not claim developer passcode.');
        await fetchAuthStatus(null);
        return;
      }
      setPasscodeInput('');
      setConfirmPasscodeInput('');
      setAuthToken(json.token);
      setAuthStatus({ configuredViaEnv: false, claimed: true, authenticated: true });
    } catch {
      setAuthError('Network error while saving developer passcode.');
    } finally {
      setAuthSubmitting(false);
    }
  }

  async function handleLoginSubmit(e: FormEvent) {
    e.preventDefault();
    setAuthError(null);
    const trimmed = passcodeInput.trim();
    if (!trimmed) {
      setAuthError('Enter your developer passcode.');
      return;
    }
    setAuthSubmitting(true);
    try {
      const res = await fetch('/api/dev-auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ passcode: trimmed }),
      });
      const json = (await res.json()) as { ok?: boolean; token?: string; error?: string };
      if (!res.ok || !json.token) {
        setAuthError(json.error || 'Invalid developer passcode.');
        return;
      }
      setPasscodeInput('');
      setAuthToken(json.token);
      setAuthStatus((prev) => (prev ? { ...prev, authenticated: true } : prev));
    } catch {
      setAuthError('Network error while verifying developer passcode.');
    } finally {
      setAuthSubmitting(false);
    }
  }

  async function handleSignOut() {
    if (authToken) {
      try {
        await fetch('/api/dev-auth/logout', {
          method: 'POST',
          headers: { Authorization: `Bearer ${authToken}` },
        });
      } catch {
        // Clear local memory token regardless
      }
    }
    setAuthToken(null);
    setReport(null);
    setAuthStatus((prev) => (prev ? { ...prev, authenticated: false } : prev));
  }

  async function handleToggleRecording() {
    if (!report || !authToken) return;
    setIsToggling(true);
    try {
      const res = await fetch('/api/traffic/settings', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${authToken}`,
        },
        body: JSON.stringify({ recordingEnabled: !report.recordingEnabled }),
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      await fetchTrafficReport();
    } catch {
      setError('Failed to update backend traffic recording setting.');
    } finally {
      setIsToggling(false);
    }
  }

  async function handleClearLogs() {
    if (!authToken) return;
    setIsClearing(true);
    try {
      const res = await fetch('/api/traffic/clear', {
        method: 'POST',
        headers: { Authorization: `Bearer ${authToken}` },
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const json = (await res.json()) as { ok: boolean; report?: TrafficReportResponse };
      if (json.report) {
        setReport(json.report);
      } else {
        await fetchTrafficReport();
      }
      setConfirmClear(false);
    } catch {
      setError('Could not clear backend traffic history.');
    } finally {
      setIsClearing(false);
    }
  }

  async function handleExportCsv() {
    if (!authToken) return;
    setIsExporting(true);
    try {
      const res = await fetch('/api/traffic/export.csv', {
        headers: { Authorization: `Bearer ${authToken}` },
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = 'glitz-backend-traffic.csv';
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
    } catch {
      setError('Could not export backend traffic CSV.');
    } finally {
      setIsExporting(false);
    }
  }

  if (loading && !authStatus) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center p-6">
        <div className="w-full max-w-md h-64 bg-white border border-slate-200 rounded-lg animate-pulse" />
      </div>
    );
  }

  if (!authToken || !authStatus?.authenticated) {
    const needsClaim = authStatus && !authStatus.configuredViaEnv && !authStatus.claimed;
    return (
      <div className="min-h-screen bg-slate-50 text-slate-900 flex flex-col">
        <header className="h-14 bg-white border-b border-slate-200 px-4 sm:px-6 flex items-center justify-between">
          <div className="flex items-center gap-2 text-sm font-semibold text-slate-900">
            <Shield className="w-4 h-4 text-orange-600" aria-hidden="true" />
            <span>Glitz Commerce Scrapper · Developer Console</span>
          </div>
          <button
            type="button"
            onClick={onBackToApp}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 border border-slate-200 rounded-md hover:bg-slate-50"
          >
            <ArrowLeft className="w-3.5 h-3.5" aria-hidden="true" />
            Back to Dashboard
          </button>
        </header>

        <main className="flex-1 flex items-center justify-center p-4 sm:p-6">
          <div className="w-full max-w-md bg-white border border-slate-200 rounded-lg p-6 sm:p-7 space-y-5">
            <div className="space-y-1.5">
              <div className="inline-flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-orange-700">
                <KeyRound className="w-3.5 h-3.5" aria-hidden="true" />
                Developer Access Only
              </div>
              <h1 className="text-lg font-semibold text-slate-900">
                {needsClaim ? 'Claim Developer Traffic Passcode' : 'Sign In to Backend Traffic'}
              </h1>
              <p className="text-xs text-slate-500 leading-relaxed">
                {needsClaim
                  ? 'Set your private developer passcode once to lock backend traffic logs and client IP addresses. Public visitors will never see this console.'
                  : 'Enter your developer passcode to inspect live backend requests, visitor IP addresses, and server latency.'}
              </p>
            </div>

            {authError && (
              <div role="alert" className="bg-red-50 border border-red-200 text-red-800 text-xs px-3.5 py-2.5 rounded-md">
                {authError}
              </div>
            )}

            <form onSubmit={needsClaim ? handleClaimSubmit : handleLoginSubmit} className="space-y-4">
              <div>
                <label htmlFor="dev-passcode" className="block text-xs font-medium text-slate-700 mb-1.5">
                  {needsClaim ? 'New Developer Passcode (min 8 characters)' : 'Developer Passcode'}
                </label>
                <input
                  id="dev-passcode"
                  type="password"
                  autoComplete={needsClaim ? 'new-password' : 'current-password'}
                  value={passcodeInput}
                  onChange={(e) => setPasscodeInput(e.target.value)}
                  placeholder="Enter passcode..."
                  required
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-slate-900/20"
                />
              </div>

              {needsClaim && (
                <div>
                  <label htmlFor="dev-passcode-confirm" className="block text-xs font-medium text-slate-700 mb-1.5">
                    Confirm Developer Passcode
                  </label>
                  <input
                    id="dev-passcode-confirm"
                    type="password"
                    autoComplete="new-password"
                    value={confirmPasscodeInput}
                    onChange={(e) => setConfirmPasscodeInput(e.target.value)}
                    placeholder="Re-enter passcode..."
                    required
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-slate-900/20"
                  />
                </div>
              )}

              <button
                type="submit"
                disabled={authSubmitting}
                className="w-full py-2.5 px-4 text-sm font-medium text-white bg-slate-900 hover:bg-slate-800 rounded-md disabled:opacity-60 transition-colors"
              >
                {authSubmitting
                  ? 'Verifying...'
                  : needsClaim
                    ? 'Save Passcode & Open Console'
                    : 'Unlock Backend Traffic'}
              </button>
            </form>
          </div>
        </main>
      </div>
    );
  }

  const summary = report?.summary;
  const dailySeries = report?.dailySeries ?? [];
  const maxDailyRequests = Math.max(1, ...dailySeries.map((d) => d.requests));
  const recentEvents = report?.recentEvents ?? [];
  const topEndpoints = report?.topEndpoints ?? [];
  const topIps = report?.topIps ?? [];

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 flex flex-col">
      <header className="h-14 bg-white border-b border-slate-200 px-4 sm:px-6 flex items-center justify-between gap-4 sticky top-0 z-20">
        <div className="flex items-center gap-3 min-w-0">
          <button
            type="button"
            onClick={onBackToApp}
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-slate-700 border border-slate-200 rounded-md hover:bg-slate-50 shrink-0"
          >
            <ArrowLeft className="w-3.5 h-3.5" aria-hidden="true" />
            Public Dashboard
          </button>
          <div className="text-sm text-slate-500 flex items-center gap-2 min-w-0 truncate">
            <span className="hidden sm:inline text-slate-400">Developer Console</span>
            <span className="hidden sm:inline text-slate-300" aria-hidden="true">/</span>
            <h1 className="font-semibold text-slate-900 truncate">Backend Traffic & Visitor IPs</h1>
          </div>
        </div>
        <button
          type="button"
          onClick={handleSignOut}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 border border-slate-200 rounded-md hover:bg-slate-50 shrink-0"
        >
          <Lock className="w-3.5 h-3.5" aria-hidden="true" />
          Lock Console
        </button>
      </header>

      <main className="flex-1 p-4 sm:p-6 lg:p-8 max-w-[1360px] w-full mx-auto space-y-6">
        {/* Action Bar */}
        <div className="bg-white border border-slate-200 rounded-lg p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
          <div>
            <h2 className="text-base font-semibold text-slate-900">Developer Traffic & IP Recorder</h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Private server telemetry recording visitor IPs, page views, API calls, latency, and HTTP errors.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={handleToggleRecording}
              disabled={isToggling}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md border transition-colors ${
                report?.recordingEnabled
                  ? 'text-emerald-800 bg-emerald-50 border-emerald-200 hover:bg-emerald-100'
                  : 'text-amber-800 bg-amber-50 border-amber-200 hover:bg-amber-100'
              }`}
            >
              {report?.recordingEnabled ? (
                <>
                  <Pause className="w-3.5 h-3.5" aria-hidden="true" />
                  Recording Active (Pause)
                </>
              ) : (
                <>
                  <Play className="w-3.5 h-3.5" aria-hidden="true" />
                  Recording Paused (Resume)
                </>
              )}
            </button>

            <button
              type="button"
              onClick={fetchTrafficReport}
              disabled={isRefreshing}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 border border-slate-200 rounded-md hover:bg-slate-50 disabled:opacity-60 transition-colors"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${isRefreshing ? 'animate-spin' : ''}`} aria-hidden="true" />
              Refresh
            </button>

            <button
              type="button"
              onClick={handleExportCsv}
              disabled={isExporting}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 border border-slate-200 rounded-md hover:bg-slate-50 disabled:opacity-60 transition-colors"
            >
              <Download className="w-3.5 h-3.5" aria-hidden="true" />
              {isExporting ? 'Exporting...' : 'Export Traffic CSV'}
            </button>

            {confirmClear ? (
              <div className="inline-flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={handleClearLogs}
                  disabled={isClearing}
                  className="px-3 py-1.5 text-xs font-medium text-white bg-red-600 hover:bg-red-700 rounded-md transition-colors disabled:opacity-60"
                >
                  {isClearing ? 'Clearing...' : 'Confirm Clear'}
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmClear(false)}
                  className="px-2.5 py-1.5 text-xs font-medium text-slate-600 hover:text-slate-900"
                >
                  Cancel
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => setConfirmClear(true)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-red-700 border border-red-200 rounded-md hover:bg-red-50 transition-colors"
              >
                <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                Clear Logs
              </button>
            )}
          </div>
        </div>

        {error && (
          <div role="alert" className="bg-red-50 border border-red-200 text-red-800 text-xs px-4 py-2.5 rounded-md">
            {error}
          </div>
        )}

        {!report?.recordingEnabled && (
          <div className="bg-amber-50 border border-amber-200 text-amber-900 text-xs px-4 py-3 rounded-md">
            Backend traffic recording is currently paused. New incoming requests are not being logged until you resume recording.
          </div>
        )}

        {/* 4-Column KPI Strip */}
        <section aria-label="Backend Traffic Metrics" className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
          <div className="bg-white border border-slate-200 rounded-lg p-5">
            <div className="text-xs font-medium text-slate-500">Total Recorded Requests</div>
            <div className="mt-2 text-2xl font-semibold font-mono tabular-nums text-slate-900">
              {(summary?.totalRequests ?? 0).toLocaleString()}
            </div>
            <div className="mt-1.5 text-xs text-slate-500 font-mono tabular-nums">
              {(summary?.requests24h ?? 0).toLocaleString()} in last 24h
            </div>
          </div>

          <div className="bg-white border border-slate-200 rounded-lg p-5">
            <div className="text-xs font-medium text-slate-500">24h Traffic Mix</div>
            <div className="mt-2 text-2xl font-semibold font-mono tabular-nums text-slate-900">
              {(summary?.pageViews24h ?? 0).toLocaleString()} pages
            </div>
            <div className="mt-1.5 text-xs text-slate-500 font-mono tabular-nums">
              {(summary?.apiCalls24h ?? 0).toLocaleString()} API & CSV calls
            </div>
          </div>

          <div className="bg-white border border-slate-200 rounded-lg p-5">
            <div className="text-xs font-medium text-slate-500">Unique Visitors & IPs</div>
            <div className="mt-2 text-2xl font-semibold font-mono tabular-nums text-slate-900">
              {(summary?.uniqueVisitors24h ?? 0).toLocaleString()}
            </div>
            <div className="mt-1.5 text-xs text-slate-500 font-mono tabular-nums">
              {topIps.length} active IPs · {(summary?.totalUniqueVisitors ?? 0).toLocaleString()} all-time
            </div>
          </div>

          <div className="bg-white border border-slate-200 rounded-lg p-5">
            <div className="text-xs font-medium text-slate-500">Avg / P95 Latency & Errors</div>
            <div className="mt-2 text-2xl font-semibold font-mono tabular-nums text-slate-900">
              {summary?.avgLatencyMs ?? 0}ms
            </div>
            <div className="mt-1.5 text-xs text-slate-500 font-mono tabular-nums">
              p95 {summary?.p95LatencyMs ?? 0}ms · {summary?.errorRatePct ?? 0}% error rate
            </div>
          </div>
        </section>

        {/* Daily Trend & Breakdowns */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
          <section className="lg:col-span-7 bg-white border border-slate-200 rounded-lg p-6">
            <div className="pb-4 border-b border-slate-100">
              <h3 className="text-sm font-semibold text-slate-900">14-Day Request Volume (UTC)</h3>
              <p className="text-xs text-slate-500 mt-0.5">
                Daily recorded requests and unique visitors retained across server restarts
              </p>
            </div>
            <div className="mt-5 space-y-2.5">
              {dailySeries.map((day) => {
                const barWidth = day.requests > 0 ? Math.max(4, Math.round((day.requests / maxDailyRequests) * 100)) : 0;
                return (
                  <div key={day.date} className="grid grid-cols-12 items-center gap-3 text-xs">
                    <div className="col-span-3 sm:col-span-2 font-mono tabular-nums text-slate-600">
                      {day.date.slice(5)}
                    </div>
                    <div className="col-span-5 sm:col-span-6 h-2.5 bg-slate-100 rounded-sm overflow-hidden">
                      {barWidth > 0 && (
                        <div
                          className="h-full bg-slate-900 transition-all duration-200"
                          style={{ width: `${barWidth}%` }}
                        />
                      )}
                    </div>
                    <div className="col-span-4 text-right font-mono tabular-nums text-slate-600 whitespace-nowrap">
                      {day.requests} req · {day.uniqueVisitors} vis
                    </div>
                  </div>
                );
              })}
            </div>
          </section>

          <section className="lg:col-span-5 bg-white border border-slate-200 rounded-lg p-6 space-y-6">
            <div>
              <h3 className="text-sm font-semibold text-slate-900">Client Types</h3>
              <div className="mt-3 space-y-2.5">
                {(report?.clientBreakdown ?? []).map((item) => (
                  <div key={item.label} className="space-y-1">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-medium text-slate-700">{item.label}</span>
                      <span className="font-mono tabular-nums text-slate-500">
                        {item.count} ({item.sharePct}%)
                      </span>
                    </div>
                    <div className="h-2 bg-slate-100 rounded-sm overflow-hidden">
                      <div
                        className="h-full bg-orange-600"
                        style={{ width: `${item.count > 0 ? Math.max(3, item.sharePct) : 0}%` }}
                      />
                    </div>
                  </div>
                ))}
              </div>
            </div>

            <div className="pt-4 border-t border-slate-100">
              <h3 className="text-sm font-semibold text-slate-900">HTTP Status Distribution</h3>
              <div className="mt-3 space-y-2.5">
                {(report?.statusBreakdown ?? []).map((item) => (
                  <div key={item.label} className="space-y-1">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-medium text-slate-700">{item.label}</span>
                      <span className="font-mono tabular-nums text-slate-500">
                        {item.count} ({item.sharePct}%)
                      </span>
                    </div>
                    <div className="h-2 bg-slate-100 rounded-sm overflow-hidden">
                      <div
                        className={`h-full ${
                          item.label.startsWith('2xx')
                            ? 'bg-emerald-600'
                            : item.label.startsWith('4xx') || item.label.startsWith('5xx')
                              ? 'bg-red-600'
                              : 'bg-slate-600'
                        }`}
                        style={{ width: `${item.count > 0 ? Math.max(3, item.sharePct) : 0}%` }}
                      />
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </section>
        </div>

        {/* Top Client IPs & Top Endpoints */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          <section className="lg:col-span-5 bg-white border border-slate-200 rounded-lg overflow-hidden">
            <div className="p-5 border-b border-slate-100">
              <h3 className="text-sm font-semibold text-slate-900">Top Client IP Addresses</h3>
              <p className="text-xs text-slate-500 mt-0.5">
                Extracted from Cloudflare / proxy headers for developer diagnostics
              </p>
            </div>
            {topIps.length === 0 ? (
              <div className="p-8 text-center text-xs text-slate-500">
                No visitor IP addresses recorded yet.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-slate-200 bg-slate-50/70 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                      <th className="py-2.5 px-4">IP Address</th>
                      <th className="py-2.5 px-4">Client</th>
                      <th className="py-2.5 px-4 text-right">Hits</th>
                      <th className="py-2.5 px-4 text-right">Errors</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 text-xs">
                    {topIps.map((item) => (
                      <tr key={item.ipAddress} className="hover:bg-slate-50/70">
                        <td className="py-2.5 px-4 font-mono font-medium text-slate-900">{item.ipAddress}</td>
                        <td className="py-2.5 px-4 text-slate-600 whitespace-nowrap">{item.lastClientType}</td>
                        <td className="py-2.5 px-4 text-right font-mono tabular-nums font-medium text-slate-900">
                          {item.hits.toLocaleString()}
                        </td>
                        <td className="py-2.5 px-4 text-right font-mono tabular-nums text-slate-600">
                          {item.errorCount > 0 ? (
                            <span className="text-red-700 font-semibold">{item.errorCount}</span>
                          ) : (
                            '0'
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>

          <section className="lg:col-span-7 bg-white border border-slate-200 rounded-lg overflow-hidden">
            <div className="p-5 border-b border-slate-100">
              <h3 className="text-sm font-semibold text-slate-900">Top Endpoints & Routes</h3>
              <p className="text-xs text-slate-500 mt-0.5">
                Most frequently accessed routes ordered by total backend hit count
              </p>
            </div>
            {topEndpoints.length === 0 ? (
              <div className="p-8 text-center text-xs text-slate-500">
                No endpoint traffic recorded yet.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-slate-200 bg-slate-50/70 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                      <th className="py-2.5 px-4">Method</th>
                      <th className="py-2.5 px-4">Path</th>
                      <th className="py-2.5 px-4">Type</th>
                      <th className="py-2.5 px-4 text-right">Hits</th>
                      <th className="py-2.5 px-4 text-right">Errors</th>
                      <th className="py-2.5 px-4 text-right">Avg Latency</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 text-xs">
                    {topEndpoints.map((ep) => (
                      <tr key={ep.key} className="hover:bg-slate-50/70">
                        <td className="py-2.5 px-4 font-mono font-semibold text-slate-800">{ep.method}</td>
                        <td className="py-2.5 px-4 font-mono text-slate-900">{ep.path}</td>
                        <td className="py-2.5 px-4 text-slate-600">
                          {ep.category === 'api'
                            ? 'API'
                            : ep.category === 'export'
                              ? 'Export'
                              : ep.category === 'health'
                                ? 'Health'
                                : 'Page'}
                        </td>
                        <td className="py-2.5 px-4 text-right font-mono tabular-nums font-medium text-slate-900">
                          {ep.count.toLocaleString()}
                        </td>
                        <td className="py-2.5 px-4 text-right font-mono tabular-nums text-slate-600">
                          {ep.errorCount > 0 ? <span className="text-red-700 font-semibold">{ep.errorCount}</span> : '0'}
                        </td>
                        <td className="py-2.5 px-4 text-right font-mono tabular-nums text-slate-600">
                          {ep.avgDurationMs}ms
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </div>

        {/* Recent Requests Log */}
        <section className="bg-white border border-slate-200 rounded-lg overflow-hidden">
          <div className="p-5 border-b border-slate-100 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
            <div>
              <h3 className="text-sm font-semibold text-slate-900">Recent Backend Requests</h3>
              <p className="text-xs text-slate-500 mt-0.5">
                Live developer request stream including resolved visitor IP addresses
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2.5">
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" aria-hidden="true" />
                <input
                  type="search"
                  aria-label="Filter requests by IP, path, or referrer"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Filter IP, path, referrer..."
                  className="pl-8 pr-3 py-1.5 text-xs border border-slate-200 rounded-md bg-white text-slate-900 focus:outline-none focus:ring-2 focus:ring-slate-900/15"
                />
              </div>

              <select
                aria-label="Filter by route category"
                value={categoryFilter}
                onChange={(e) => setCategoryFilter(e.target.value as 'all' | TrafficCategory)}
                className="px-2.5 py-1.5 text-xs border border-slate-200 rounded-md bg-white text-slate-700 focus:outline-none focus:ring-2 focus:ring-slate-900/15"
              >
                <option value="all">All Categories</option>
                <option value="page">Page Views</option>
                <option value="api">API Calls</option>
                <option value="export">CSV Exports</option>
                <option value="health">Health Checks</option>
              </select>

              <select
                aria-label="Filter by HTTP status group"
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value as 'all' | '2xx' | '3xx' | '4xx' | '5xx')}
                className="px-2.5 py-1.5 text-xs border border-slate-200 rounded-md bg-white text-slate-700 focus:outline-none focus:ring-2 focus:ring-slate-900/15"
              >
                <option value="all">All Statuses</option>
                <option value="2xx">2xx Success</option>
                <option value="3xx">3xx Redirect</option>
                <option value="4xx">4xx Client Error</option>
                <option value="5xx">5xx Server Error</option>
              </select>
            </div>
          </div>

          {recentEvents.length === 0 ? (
            <div className="p-8 text-center text-xs text-slate-500">
              No matching traffic records found.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50/70 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                    <th className="py-2.5 px-4">Time</th>
                    <th className="py-2.5 px-4">IP Address</th>
                    <th className="py-2.5 px-4">Method</th>
                    <th className="py-2.5 px-4">Path</th>
                    <th className="py-2.5 px-4">Status</th>
                    <th className="py-2.5 px-4 text-right">Latency</th>
                    <th className="py-2.5 px-4">Client</th>
                    <th className="py-2.5 px-4">Referrer</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-xs">
                  {recentEvents.map((ev) => (
                    <tr key={ev.id} className="hover:bg-slate-50/70">
                      <td className="py-2.5 px-4 font-mono tabular-nums text-slate-500 whitespace-nowrap">
                        {new Date(ev.timestamp).toLocaleTimeString([], {
                          hour: '2-digit',
                          minute: '2-digit',
                          second: '2-digit',
                        })}
                      </td>
                      <td className="py-2.5 px-4 font-mono font-medium text-slate-900 whitespace-nowrap">
                        {ev.ipAddress || 'unknown'}
                      </td>
                      <td className="py-2.5 px-4 font-mono font-semibold text-slate-800">{ev.method}</td>
                      <td className="py-2.5 px-4 font-mono text-slate-900 max-w-[260px] truncate" title={ev.path}>
                        {ev.path}
                      </td>
                      <td className="py-2.5 px-4 font-mono tabular-nums">
                        <span
                          className={
                            ev.statusCode >= 400
                              ? 'text-red-700 font-semibold'
                              : ev.statusCode >= 300
                                ? 'text-amber-700 font-semibold'
                                : 'text-emerald-700 font-semibold'
                          }
                        >
                          {ev.statusCode}
                        </span>
                      </td>
                      <td className="py-2.5 px-4 text-right font-mono tabular-nums text-slate-600 whitespace-nowrap">
                        {ev.durationMs}ms
                      </td>
                      <td className="py-2.5 px-4 text-slate-600 whitespace-nowrap">{ev.clientType}</td>
                      <td className="py-2.5 px-4 text-slate-500 max-w-[160px] truncate" title={ev.referrer}>
                        {ev.referrer}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      </main>
    </div>
  );
}
