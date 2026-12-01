import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { Plus, Search, CheckCircle2, Ban, AlertTriangle, ChevronLeft, ChevronRight, Pencil } from 'lucide-react';
import { adminService } from '@/src/services/admin.service';
import { stationService } from '@/src/services/station.service';
import { adminStationSchema } from '@/src/schemas';
import { Button } from '@/src/components/common/Button';
import { Input, Select } from '@/src/components/common/FormControls';
import { Modal } from '@/src/components/common/Modal';
import { VerificationBadge } from '@/src/components/common/StatusBadge';
import { ErrorState, Skeleton } from '@/src/components/common/Feedback';
import { useToast } from '@/src/contexts/ToastContext';
import { getSourceLabel } from '@/src/utils/format';
import type { Station } from '@/src/types';
import type { z } from 'zod';

type AdminStationForm = z.infer<typeof adminStationSchema>;
const PAGE_SIZE = 50;

export function AdminStationsPage() {
  const queryClient = useQueryClient();
  const { showToast } = useToast();
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [stateFilter, setStateFilter] = useState('');
  const [qualityFilter, setQualityFilter] = useState('');
  const [page, setPage] = useState(1);
  const [addOpen, setAddOpen] = useState(false);
  const [editStation, setEditStation] = useState<Station | null>(null);
  const [editForm, setEditForm] = useState({
    name: '',
    address: '',
    city: '',
    district: '',
    state: '',
    lat: '',
    lng: '',
    pricing_text: '',
    pricing_per_kwh_inr: '',
    pricing_verified: false,
    supports_voltpath_booking: false,
  });

  const openEditModal = (st: Station) => {
    setEditStation(st);
    setEditForm({
      name: st.name,
      address: st.address,
      city: st.city,
      district: st.district || '',
      state: st.state,
      lat: String(st.lat),
      lng: String(st.lng),
      pricing_text: st.pricing_text || '',
      pricing_per_kwh_inr: st.pricing_per_kwh_inr !== null ? String(st.pricing_per_kwh_inr) : '',
      pricing_verified: Boolean(st.pricing_verified),
      supports_voltpath_booking: Boolean(st.supports_voltpath_booking),
    });
  };

  const statesQuery = useQuery({
    queryKey: ['india-states-list'],
    queryFn: () => stationService.getStates(),
    staleTime: 1000 * 60 * 10,
  });

  const stationsQuery = useQuery({
    queryKey: ['admin-stations', search, statusFilter, stateFilter, qualityFilter, page],
    queryFn: () =>
      adminService.getStations({
        q: search || undefined,
        verificationStatus: statusFilter || undefined,
        state: stateFilter || undefined,
        locationQuality: qualityFilter || undefined,
        page,
        limit: PAGE_SIZE,
      }),
  });

  const {
    register,
    handleSubmit,
    reset,
    formState: { errors, isSubmitting },
  } = useForm<AdminStationForm>({
    resolver: zodResolver(adminStationSchema) as never,
    defaultValues: {
      name: '',
      operator_name: 'VoltPath Partner Network',
      address: '',
      city: '',
      state: '',
      pincode: '',
      lat: 12.9716,
      lng: 77.5946,
      access_type: 'public',
      operating_hours: '24 Hours · 7 Days',
      pricing_text: '₹18.50 / kWh (incl. GST)',
      pricing_verified: true,
      pricing_per_kwh_inr: 18.5,
      supports_voltpath_booking: true,
      connector_type: 'CCS2',
      current_type: 'DC',
      max_power_kw: 60,
    },
  });

  const onCreateStation = async (values: AdminStationForm) => {
    try {
      await adminService.createStation({
        ...values,
        pricing_per_kwh_inr: values.pricing_per_kwh_inr ? Number(values.pricing_per_kwh_inr) : null,
      });
      queryClient.invalidateQueries({ queryKey: ['admin-stations'] });
      queryClient.invalidateQueries({ queryKey: ['admin-coverage'] });
      setAddOpen(false);
      reset();
      showToast({ title: 'Station added to canonical registry', variant: 'success' });
    } catch (err) {
      showToast({
        title: 'Failed to create station',
        description: err instanceof Error ? err.message : 'Check fields.',
        variant: 'error',
      });
    }
  };

  const updateStatusMutation = useMutation({
    mutationFn: ({ id, verification_status, is_active }: { id: string; verification_status: string; is_active: boolean }) =>
      adminService.updateStation(id, { verification_status, is_active }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['admin-stations'] });
      queryClient.invalidateQueries({ queryKey: ['admin-coverage'] });
      showToast({ title: 'Station status updated', variant: 'success' });
    },
  });

  const editStationMutation = useMutation({
    mutationFn: () =>
      adminService.updateStation(editStation!.id, {
        name: editForm.name,
        address: editForm.address,
        city: editForm.city,
        district: editForm.district,
        state: editForm.state,
        lat: Number(editForm.lat),
        lng: Number(editForm.lng),
        pricing_text: editForm.pricing_text,
        pricing_per_kwh_inr: editForm.pricing_per_kwh_inr ? Number(editForm.pricing_per_kwh_inr) : null,
        pricing_verified: editForm.pricing_verified,
        supports_voltpath_booking: editForm.supports_voltpath_booking,
      }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['admin-stations'] });
      queryClient.invalidateQueries({ queryKey: ['admin-coverage'] });
      setEditStation(null);
      showToast({ title: 'Station details saved', variant: 'success' });
    },
    onError: (err) => {
      showToast({
        title: 'Failed to update station',
        description: err instanceof Error ? err.message : 'Check fields and try again.',
        variant: 'error',
      });
    },
  });

  const stations = stationsQuery.data?.stations ?? [];
  const totalStations = stationsQuery.data?.total ?? 0;
  const totalPages = Math.max(1, Math.ceil(totalStations / PAGE_SIZE));
  const duplicates = stationsQuery.data?.duplicateCandidates ?? [];
  const pendingDuplicateCount = stationsQuery.data?.pendingDuplicateCount ?? duplicates.length;

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl sm:text-3xl font-bold text-[#0B1220]">
            Charging Stations
          </h1>
          <p className="mt-1 text-sm text-[#64748B]">
            Verify stations, inspect source provenance, filter across all 36 States/UTs, and review coordinate quality.
          </p>
        </div>
        <Button type="button" onClick={() => setAddOpen(true)} leftIcon={<Plus className="h-4 w-4" />}>
          Add Station
        </Button>
      </div>

      {/* Duplicate Candidates Alert */}
      {pendingDuplicateCount > 0 && (
        <div className="rounded-2xl border border-amber-200 bg-amber-50 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="space-y-1">
            <div className="flex items-center gap-2 text-sm font-semibold text-[#92400E]">
              <AlertTriangle className="h-4 w-4 text-[#D97706]" />
              <span>
                {pendingDuplicateCount.toLocaleString('en-IN')} Potential Duplicate Coordinate Pair(s) Pending Review
              </span>
            </div>
            {duplicates.length > 0 && (
              <ul className="text-xs text-[#92400E] space-y-0.5">
                {duplicates.slice(0, 3).map((d) => (
                  <li key={d.id}>
                    • {d.stationA} vs. {d.stationB} ({d.distanceMeters}m apart)
                  </li>
                ))}
              </ul>
            )}
          </div>
          <Link
            to="/admin/coverage"
            className="shrink-0 inline-flex h-9 items-center rounded-lg border border-amber-300 bg-white px-3 text-xs font-semibold text-[#92400E] hover:bg-amber-100"
          >
            Review Duplicates & Quarantine
          </Link>
        </div>
      )}

      {/* Search & Filters */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-3">
        <div className="relative lg:col-span-5">
          <Search className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-[#64748B]" />
          <input
            type="text"
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setPage(1);
            }}
            placeholder="Search by station name, city, district, operator, PIN…"
            className="w-full h-10 rounded-[10px] border border-[#E2E8F0] bg-white pl-10 pr-4 text-sm text-[#111827] focus:border-[#2563EB] focus:outline-none"
          />
        </div>
        <select
          value={stateFilter}
          onChange={(e) => {
            setStateFilter(e.target.value);
            setPage(1);
          }}
          aria-label="Filter by State or Union Territory"
          className="lg:col-span-3 h-10 rounded-[10px] border border-[#E2E8F0] bg-white px-3 text-sm text-[#111827]"
        >
          <option value="">All 36 States & UTs</option>
          {statesQuery.data?.states.map((s) => (
            <option key={s.code} value={s.state}>
              {s.state} ({s.station_count.toLocaleString('en-IN')})
            </option>
          ))}
        </select>
        <select
          value={statusFilter}
          onChange={(e) => {
            setStatusFilter(e.target.value);
            setPage(1);
          }}
          aria-label="Filter by verification status"
          className="lg:col-span-2 h-10 rounded-[10px] border border-[#E2E8F0] bg-white px-3 text-sm text-[#111827]"
        >
          <option value="">All statuses</option>
          <option value="verified">Verified</option>
          <option value="unverified">Unverified</option>
          <option value="inactive">Inactive</option>
        </select>
        <select
          value={qualityFilter}
          onChange={(e) => {
            setQualityFilter(e.target.value);
            setPage(1);
          }}
          aria-label="Filter by coordinate quality"
          className="lg:col-span-2 h-10 rounded-[10px] border border-[#E2E8F0] bg-white px-3 text-sm text-[#111827]"
        >
          <option value="">All coordinates</option>
          <option value="ok">Valid Geo Only</option>
          <option value="suspect">Suspect Coords</option>
        </select>
      </div>

      {stationsQuery.isLoading ? (
        <Skeleton className="h-64 rounded-2xl" />
      ) : stationsQuery.isError ? (
        <ErrorState message="Unable to load stations." onRetry={() => stationsQuery.refetch()} />
      ) : (
        <div className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[#64748B]">
            <span className="tabular-nums">
              Showing {stations.length.toLocaleString('en-IN')} of{' '}
              <strong className="text-[#111827]">{totalStations.toLocaleString('en-IN')}</strong> stations
              (Page {page} of {totalPages.toLocaleString('en-IN')})
            </span>
          </div>

          {/* Mobile & Tablet Stacked Cards (<= 1023px) */}
          <div className="lg:hidden space-y-3">
            {stations.length === 0 ? (
              <div className="rounded-2xl border border-[#E2E8F0] bg-white p-8 text-center text-sm text-[#64748B]">
                No stations match the active filters.
              </div>
            ) : (
              stations.map((st) => (
                <div
                  key={st.id}
                  className="rounded-2xl border border-[#E2E8F0] bg-white p-4 space-y-2.5"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="font-semibold text-sm text-[#111827] truncate">{st.name}</p>
                      <p className="text-xs text-[#64748B] truncate">{st.operator_name}</p>
                    </div>
                    <VerificationBadge status={st.verification_status} />
                  </div>
                  <p className="text-xs text-[#64748B]">
                    {[st.city, st.district && st.district !== st.city ? st.district : null, st.state]
                      .filter(Boolean)
                      .join(', ')}
                  </p>
                  <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-[#F1F5F9] text-xs">
                    <span className="text-[#64748B]">
                      {getSourceLabel(st.source)} ·{' '}
                      <span className={st.supports_voltpath_booking ? 'text-[#2563EB] font-medium' : ''}>
                        {st.supports_voltpath_booking ? 'Bookable' : 'External'}
                      </span>
                    </span>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => openEditModal(st)}
                        className="min-h-[38px] inline-flex items-center gap-1 rounded-xl border border-[#E2E8F0] bg-white px-3 text-xs font-medium text-[#111827]"
                      >
                        <Pencil className="h-3.5 w-3.5" />
                        Edit
                      </button>
                      {st.verification_status !== 'verified' && (
                        <button
                          type="button"
                          onClick={() =>
                            updateStatusMutation.mutate({
                              id: st.id,
                              verification_status: 'verified',
                              is_active: true,
                            })
                          }
                          className="min-h-[38px] inline-flex items-center gap-1 rounded-xl border border-[#BFDBFE] bg-[#EFF6FF] px-3 text-xs font-semibold text-[#2563EB]"
                        >
                          <CheckCircle2 className="h-3.5 w-3.5" />
                          Verify
                        </button>
                      )}
                      {st.verification_status !== 'inactive' && (
                        <button
                          type="button"
                          onClick={() =>
                            updateStatusMutation.mutate({
                              id: st.id,
                              verification_status: 'inactive',
                              is_active: false,
                            })
                          }
                          className="min-h-[38px] inline-flex items-center gap-1 rounded-xl border border-[#E2E8F0] px-3 text-xs font-medium text-[#64748B]"
                        >
                          <Ban className="h-3.5 w-3.5" />
                          Deactivate
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              ))
            )}
          </div>

          <div className="hidden lg:block rounded-2xl border border-[#E2E8F0] bg-white overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="bg-[#F8FAFC] border-b border-[#E2E8F0]">
                  <tr className="text-left text-xs font-medium text-[#64748B]">
                    <th className="px-4 py-3">Station</th>
                    <th className="px-4 py-3">Location</th>
                    <th className="px-4 py-3">Source</th>
                    <th className="px-4 py-3">Booking</th>
                    <th className="px-4 py-3">Status & Geo</th>
                    <th className="px-4 py-3 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#F1F5F9]">
                  {stations.map((st) => (
                    <tr key={st.id} className="hover:bg-[#F8FAFC]">
                      <td className="px-4 py-3">
                        <p className="font-semibold text-[#111827]">{st.name}</p>
                        <p className="text-xs text-[#64748B]">{st.operator_name}</p>
                      </td>
                      <td className="px-4 py-3 text-xs text-[#64748B]">
                        {[st.city, st.district && st.district !== st.city ? st.district : null, st.state]
                          .filter(Boolean)
                          .join(', ')}
                      </td>
                      <td className="px-4 py-3 text-xs text-[#64748B]">
                        {getSourceLabel(st.source)}
                      </td>
                      <td className="px-4 text-xs">
                        {st.supports_voltpath_booking ? (
                          <span className="font-medium text-[#2563EB]">Enabled</span>
                        ) : (
                          <span className="text-[#64748B]">External</span>
                        )}
                      </td>
                      <td className="px-4 py-3">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <VerificationBadge status={st.verification_status} />
                          {st.location_quality === 'suspect' && (
                            <span className="inline-flex items-center rounded-md border border-amber-200 bg-amber-50 px-1.5 py-0.5 text-[11px] font-medium text-[#B45309]">
                              Suspect Geo
                            </span>
                          )}
                        </div>
                      </td>
                      <td className="px-4 py-3 text-right">
                        <div className="inline-flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => openEditModal(st)}
                            className="inline-flex items-center gap-1 rounded-lg border border-[#E2E8F0] bg-white px-2.5 py-1 text-xs font-medium text-[#111827] hover:bg-[#F8FAFC] cursor-pointer"
                          >
                            <Pencil className="h-3 w-3" />
                            Edit
                          </button>
                          {st.verification_status !== 'verified' && (
                            <button
                              type="button"
                              onClick={() =>
                                updateStatusMutation.mutate({
                                  id: st.id,
                                  verification_status: 'verified',
                                  is_active: true,
                                })
                              }
                              className="inline-flex items-center gap-1 rounded-lg border border-[#BFDBFE] bg-[#EFF6FF] px-2.5 py-1 text-xs font-medium text-[#2563EB] hover:bg-blue-100 cursor-pointer"
                            >
                              <CheckCircle2 className="h-3 w-3" />
                              Verify
                            </button>
                          )}
                          {st.verification_status !== 'inactive' && (
                            <button
                              type="button"
                              onClick={() =>
                                updateStatusMutation.mutate({
                                  id: st.id,
                                  verification_status: 'inactive',
                                  is_active: false,
                                })
                              }
                              className="inline-flex items-center gap-1 rounded-lg border border-[#E2E8F0] px-2.5 py-1 text-xs font-medium text-[#64748B] hover:text-[#DC2626] cursor-pointer"
                            >
                              <Ban className="h-3 w-3" />
                              Deactivate
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))}
                  {stations.length === 0 && (
                    <tr>
                      <td colSpan={6} className="px-4 py-10 text-center text-sm text-[#64748B]">
                        No stations match the active filters.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>

          {totalPages > 1 && (
            <div className="flex items-center justify-between pt-2">
              <Button
                type="button"
                size="sm"
                variant="outline"
                disabled={page <= 1}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                leftIcon={<ChevronLeft className="h-4 w-4" />}
              >
                Previous
              </Button>
              <span className="text-xs font-medium text-[#64748B] tabular-nums">
                Page {page} of {totalPages.toLocaleString('en-IN')}
              </span>
              <Button
                type="button"
                size="sm"
                variant="outline"
                disabled={page >= totalPages}
                onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                rightIcon={<ChevronRight className="h-4 w-4" />}
              >
                Next
              </Button>
            </div>
          )}
        </div>
      )}

      {/* Add Station Modal */}
      <Modal
        open={addOpen}
        onClose={() => setAddOpen(false)}
        title="Add Charging Station"
        description="Register a verified station into the VoltPath canonical database."
        maxWidthClass="max-w-2xl"
      >
        <form onSubmit={handleSubmit(onCreateStation)} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <Input
              label="Station Name"
              error={errors.name?.message}
              {...register('name')}
            />
            <Input
              label="Operator Name"
              error={errors.operator_name?.message}
              {...register('operator_name')}
            />
          </div>

          <Input
            label="Street Address"
            error={errors.address?.message}
            {...register('address')}
          />

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <Input label="City" error={errors.city?.message} {...register('city')} />
            <Input label="State" error={errors.state?.message} {...register('state')} />
            <Input label="PIN Code" error={errors.pincode?.message} {...register('pincode')} />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <Input
              label="Latitude"
              type="number"
              step="0.0001"
              error={errors.lat?.message}
              {...register('lat')}
            />
            <Input
              label="Longitude"
              type="number"
              step="0.0001"
              error={errors.lng?.message}
              {...register('lng')}
            />
            <Select
              label="Access Type"
              options={[
                { value: 'public', label: 'Public' },
                { value: 'semi_public', label: 'Semi-Public' },
                { value: 'private', label: 'Private' },
              ]}
              {...register('access_type')}
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <Select
              label="Primary Connector"
              options={[
                { value: 'CCS2', label: 'CCS2' },
                { value: 'Type 2', label: 'Type 2' },
                { value: 'CHAdeMO', label: 'CHAdeMO' },
                { value: 'Bharat DC-001', label: 'Bharat DC-001' },
                { value: 'Bharat AC-001', label: 'Bharat AC-001' },
              ]}
              {...register('connector_type')}
            />
            <Select
              label="Current"
              options={[
                { value: 'DC', label: 'DC' },
                { value: 'AC', label: 'AC' },
              ]}
              {...register('current_type')}
            />
            <Input
              label="Max Power (kW)"
              type="number"
              error={errors.max_power_kw?.message}
              {...register('max_power_kw')}
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <Input label="Tariff Text" {...register('pricing_text')} />
            <Input
              label="Verified Rate (INR / kWh)"
              type="number"
              step="0.1"
              {...register('pricing_per_kwh_inr')}
            />
          </div>

          <label className="flex items-center gap-2 text-sm text-[#111827]">
            <input type="checkbox" {...register('supports_voltpath_booking')} />
            <span>Enable VoltPath online slot booking for this hub</span>
          </label>

          <div className="pt-2 flex justify-end gap-3">
            <Button type="button" variant="outline" onClick={() => setAddOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" loading={isSubmitting}>
              Create Station
            </Button>
          </div>
        </form>
      </Modal>

      {/* Edit Station Modal */}
      <Modal
        open={Boolean(editStation)}
        onClose={() => setEditStation(null)}
        title="Edit Charging Station"
        description={editStation ? `Update metadata, pricing, or booking status for ${editStation.name}` : undefined}
        maxWidthClass="max-w-2xl"
      >
        {editStation && (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              editStationMutation.mutate();
            }}
            className="space-y-4"
          >
            <Input
              label="Station Name"
              value={editForm.name}
              onChange={(e) => setEditForm((p) => ({ ...p, name: e.target.value }))}
              required
            />
            <Input
              label="Street Address"
              value={editForm.address}
              onChange={(e) => setEditForm((p) => ({ ...p, address: e.target.value }))}
              required
            />
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <Input
                label="City"
                value={editForm.city}
                onChange={(e) => setEditForm((p) => ({ ...p, city: e.target.value }))}
                required
              />
              <Input
                label="District"
                value={editForm.district}
                onChange={(e) => setEditForm((p) => ({ ...p, district: e.target.value }))}
              />
              <Input
                label="State"
                value={editForm.state}
                onChange={(e) => setEditForm((p) => ({ ...p, state: e.target.value }))}
                required
              />
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <Input
                label="Latitude"
                type="number"
                step="0.0001"
                value={editForm.lat}
                onChange={(e) => setEditForm((p) => ({ ...p, lat: e.target.value }))}
                required
              />
              <Input
                label="Longitude"
                type="number"
                step="0.0001"
                value={editForm.lng}
                onChange={(e) => setEditForm((p) => ({ ...p, lng: e.target.value }))}
                required
              />
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <Input
                label="Tariff Text"
                value={editForm.pricing_text}
                onChange={(e) => setEditForm((p) => ({ ...p, pricing_text: e.target.value }))}
              />
              <Input
                label="Rate (INR / kWh)"
                type="number"
                step="0.1"
                value={editForm.pricing_per_kwh_inr}
                onChange={(e) => setEditForm((p) => ({ ...p, pricing_per_kwh_inr: e.target.value }))}
              />
            </div>
            <div className="space-y-2">
              <label className="flex items-center gap-2 text-sm text-[#111827]">
                <input
                  type="checkbox"
                  checked={editForm.pricing_verified}
                  onChange={(e) => setEditForm((p) => ({ ...p, pricing_verified: e.target.checked }))}
                />
                <span>Verified operator tariff (visible to drivers)</span>
              </label>
              <label className="flex items-center gap-2 text-sm text-[#111827]">
                <input
                  type="checkbox"
                  checked={editForm.supports_voltpath_booking}
                  onChange={(e) =>
                    setEditForm((p) => ({ ...p, supports_voltpath_booking: e.target.checked }))
                  }
                />
                <span>Enable VoltPath online slot booking</span>
              </label>
            </div>
            <div className="pt-2 flex justify-end gap-3">
              <Button type="button" variant="outline" onClick={() => setEditStation(null)}>
                Cancel
              </Button>
              <Button type="submit" loading={editStationMutation.isPending}>
                Save Changes
              </Button>
            </div>
          </form>
        )}
      </Modal>
    </div>
  );
}
