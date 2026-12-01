import { useState, type ChangeEvent } from 'react';
import { Link } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { RefreshCw, Upload, AlertCircle, CheckCircle2, FileSpreadsheet } from 'lucide-react';
import { adminService } from '@/src/services/admin.service';
import { stationService } from '@/src/services/station.service';
import { Button } from '@/src/components/common/Button';
import { Modal } from '@/src/components/common/Modal';
import { ErrorState, Skeleton } from '@/src/components/common/Feedback';
import { useToast } from '@/src/contexts/ToastContext';
import { formatInr, formatTimestamp } from '@/src/utils/format';

export function AdminDataSourcesPage() {
  const queryClient = useQueryClient();
  const { showToast } = useToast();
  const [beeModalOpen, setBeeModalOpen] = useState(false);
  const [importMode, setImportMode] = useState<'json' | 'csv'>('json');
  const [sourceKey, setSourceKey] = useState<'bee_ev_yatra' | 'india_ev_odbl'>('bee_ev_yatra');
  const [csvText, setCsvText] = useState('');
  const [uploadedFileName, setUploadedFileName] = useState('');
  const [beeJson, setBeeJson] = useState(
    '[\n  {\n    "name": "BEE Public Hub — MG Road",\n    "operator_name": "Public Utility",\n    "address": "MG Road",\n    "city": "Pune",\n    "district": "Pune",\n    "state": "Maharashtra",\n    "pincode": "411001",\n    "lat": 18.5196,\n    "lng": 73.8789\n  }\n]'
  );

  const query = useQuery({
    queryKey: ['admin-data-sources'],
    queryFn: () => adminService.getDataSources(),
  });

  const syncMutation = useMutation({
    mutationFn: (providerKey: string) => adminService.syncDataSource(providerKey),
    onSuccess: (res) => {
      queryClient.invalidateQueries({ queryKey: ['admin-data-sources'] });
      queryClient.invalidateQueries({ queryKey: ['admin-import-jobs'] });
      queryClient.invalidateQueries({ queryKey: ['admin-coverage'] });
      queryClient.invalidateQueries({ queryKey: ['admin-stations'] });
      showToast({
        title: res.ok ? 'Provider synchronized' : 'Sync completed with warning',
        description:
          res.summary ||
          (res.upserted !== undefined
            ? `${res.upserted.toLocaleString('en-IN')} records synced.`
            : undefined),
        variant: 'success',
      });
    },
    onError: (err) => {
      queryClient.invalidateQueries({ queryKey: ['admin-data-sources'] });
      queryClient.invalidateQueries({ queryKey: ['admin-import-jobs'] });
      showToast({
        title: 'Synchronization failed',
        description: err instanceof Error ? err.message : 'Check provider configuration.',
        variant: 'error',
      });
    },
  });

  const importDatasetMutation = useMutation({
    mutationFn: () => {
      if (importMode === 'csv') {
        if (!csvText.trim()) {
          throw new Error('Please upload or paste a CSV dataset first.');
        }
        return adminService.importDataset({ csvText, sourceKey });
      }
      const parsed = JSON.parse(beeJson);
      if (!Array.isArray(parsed)) {
        throw new Error('JSON payload must be an array of station records.');
      }
      return adminService.importDataset({ records: parsed, sourceKey });
    },
    onSuccess: (res) => {
      queryClient.invalidateQueries({ queryKey: ['admin-data-sources'] });
      queryClient.invalidateQueries({ queryKey: ['admin-import-jobs'] });
      queryClient.invalidateQueries({ queryKey: ['admin-coverage'] });
      queryClient.invalidateQueries({ queryKey: ['admin-stations'] });
      setBeeModalOpen(false);
      showToast({
        title: 'Dataset imported',
        description: `${res.upserted.toLocaleString('en-IN')} upserted · ${res.failed} quarantined · ${res.dupesAdded ?? 0} duplicate candidates flagged.`,
        variant: 'success',
      });
    },
    onError: (err) => {
      showToast({
        title: 'Import failed',
        description: err instanceof Error ? err.message : 'Ensure valid JSON array or CSV format.',
        variant: 'error',
      });
    },
  });

  const handleFileUpload = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadedFileName(file.name);
    const reader = new FileReader();
    reader.onload = () => {
      const content = typeof reader.result === 'string' ? reader.result : '';
      if (file.name.toLowerCase().endsWith('.csv')) {
        setImportMode('csv');
        setCsvText(content);
      } else {
        setImportMode('json');
        setBeeJson(content);
      }
    };
    reader.readAsText(file);
  };

  const getSyncButtonLabel = (providerKey: string) => {
    if (providerKey === 'bee_ev_yatra') return 'Sync Full BEE Oct 2025';
    if (providerKey === 'india_ev_odbl') return 'Import ODbL Supplement';
    if (providerKey === 'supabase_backend') return 'Test & Sync Supabase';
    return 'Trigger Sync';
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl sm:text-3xl font-bold text-[#0B1220]">
            Data Sources & Ingestion
          </h1>
          <p className="mt-1 text-sm text-[#64748B]">
            Monitor provider connections, synchronization freshness, and import errors. Provider credentials stay strictly on the server.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Link
            to="/admin/coverage"
            className="inline-flex h-10 items-center rounded-[10px] border border-[#E2E8F0] bg-white px-4 text-sm font-medium text-[#111827] hover:border-[#2563EB] hover:text-[#2563EB]"
          >
            India Coverage Report
          </Link>
          <Button
            type="button"
            variant="outline"
            onClick={() => setBeeModalOpen(true)}
            leftIcon={<Upload className="h-4 w-4" />}
          >
            Import JSON / CSV Dataset
          </Button>
        </div>
      </div>

      {query.isLoading ? (
        <Skeleton className="h-64 rounded-2xl" />
      ) : query.isError ? (
        <ErrorState message="Failed to load data sources." onRetry={() => query.refetch()} />
      ) : (
        <div className="space-y-4">
          {query.data?.dataSources.map((ds) => (
            <div
              key={ds.id}
              className="rounded-2xl border border-[#E2E8F0] bg-white p-5 flex flex-col md:flex-row md:items-center justify-between gap-4"
            >
              <div className="space-y-1 max-w-2xl">
                <div className="flex flex-wrap items-center gap-2 text-xs">
                  <span className="font-semibold text-[#111827] text-base">{ds.name}</span>
                  <span aria-hidden="true">·</span>
                  <span
                    className={`font-semibold capitalize ${
                      ds.status === 'connected'
                        ? 'text-[#16A34A]'
                        : ds.status === 'error'
                        ? 'text-[#DC2626]'
                        : 'text-[#D97706]'
                    }`}
                  >
                    {ds.status}
                  </span>
                  <span aria-hidden="true">·</span>
                  <span className="font-mono text-[#64748B] tabular-nums">
                    {ds.records_count.toLocaleString('en-IN')} records
                  </span>
                </div>
                <p className="text-xs text-[#64748B]">
                  {ds.category} · {ds.freshness_note}
                </p>
                <div className="text-xs text-[#64748B] tabular-nums">
                  Last attempted: {formatTimestamp(ds.last_attempted_at)} · Last succeeded:{' '}
                  {formatTimestamp(ds.last_succeeded_at)}
                </div>
                {ds.last_error && (
                  <p className="mt-1 flex items-start gap-1.5 text-xs text-[#DC2626]">
                    <AlertCircle className="h-3.5 w-3.5 shrink-0 mt-0.5" />
                    <span>{ds.last_error}</span>
                  </p>
                )}
              </div>

              <div className="shrink-0">
                {ds.provider_key !== 'voltpath_canonical' &&
                  ds.provider_key !== 'google_places' && (
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      loading={syncMutation.isPending}
                      onClick={() => syncMutation.mutate(ds.provider_key)}
                      leftIcon={<RefreshCw className="h-3.5 w-3.5" />}
                    >
                      {getSyncButtonLabel(ds.provider_key)}
                    </Button>
                  )}
              </div>
            </div>
          ))}
        </div>
      )}

      <Modal
        open={beeModalOpen}
        onClose={() => setBeeModalOpen(false)}
        title="Import BEE / ODbL Station Dataset"
        description="Upload a .csv or .json file (up to 2,500 rows per batch) or paste records directly. Suspect coordinates are automatically quarantined."
        maxWidthClass="max-w-2xl"
      >
        <div className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-[#64748B] mb-1">
                Attribution Source
              </label>
              <select
                value={sourceKey}
                onChange={(e) => setSourceKey(e.target.value as 'bee_ev_yatra' | 'india_ev_odbl')}
                className="w-full h-10 rounded-[10px] border border-[#E2E8F0] bg-white px-3 text-sm text-[#111827]"
              >
                <option value="bee_ev_yatra">BEE / EV Yatra National Registry</option>
                <option value="india_ev_odbl">India EV Open Directory (ODbL)</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-[#64748B] mb-1">
                Input Format
              </label>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setImportMode('json')}
                  className={`h-10 rounded-[10px] border text-xs font-semibold cursor-pointer ${
                    importMode === 'json'
                      ? 'border-[#2563EB] bg-[#EFF6FF] text-[#2563EB]'
                      : 'border-[#E2E8F0] bg-white text-[#64748B]'
                  }`}
                >
                  JSON Array
                </button>
                <button
                  type="button"
                  onClick={() => setImportMode('csv')}
                  className={`h-10 rounded-[10px] border text-xs font-semibold cursor-pointer ${
                    importMode === 'csv'
                      ? 'border-[#2563EB] bg-[#EFF6FF] text-[#2563EB]'
                      : 'border-[#E2E8F0] bg-white text-[#64748B]'
                  }`}
                >
                  CSV Table
                </button>
              </div>
            </div>
          </div>

          <label className="flex items-center justify-between gap-3 rounded-xl border border-dashed border-[#CBD5E1] bg-[#F8FAFC] px-4 py-3 cursor-pointer hover:border-[#2563EB]">
            <div className="flex items-center gap-2.5 text-xs text-[#111827]">
              <FileSpreadsheet className="h-4 w-4 text-[#2563EB] shrink-0" />
              <span>
                {uploadedFileName
                  ? `Loaded file: ${uploadedFileName}`
                  : 'Choose a .csv or .json file from your computer'}
              </span>
            </div>
            <span className="text-xs font-semibold text-[#2563EB]">Browse</span>
            <input
              type="file"
              accept=".csv,.json,text/csv,application/json"
              onChange={handleFileUpload}
              className="sr-only"
            />
          </label>

          {importMode === 'json' ? (
            <textarea
              value={beeJson}
              onChange={(e) => setBeeJson(e.target.value)}
              rows={9}
              className="w-full rounded-xl border border-[#E2E8F0] p-3 font-mono text-xs text-[#111827] focus:border-[#2563EB] focus:outline-none"
            />
          ) : (
            <textarea
              value={csvText}
              onChange={(e) => setCsvText(e.target.value)}
              placeholder="name,operator_name,address,city,district,state,pincode,lat,lng,connector_type,max_power_kw"
              rows={9}
              className="w-full rounded-xl border border-[#E2E8F0] p-3 font-mono text-xs text-[#111827] focus:border-[#2563EB] focus:outline-none"
            />
          )}

          <div className="flex justify-end gap-3">
            <Button type="button" variant="outline" onClick={() => setBeeModalOpen(false)}>
              Cancel
            </Button>
            <Button
              type="button"
              loading={importDatasetMutation.isPending}
              onClick={() => importDatasetMutation.mutate()}
            >
              Run Import Job
            </Button>
          </div>
        </div>
      </Modal>
    </div>
  );
}

export function AdminImportJobsPage() {
  const queryClient = useQueryClient();
  const { showToast } = useToast();
  const query = useQuery({
    queryKey: ['admin-import-jobs'],
    queryFn: () => adminService.getImportJobs(),
  });

  const retryMutation = useMutation({
    mutationFn: (jobId: string) => adminService.retryImport(jobId),
    onSuccess: (res) => {
      queryClient.invalidateQueries({ queryKey: ['admin-import-jobs'] });
      queryClient.invalidateQueries({ queryKey: ['admin-data-sources'] });
      queryClient.invalidateQueries({ queryKey: ['admin-coverage'] });
      showToast({
        title: res.ok ? 'Import retry succeeded' : 'Retry finished with warning',
        description: res.summary || res.error,
        variant: res.ok ? 'success' : 'error',
      });
    },
    onError: (err) => {
      showToast({
        title: 'Retry failed',
        description: err instanceof Error ? err.message : 'Unable to retry import job.',
        variant: 'error',
      });
    },
  });

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-2xl sm:text-3xl font-bold text-[#0B1220]">
          Import Jobs
        </h1>
        <p className="mt-1 text-sm text-[#64748B]">
          Execution log of provider synchronization and dataset import jobs.
        </p>
      </div>

      {query.isLoading ? (
        <Skeleton className="h-56 rounded-2xl" />
      ) : (query.data?.importJobs.length ?? 0) === 0 ? (
        <div className="rounded-2xl border border-[#E2E8F0] bg-white p-10 text-center text-sm text-[#64748B]">
          No import jobs executed yet. Trigger a sync from Data Sources to log a job.
        </div>
      ) : (
        <>
          <div className="lg:hidden space-y-2.5">
            {query.data?.importJobs.map((j) => (
              <div key={j.id} className="rounded-2xl border border-[#E2E8F0] bg-white p-4 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono text-xs font-semibold text-[#111827]">{j.source_key}</span>
                  <span
                    className={`capitalize text-xs font-semibold ${
                      j.status === 'succeeded'
                        ? 'text-[#16A34A]'
                        : j.status === 'failed'
                        ? 'text-[#DC2626]'
                        : 'text-[#D97706]'
                    }`}
                  >
                    {j.status}
                  </span>
                </div>
                <p className="text-xs text-[#64748B]">{j.error_summary || 'Completed cleanly'}</p>
                <div className="flex items-center justify-between gap-2 pt-2 border-t border-[#F1F5F9] text-xs">
                  <span className="font-mono tabular-nums text-[#64748B]">
                    {j.records_upserted.toLocaleString('en-IN')} / {j.records_fetched.toLocaleString('en-IN')}
                  </span>
                  {j.status === 'failed' ? (
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      loading={retryMutation.isPending}
                      onClick={() => retryMutation.mutate(j.id)}
                    >
                      Retry
                    </Button>
                  ) : (
                    <span className="text-[#64748B] tabular-nums">{formatTimestamp(j.finished_at)}</span>
                  )}
                </div>
              </div>
            ))}
          </div>

          <div className="hidden lg:block rounded-2xl border border-[#E2E8F0] bg-white overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="bg-[#F8FAFC] border-b border-[#E2E8F0]">
                  <tr className="text-left text-xs font-medium text-[#64748B]">
                    <th className="px-4 py-3">Source</th>
                    <th className="px-4 py-3">Status</th>
                    <th className="px-4 py-3 text-right">Fetched / Upserted / Failed</th>
                    <th className="px-4 py-3">Summary</th>
                    <th className="px-4 py-3 text-right">Finished</th>
                    <th className="px-4 py-3 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#F1F5F9]">
                  {query.data?.importJobs.map((j) => (
                    <tr key={j.id} className="h-12">
                      <td className="px-4 font-mono text-xs text-[#111827]">{j.source_key}</td>
                      <td className="px-4 capitalize text-xs font-semibold">{j.status}</td>
                      <td className="px-4 text-right font-mono tabular-nums text-xs">
                        {j.records_fetched.toLocaleString('en-IN')} /{' '}
                        {j.records_upserted.toLocaleString('en-IN')} /{' '}
                        {j.records_failed.toLocaleString('en-IN')}
                      </td>
                      <td className="px-4 text-xs text-[#64748B] max-w-xs truncate">
                        {j.error_summary || 'Completed cleanly'}
                      </td>
                      <td className="px-4 text-right text-xs text-[#64748B] tabular-nums">
                        {formatTimestamp(j.finished_at)}
                      </td>
                      <td className="px-4 text-right">
                        {j.status === 'failed' && (
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            loading={retryMutation.isPending}
                            onClick={() => retryMutation.mutate(j.id)}
                          >
                            Retry
                          </Button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </>
      )}
    </div>
  );
}

export function AdminReportsPage() {
  const query = useQuery({
    queryKey: ['admin-reports'],
    queryFn: () => adminService.getReports(),
  });

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl sm:text-3xl font-bold text-[#0B1220]">
            Infrastructure Reports
          </h1>
          <p className="mt-1 text-sm text-[#64748B]">
            State coverage, operator distribution, and booking volume summary.
          </p>
        </div>
        <Link
          to="/admin/coverage"
          className="inline-flex h-10 items-center rounded-[10px] border border-[#E2E8F0] bg-white px-4 text-sm font-medium text-[#111827] hover:border-[#2563EB] hover:text-[#2563EB]"
        >
          Open Full 36 States & UTs Report
        </Link>
      </div>

      {query.isLoading ? (
        <Skeleton className="h-64 rounded-2xl" />
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <div className="rounded-2xl border border-[#E2E8F0] bg-white p-6">
            <h2 className="text-base font-semibold text-[#111827] mb-4">Coverage by State</h2>
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-[#E2E8F0] text-left text-xs text-[#64748B]">
                  <th className="pb-2">State</th>
                  <th className="pb-2 text-right">Stations</th>
                  <th className="pb-2 text-right">Bookable</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#F1F5F9]">
                {query.data?.byState.map((r) => (
                  <tr key={r.state} className="h-10">
                    <td className="font-medium text-[#111827]">{r.state}</td>
                    <td className="text-right font-mono tabular-nums">
                      {r.stations.toLocaleString('en-IN')}
                    </td>
                    <td className="text-right font-mono tabular-nums text-[#2563EB]">
                      {r.bookable.toLocaleString('en-IN')}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="rounded-2xl border border-[#E2E8F0] bg-white p-6 space-y-6">
            <div>
              <h2 className="text-base font-semibold text-[#111827] mb-4">Top Operators</h2>
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-[#E2E8F0] text-left text-xs text-[#64748B]">
                    <th className="pb-2">Operator</th>
                    <th className="pb-2 text-right">Stations</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#F1F5F9]">
                  {query.data?.byOperator.map((r) => (
                    <tr key={r.operator_name} className="h-10">
                      <td className="font-medium text-[#111827]">{r.operator_name}</td>
                      <td className="text-right font-mono tabular-nums">
                        {r.stations.toLocaleString('en-IN')}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="pt-4 border-t border-[#F1F5F9]">
              <h2 className="text-base font-semibold text-[#111827] mb-3">Bookings Summary</h2>
              {(query.data?.bookingsByStatus.length ?? 0) === 0 ? (
                <p className="text-xs text-[#64748B]">No bookings recorded yet.</p>
              ) : (
                <table className="w-full text-sm">
                  <tbody className="divide-y divide-[#F1F5F9]">
                    {query.data?.bookingsByStatus.map((b) => (
                      <tr key={b.status} className="h-10">
                        <td className="capitalize font-medium text-[#111827]">{b.status}</td>
                        <td className="text-right font-mono tabular-nums">{b.count}</td>
                        <td className="text-right font-mono tabular-nums text-[#64748B]">
                          {formatInr(b.total_estimated_inr)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export function AdminSettingsPage() {
  const configQuery = useQuery({
    queryKey: ['public-config'],
    queryFn: () => stationService.getPublicConfig(),
  });

  return (
    <div className="max-w-3xl space-y-6">
      <div>
        <h1 className="font-display text-2xl sm:text-3xl font-bold text-[#0B1220]">
          Platform Settings
        </h1>
        <p className="mt-1 text-sm text-[#64748B]">
          Runtime environment readiness check. Sensitive credentials remain strictly on the backend server.
        </p>
      </div>

      <div className="rounded-2xl border border-[#E2E8F0] bg-white divide-y divide-[#F1F5F9]">
        <div className="p-5 flex items-center justify-between">
          <div>
            <p className="text-sm font-semibold text-[#111827]">Google Maps Platform</p>
            <p className="text-xs text-[#64748B]">Maps JavaScript API & Places EV Discovery proxy</p>
          </div>
          {configQuery.data?.mapsApiKeyConfigured ? (
            <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#16A34A]">
              <CheckCircle2 className="h-4 w-4" />
              Configured
            </span>
          ) : (
            <span className="text-xs font-semibold text-[#D97706]">Missing Key</span>
          )}
        </div>

        <div className="p-5 flex items-center justify-between">
          <div>
            <p className="text-sm font-semibold text-[#111827]">Open Charge Map Sync</p>
            <p className="text-xs text-[#64748B]">Server-side OPEN_CHARGE_MAP_API_KEY status</p>
          </div>
          {configQuery.data?.providers.openChargeMap ? (
            <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#16A34A]">
              <CheckCircle2 className="h-4 w-4" />
              Configured
            </span>
          ) : (
            <span className="text-xs font-semibold text-[#64748B]">Unconfigured (Optional)</span>
          )}
        </div>

        <div className="p-5 flex items-center justify-between">
          <div>
            <p className="text-sm font-semibold text-[#111827]">Payment Gateway Mode</p>
            <p className="text-xs text-[#64748B]">Current checkout environment</p>
          </div>
          <span className="text-xs font-semibold text-[#D97706]">Test Sandbox Environment</span>
        </div>
      </div>
    </div>
  );
}
