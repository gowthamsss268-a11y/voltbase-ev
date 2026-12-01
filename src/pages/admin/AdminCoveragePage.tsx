import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Globe,
  AlertTriangle,
  CheckCircle2,
  MapPin,
  CopyCheck,
  RefreshCw,
  ExternalLink,
  XCircle,
} from 'lucide-react';
import { adminService } from '@/src/services/admin.service';
import { Button } from '@/src/components/common/Button';
import { ErrorState, Skeleton } from '@/src/components/common/Feedback';
import { useToast } from '@/src/contexts/ToastContext';
import { formatTimestamp, getSourceLabel } from '@/src/utils/format';

type CoverageTab = 'regions' | 'sources' | 'quarantine' | 'duplicates';

export function AdminCoveragePage() {
  const queryClient = useQueryClient();
  const { showToast } = useToast();
  const [activeTab, setActiveTab] = useState<CoverageTab>('regions');
  const [regionTypeFilter, setRegionTypeFilter] = useState<'all' | 'state' | 'ut'>('all');
  const [regionQuery, setRegionQuery] = useState('');
  const [coordEdits, setCoordEdits] = useState<Record<string, { lat: string; lng: string }>>({});

  const coverageQuery = useQuery({
    queryKey: ['admin-coverage'],
    queryFn: () => adminService.getCoverage(),
  });

  const quarantineQuery = useQuery({
    queryKey: ['admin-quarantine'],
    queryFn: () => adminService.getQuarantine('pending', 1, 50),
    enabled: activeTab === 'quarantine',
  });

  const duplicatesQuery = useQuery({
    queryKey: ['admin-duplicates'],
    queryFn: () => adminService.getDuplicates('pending', 40),
    enabled: activeTab === 'duplicates',
  });

  const syncBeeMutation = useMutation({
    mutationFn: () => adminService.syncDataSource('bee_ev_yatra', false),
    onSuccess: (res) => {
      queryClient.invalidateQueries({ queryKey: ['admin-coverage'] });
      queryClient.invalidateQueries({ queryKey: ['admin-quarantine'] });
      queryClient.invalidateQueries({ queryKey: ['admin-duplicates'] });
      showToast({
        title: res.ok ? 'BEE dataset synchronized' : 'Sync warning',
        description: res.summary || `${res.upserted ?? 0} stations synced.`,
        variant: res.ok ? 'success' : 'error',
      });
    },
    onError: (err) => {
      showToast({
        title: 'Sync failed',
        description: err instanceof Error ? err.message : 'Unable to sync BEE dataset.',
        variant: 'error',
      });
    },
  });

  const resolveQuarantineMutation = useMutation({
    mutationFn: ({
      id,
      action,
      lat,
      lng,
    }: {
      id: string;
      action: 'promote' | 'dismiss';
      lat?: number;
      lng?: number;
    }) => adminService.resolveQuarantine(id, { action, lat, lng }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['admin-quarantine'] });
      queryClient.invalidateQueries({ queryKey: ['admin-coverage'] });
      showToast({ title: 'Quarantine record updated', variant: 'success' });
    },
    onError: (err) => {
      showToast({
        title: 'Failed to update quarantine item',
        description: err instanceof Error ? err.message : 'Check coordinates.',
        variant: 'error',
      });
    },
  });

  const resolveDuplicateMutation = useMutation({
    mutationFn: ({
      id,
      decision,
    }: {
      id: string;
      decision: 'keep_both' | 'archive_b' | 'dismiss';
    }) => adminService.resolveDuplicate(id, decision),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['admin-duplicates'] });
      queryClient.invalidateQueries({ queryKey: ['admin-coverage'] });
      showToast({ title: 'Duplicate candidate resolved', variant: 'success' });
    },
    onError: (err) => {
      showToast({
        title: 'Failed to resolve duplicate',
        description: err instanceof Error ? err.message : 'Please try again.',
        variant: 'error',
      });
    },
  });

  const data = coverageQuery.data;

  const filteredRegions = useMemo(() => {
    if (!data) return [];
    const list =
      regionTypeFilter === 'state'
        ? data.byState
        : regionTypeFilter === 'ut'
        ? data.byUnionTerritory
        : [...data.byState, ...data.byUnionTerritory];

    const q = regionQuery.trim().toLowerCase();
    return q
      ? list.filter(
          (r) =>
            r.name.toLowerCase().includes(q) ||
            r.iso.toLowerCase().includes(q) ||
            r.code.toLowerCase().includes(q)
        )
      : list;
  }, [data, regionTypeFilter, regionQuery]);

  if (coverageQuery.isLoading) {
    return (
      <div className="space-y-6">
        <Skeleton className="h-8 w-64" />
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <Skeleton className="h-28 rounded-xl" />
          <Skeleton className="h-28 rounded-xl" />
          <Skeleton className="h-28 rounded-xl" />
          <Skeleton className="h-28 rounded-xl" />
        </div>
        <Skeleton className="h-96 rounded-2xl" />
      </div>
    );
  }

  if (coverageQuery.isError || !data) {
    return (
      <ErrorState
        message="Unable to load national India coverage report."
        onRetry={() => coverageQuery.refetch()}
      />
    );
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl sm:text-3xl font-bold text-[#0B1220]">
            India Coverage & Data Quality
          </h1>
          <p className="mt-1 text-sm text-[#64748B]">
            Complete geographic audit across all 28 States and 8 Union Territories, coordinate quarantine, and duplicate resolution.
          </p>
        </div>
        <div className="flex items-center gap-2.5">
          <Button
            type="button"
            variant="outline"
            loading={syncBeeMutation.isPending}
            onClick={() => syncBeeMutation.mutate()}
            leftIcon={<RefreshCw className="h-4 w-4" />}
          >
            Sync BEE Oct 2025
          </Button>
          <Link
            to="/find"
            className="inline-flex items-center gap-1.5 h-10 px-4 rounded-[10px] bg-[#2563EB] text-xs font-semibold text-white hover:bg-[#1D4ED8] whitespace-nowrap"
          >
            <Globe className="h-4 w-4" />
            Open India Map
          </Link>
        </div>
      </div>

      {/* Top KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="rounded-xl border border-[#E2E8F0] bg-white p-5">
          <p className="text-xs font-medium text-[#64748B]">Map-Valid Stations / Total</p>
          <p className="mt-2 font-display text-2xl font-bold text-[#0B1220] tabular-nums">
            {data.validStations.toLocaleString('en-IN')}{' '}
            <span className="text-sm font-medium text-[#64748B]">
              / {data.totalImported.toLocaleString('en-IN')}
            </span>
          </p>
          <p className="mt-1.5 text-xs text-[#64748B] tabular-nums">
            {data.totalConnectors.toLocaleString('en-IN')} EVSE connectors indexed
          </p>
        </div>

        <div className="rounded-xl border border-[#E2E8F0] bg-white p-5">
          <p className="text-xs font-medium text-[#64748B]">States & UTs Covered</p>
          <p className="mt-2 font-display text-2xl font-bold text-[#0B1220] tabular-nums">
            {data.statesWithStations}/{data.totalStatesCount}{' '}
            <span className="text-sm font-medium text-[#64748B]">States</span> ·{' '}
            {data.utsWithStations}/{data.totalUtsCount}{' '}
            <span className="text-sm font-medium text-[#64748B]">UTs</span>
          </p>
          <p className="mt-1.5 text-xs text-[#16A34A] font-medium">
            {data.statesWithStations === 28 && data.utsWithStations === 8
              ? 'Complete 36/36 national coverage'
              : 'Gaps shown honestly below'}
          </p>
        </div>

        <div className="rounded-xl border border-[#E2E8F0] bg-white p-5">
          <p className="text-xs font-medium text-[#64748B]">Suspect Coords / Quarantine</p>
          <p className="mt-2 font-display text-2xl font-bold text-[#D97706] tabular-nums">
            {data.suspectCoords.toLocaleString('en-IN')}{' '}
            <span className="text-sm font-medium text-[#64748B]">
              ({data.quarantinePendingCount} pending)
            </span>
          </p>
          <button
            type="button"
            onClick={() => setActiveTab('quarantine')}
            className="mt-1.5 text-xs font-medium text-[#2563EB] hover:underline cursor-pointer"
          >
            Review excluded coordinates
          </button>
        </div>

        <div className="rounded-xl border border-[#E2E8F0] bg-white p-5">
          <p className="text-xs font-medium text-[#64748B]">Pending Duplicate Candidates</p>
          <p className="mt-2 font-display text-2xl font-bold text-[#0B1220] tabular-nums">
            {data.duplicateCandidatesPending.toLocaleString('en-IN')}
          </p>
          <button
            type="button"
            onClick={() => setActiveTab('duplicates')}
            className="mt-1.5 text-xs font-medium text-[#2563EB] hover:underline cursor-pointer"
          >
            Resolve proximity pairs (&lt; 80m)
          </button>
        </div>
      </div>

      {/* Last Successful Import Banner */}
      {data.lastSuccessfulImport && (
        <div className="rounded-xl border border-[#BFDBFE] bg-[#EFF6FF]/60 px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
          <div className="flex items-start gap-2.5 text-[#1E3A8A]">
            <CheckCircle2 className="h-4 w-4 text-[#2563EB] shrink-0 mt-0.5" />
            <div>
              <span className="font-semibold">
                Last Import ({getSourceLabel(data.lastSuccessfulImport.source_key)}):
              </span>{' '}
              {data.lastSuccessfulImport.error_summary}
            </div>
          </div>
          <span className="font-mono text-[#1D4ED8] whitespace-nowrap shrink-0">
            {formatTimestamp(data.lastSuccessfulImport.finished_at)}
          </span>
        </div>
      )}

      {/* Navigation Tabs */}
      <div className="border-b border-[#E2E8F0] flex gap-1 overflow-x-auto no-scrollbar">
        {[
          { id: 'regions' as const, label: 'States & Union Territories (36)' },
          { id: 'sources' as const, label: 'Sources & Top Operators' },
          {
            id: 'quarantine' as const,
            label: `Quarantine Queue (${data.quarantinePendingCount})`,
          },
          {
            id: 'duplicates' as const,
            label: `Duplicate Candidates (${data.duplicateCandidatesPending})`,
          },
        ].map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => setActiveTab(tab.id)}
            className={`px-4 py-2.5 min-h-[44px] text-xs font-semibold border-b-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              activeTab === tab.id
                ? 'border-[#2563EB] text-[#2563EB]'
                : 'border-transparent text-[#64748B] hover:text-[#111827]'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {/* TAB 1: All 28 States + 8 Union Territories */}
      {activeTab === 'regions' && (
        <div className="space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              {(['all', 'state', 'ut'] as const).map((t) => (
                <button
                  key={t}
                  type="button"
                  onClick={() => setRegionTypeFilter(t)}
                  className={`rounded-lg border px-3 py-1.5 text-xs font-medium cursor-pointer ${
                    regionTypeFilter === t
                      ? 'border-[#2563EB] bg-[#2563EB] text-white'
                      : 'border-[#E2E8F0] bg-white text-[#64748B] hover:text-[#111827]'
                  }`}
                >
                  {t === 'all'
                    ? 'All 36 Regions'
                    : t === 'state'
                    ? '28 States'
                    : '8 Union Territories'}
                </button>
              ))}
            </div>
            <input
              type="text"
              value={regionQuery}
              onChange={(e) => setRegionQuery(e.target.value)}
              placeholder="Filter state or ISO code…"
              className="h-9 w-full sm:w-64 rounded-lg border border-[#E2E8F0] bg-white px-3 text-xs text-[#111827] focus:border-[#2563EB] focus:outline-none"
            />
          </div>

          {/* Mobile & Tablet Region Cards (<= 1023px) */}
          <div className="lg:hidden space-y-2.5">
            {filteredRegions.map((r) => (
              <div
                key={r.code}
                className={`rounded-2xl border border-[#E2E8F0] bg-white p-4 space-y-2 ${
                  r.valid_stations === 0 ? 'bg-amber-50/40' : ''
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <p className="font-semibold text-sm text-[#111827]">{r.name}</p>
                    <p className="text-[11px] font-mono text-[#64748B]">
                      {r.region_type === 'ut' ? 'UT' : 'State'} · {r.iso}
                    </p>
                  </div>
                  <Link
                    to={`/find?state=${encodeURIComponent(r.name)}`}
                    className="min-h-[38px] px-3 rounded-xl bg-[#EFF6FF] text-xs font-semibold text-[#2563EB] inline-flex items-center gap-1"
                  >
                    Map
                    <ExternalLink className="h-3 w-3" />
                  </Link>
                </div>
                <div className="grid grid-cols-3 gap-2 pt-2 border-t border-[#F1F5F9] text-xs tabular-nums">
                  <div>
                    <p className="text-[11px] text-[#64748B]">Valid</p>
                    <p className="font-mono font-semibold text-[#111827]">
                      {r.valid_stations.toLocaleString('en-IN')}
                    </p>
                  </div>
                  <div>
                    <p className="text-[11px] text-[#64748B]">DC / AC</p>
                    <p className="font-mono text-[#111827]">
                      {r.dc_stations} / {r.ac_stations}
                    </p>
                  </div>
                  <div>
                    <p className="text-[11px] text-[#64748B]">Districts</p>
                    <p className="font-mono text-[#111827]">{r.districts_covered}</p>
                  </div>
                </div>
              </div>
            ))}
          </div>

          <div className="hidden lg:block rounded-2xl border border-[#E2E8F0] bg-white overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="bg-[#F8FAFC] border-b border-[#E2E8F0]">
                  <tr className="text-left text-xs font-medium text-[#64748B]">
                    <th className="px-4 py-3">State / Union Territory</th>
                    <th className="px-4 py-3">Type</th>
                    <th className="px-4 py-3">ISO</th>
                    <th className="px-4 py-3 text-right">Valid Stations</th>
                    <th className="px-4 py-3 text-right">Suspect</th>
                    <th className="px-4 py-3 text-right">DC Fast</th>
                    <th className="px-4 py-3 text-right">AC</th>
                    <th className="px-4 py-3 text-right">Districts</th>
                    <th className="px-4 py-3 text-right">Bookable</th>
                    <th className="px-4 py-3 text-right">Map</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#F1F5F9]">
                  {filteredRegions.map((r) => (
                    <tr
                      key={r.code}
                      className={`h-11 hover:bg-[#F8FAFC] ${
                        r.valid_stations === 0 ? 'bg-amber-50/40' : ''
                      }`}
                    >
                      <td className="px-4 font-medium text-[#111827]">{r.name}</td>
                      <td className="px-4 text-xs uppercase text-[#64748B]">
                        {r.region_type === 'ut' ? 'UT' : 'State'}
                      </td>
                      <td className="px-4 font-mono text-xs text-[#64748B]">{r.iso}</td>
                      <td className="px-4 text-right font-mono tabular-nums font-semibold text-[#111827]">
                        {r.valid_stations === 0 ? (
                          <span className="text-[#D97706]">0 (Empty)</span>
                        ) : (
                          r.valid_stations.toLocaleString('en-IN')
                        )}
                      </td>
                      <td className="px-4 text-right font-mono tabular-nums text-xs text-[#D97706]">
                        {r.suspect_coords > 0 ? r.suspect_coords : '—'}
                      </td>
                      <td className="px-4 text-right font-mono tabular-nums text-xs text-[#111827]">
                        {r.dc_stations.toLocaleString('en-IN')}
                      </td>
                      <td className="px-4 text-right font-mono tabular-nums text-xs text-[#64748B]">
                        {r.ac_stations.toLocaleString('en-IN')}
                      </td>
                      <td className="px-4 text-right font-mono tabular-nums text-xs text-[#64748B]">
                        {r.districts_covered}
                      </td>
                      <td className="px-4 text-right font-mono tabular-nums text-xs text-[#2563EB] font-medium">
                        {r.bookable_stations > 0 ? r.bookable_stations : '—'}
                      </td>
                      <td className="px-4 text-right">
                        <Link
                          to={`/find?state=${encodeURIComponent(r.name)}`}
                          className="inline-flex items-center gap-1 text-xs font-medium text-[#2563EB] hover:underline"
                        >
                          View
                          <ExternalLink className="h-3 w-3" />
                        </Link>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* TAB 2: Sources & Top Operators */}
      {activeTab === 'sources' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <div className="lg:col-span-5 rounded-2xl border border-[#E2E8F0] bg-white p-6 space-y-4">
            <h2 className="text-base font-semibold text-[#111827]">Station Provenance Breakdown</h2>
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-[#E2E8F0] text-left text-xs text-[#64748B]">
                  <th className="pb-2">Source</th>
                  <th className="pb-2 text-right">Valid</th>
                  <th className="pb-2 text-right">Suspect</th>
                  <th className="pb-2 text-right">Source Date</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#F1F5F9]">
                {data.bySource.map((s) => (
                  <tr key={s.source} className="h-11">
                    <td className="font-medium text-[#111827] text-xs">
                      {getSourceLabel(s.source)}
                    </td>
                    <td className="text-right font-mono tabular-nums text-xs">
                      {s.valid_stations.toLocaleString('en-IN')}
                    </td>
                    <td className="text-right font-mono tabular-nums text-xs text-[#D97706]">
                      {s.suspect_coords}
                    </td>
                    <td className="text-right font-mono text-xs text-[#64748B]">
                      {s.latest_source_date || '—'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="lg:col-span-7 rounded-2xl border border-[#E2E8F0] bg-white p-6 space-y-4">
            <h2 className="text-base font-semibold text-[#111827]">Top Operators Across India</h2>
            <div className="overflow-x-auto max-h-[480px]">
              <table className="w-full text-sm">
                <thead className="border-b border-[#E2E8F0] text-left text-xs text-[#64748B]">
                  <tr>
                    <th className="pb-2">Operator</th>
                    <th className="pb-2">Ownership</th>
                    <th className="pb-2 text-right">Stations</th>
                    <th className="pb-2 text-right">DC Fast</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#F1F5F9]">
                  {data.byOperator.map((op) => (
                    <tr key={op.operator_name} className="h-10">
                      <td className="font-medium text-[#111827] text-xs">{op.operator_name}</td>
                      <td className="text-xs uppercase text-[#64748B]">{op.ownership || '—'}</td>
                      <td className="text-right font-mono tabular-nums text-xs font-semibold">
                        {op.stations.toLocaleString('en-IN')}
                      </td>
                      <td className="text-right font-mono tabular-nums text-xs text-[#64748B]">
                        {op.dc_stations.toLocaleString('en-IN')}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* TAB 3: Quarantine Queue */}
      {activeTab === 'quarantine' && (
        <div className="space-y-4">
          <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-xs text-[#92400E] flex items-start gap-2.5">
            <AlertTriangle className="h-4 w-4 text-[#D97706] shrink-0 mt-0.5" />
            <div>
              Records with invalid coordinates, Excel overflow errors (e.g.{' '}
              <code>###########</code>), or copy-paste coordinate mistakes (e.g.{' '}
              <code>lat === lng</code> or coordinates outside India bounds) are excluded from map pins and held here for admin verification.
            </div>
          </div>

          {quarantineQuery.isLoading ? (
            <Skeleton className="h-64 rounded-2xl" />
          ) : (quarantineQuery.data?.items.length ?? 0) === 0 ? (
            <div className="rounded-2xl border border-[#E2E8F0] bg-white p-10 text-center text-sm text-[#64748B]">
              No pending records in quarantine.
            </div>
          ) : (
            <div className="rounded-2xl border border-[#E2E8F0] bg-white overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead className="bg-[#F8FAFC] border-b border-[#E2E8F0]">
                    <tr className="text-left text-xs font-medium text-[#64748B]">
                      <th className="px-4 py-3">Record / Location</th>
                      <th className="px-4 py-3">Reason</th>
                      <th className="px-4 py-3">Raw Coords</th>
                      <th className="px-4 py-3">Fix Coordinates (Lat, Lng)</th>
                      <th className="px-4 py-3 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#F1F5F9]">
                    {quarantineQuery.data?.items.map((item) => {
                      const edit = coordEdits[item.id] ?? {
                        lat: item.raw_lat,
                        lng: item.raw_lng,
                      };
                      return (
                        <tr key={item.id} className="align-top">
                          <td className="px-4 py-3">
                            <p className="font-semibold text-[#111827] text-xs">{item.raw_name}</p>
                            <p className="text-xs text-[#64748B]">
                              {[item.raw_city, item.raw_state].filter(Boolean).join(', ') || '—'}
                            </p>
                          </td>
                          <td className="px-4 py-3 text-xs text-[#D97706] max-w-xs">
                            {item.reason}
                          </td>
                          <td className="px-4 py-3 font-mono text-xs text-[#64748B]">
                            {item.raw_lat}, {item.raw_lng}
                          </td>
                          <td className="px-4 py-3">
                            <div className="flex items-center gap-1.5">
                              <input
                                type="text"
                                value={edit.lat}
                                onChange={(e) =>
                                  setCoordEdits((prev) => ({
                                    ...prev,
                                    [item.id]: { ...edit, lat: e.target.value },
                                  }))
                                }
                                placeholder="Lat"
                                className="w-24 h-8 rounded border border-[#E2E8F0] px-2 font-mono text-xs"
                              />
                              <input
                                type="text"
                                value={edit.lng}
                                onChange={(e) =>
                                  setCoordEdits((prev) => ({
                                    ...prev,
                                    [item.id]: { ...edit, lng: e.target.value },
                                  }))
                                }
                                placeholder="Lng"
                                className="w-24 h-8 rounded border border-[#E2E8F0] px-2 font-mono text-xs"
                              />
                            </div>
                          </td>
                          <td className="px-4 py-3 text-right whitespace-nowrap space-x-1.5">
                            <button
                              type="button"
                              onClick={() =>
                                resolveQuarantineMutation.mutate({
                                  id: item.id,
                                  action: 'promote',
                                  lat: Number(edit.lat),
                                  lng: Number(edit.lng),
                                })
                              }
                              className="inline-flex items-center gap-1 rounded-lg bg-[#2563EB] px-2.5 py-1.5 text-xs font-medium text-white hover:bg-[#1D4ED8] cursor-pointer"
                            >
                              <MapPin className="h-3 w-3" />
                              Promote
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                resolveQuarantineMutation.mutate({
                                  id: item.id,
                                  action: 'dismiss',
                                })
                              }
                              className="inline-flex items-center gap-1 rounded-lg border border-[#E2E8F0] bg-white px-2.5 py-1.5 text-xs font-medium text-[#64748B] hover:text-[#DC2626] cursor-pointer"
                            >
                              <XCircle className="h-3 w-3" />
                              Dismiss
                            </button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      )}

      {/* TAB 4: Duplicate Candidates */}
      {activeTab === 'duplicates' && (
        <div className="space-y-4">
          <div className="rounded-xl border border-[#E2E8F0] bg-white p-4 text-xs text-[#64748B] flex items-start gap-2.5">
            <CopyCheck className="h-4 w-4 text-[#2563EB] shrink-0 mt-0.5" />
            <div>
              Stations located within 80 meters of each other are flagged for review and{' '}
              <strong className="text-[#111827]">never auto-merged</strong>. Co-located multi-operator bays should be kept separate; identical duplicate entries can have Record B archived.
            </div>
          </div>

          {duplicatesQuery.isLoading ? (
            <Skeleton className="h-64 rounded-2xl" />
          ) : (duplicatesQuery.data?.items.length ?? 0) === 0 ? (
            <div className="rounded-2xl border border-[#E2E8F0] bg-white p-10 text-center text-sm text-[#64748B]">
              No pending proximity duplicate candidates.
            </div>
          ) : (
            <div className="space-y-3">
              {duplicatesQuery.data?.items.map((dup) => (
                <div
                  key={dup.id}
                  className="rounded-xl border border-[#E2E8F0] bg-white p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-4"
                >
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4 flex-1 text-xs">
                    <div className="rounded-lg bg-[#F8FAFC] p-3 border border-[#F1F5F9]">
                      <p className="text-[11px] font-semibold text-[#2563EB]">
                        Station A · {dup.station_a_operator}
                      </p>
                      <p className="font-semibold text-[#111827] mt-0.5">{dup.station_a_name}</p>
                      <p className="text-[#64748B] mt-0.5">
                        {dup.station_a_city}, {dup.station_a_state} · {dup.station_a_lat.toFixed(5)},{' '}
                        {dup.station_a_lng.toFixed(5)}
                      </p>
                    </div>
                    <div className="rounded-lg bg-[#F8FAFC] p-3 border border-[#F1F5F9]">
                      <p className="text-[11px] font-semibold text-[#64748B]">
                        Station B · {dup.station_b_operator}
                      </p>
                      <p className="font-semibold text-[#111827] mt-0.5">{dup.station_b_name}</p>
                      <p className="text-[#64748B] mt-0.5">
                        {dup.station_b_city}, {dup.station_b_state} · {dup.station_b_lat.toFixed(5)},{' '}
                        {dup.station_b_lng.toFixed(5)}
                      </p>
                    </div>
                  </div>

                  <div className="flex flex-col sm:flex-row lg:flex-col items-start sm:items-center lg:items-end gap-2 shrink-0">
                    <span className="text-xs font-medium text-[#D97706]">
                      {dup.distance_meters}m apart · {dup.match_reason}
                    </span>
                    <div className="flex items-center gap-2">
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        onClick={() =>
                          resolveDuplicateMutation.mutate({
                            id: dup.id,
                            decision: 'keep_both',
                          })
                        }
                      >
                        Keep Both
                      </Button>
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        onClick={() =>
                          resolveDuplicateMutation.mutate({
                            id: dup.id,
                            decision: 'archive_b',
                          })
                        }
                      >
                        Archive B
                      </Button>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
