import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { Car, Plus, Pencil, Trash2, Star } from 'lucide-react';
import { vehicleService } from '@/src/services/vehicle.service';
import { vehicleSchema } from '@/src/schemas';
import { useToast } from '@/src/contexts/ToastContext';
import { Button } from '@/src/components/common/Button';
import { Input, Select } from '@/src/components/common/FormControls';
import { ConfirmDialog, Modal } from '@/src/components/common/Modal';
import { EmptyState, ErrorState, Skeleton } from '@/src/components/common/Feedback';
import type { Vehicle } from '@/src/types';
import type { z } from 'zod';

const CONNECTOR_CHOICES = [
  'CCS2',
  'Type 2',
  'Bharat DC-001',
  'Bharat AC-001',
  'CHAdeMO',
  'GB/T',
  '16A Socket',
];

type VehicleFormValues = z.infer<typeof vehicleSchema>;

export function VehiclesPage() {
  const queryClient = useQueryClient();
  const { showToast } = useToast();
  const [modalOpen, setModalOpen] = useState(false);
  const [editingVehicle, setEditingVehicle] = useState<Vehicle | null>(null);
  const [deletingVehicle, setDeletingVehicle] = useState<Vehicle | null>(null);

  const vehiclesQuery = useQuery({
    queryKey: ['vehicles'],
    queryFn: () => vehicleService.list(),
  });

  const {
    register,
    handleSubmit,
    reset,
    watch,
    setValue,
    formState: { errors, isSubmitting },
  } = useForm<VehicleFormValues>({
    resolver: zodResolver(vehicleSchema) as never,
    defaultValues: {
      brand: '',
      model: '',
      category: '4W Car',
      registration_number: '',
      battery_capacity_kwh: '',
      max_charging_kw: '',
      compatible_connectors: ['CCS2', 'Type 2'],
      is_default: false,
    },
  });

  const selectedConnectors = watch('compatible_connectors') || [];

  const openAddModal = () => {
    setEditingVehicle(null);
    reset({
      brand: '',
      model: '',
      category: '4W Car',
      registration_number: '',
      battery_capacity_kwh: '',
      max_charging_kw: '',
      compatible_connectors: ['CCS2', 'Type 2'],
      is_default: false,
    });
    setModalOpen(true);
  };

  const openEditModal = (v: Vehicle) => {
    setEditingVehicle(v);
    reset({
      brand: v.brand,
      model: v.model,
      category: v.category as VehicleFormValues['category'],
      registration_number: v.registration_number || '',
      battery_capacity_kwh: v.battery_capacity_kwh ?? '',
      max_charging_kw: v.max_charging_kw ?? '',
      compatible_connectors: v.compatible_connectors,
      is_default: v.is_default,
    });
    setModalOpen(true);
  };

  const toggleConnector = (conn: string) => {
    const next = selectedConnectors.includes(conn)
      ? selectedConnectors.filter((c) => c !== conn)
      : [...selectedConnectors, conn];
    setValue('compatible_connectors', next, { shouldValidate: true });
  };

  const onSubmit = async (values: VehicleFormValues) => {
    const payload = {
      brand: values.brand,
      model: values.model,
      category: values.category,
      registration_number: values.registration_number || '',
      battery_capacity_kwh: values.battery_capacity_kwh ? Number(values.battery_capacity_kwh) : null,
      max_charging_kw: values.max_charging_kw ? Number(values.max_charging_kw) : null,
      compatible_connectors: values.compatible_connectors,
      is_default: Boolean(values.is_default),
    };

    try {
      if (editingVehicle) {
        await vehicleService.update(editingVehicle.id, payload);
        showToast({ title: 'Vehicle updated', variant: 'success' });
      } else {
        await vehicleService.create(payload);
        showToast({ title: 'Vehicle added', variant: 'success' });
      }
      queryClient.invalidateQueries({ queryKey: ['vehicles'] });
      setModalOpen(false);
    } catch (err) {
      showToast({
        title: 'Unable to save vehicle',
        description: err instanceof Error ? err.message : 'Please try again.',
        variant: 'error',
      });
    }
  };

  const deleteMutation = useMutation({
    mutationFn: (id: string) => vehicleService.remove(id),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['vehicles'] });
      setDeletingVehicle(null);
      showToast({ title: 'Vehicle removed', variant: 'success' });
    },
    onError: (err) => {
      showToast({
        title: 'Failed to delete vehicle',
        description: err instanceof Error ? err.message : 'Try again.',
        variant: 'error',
      });
    },
  });

  const setDefaultMutation = useMutation({
    mutationFn: (id: string) => vehicleService.update(id, { is_default: true }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['vehicles'] });
      showToast({ title: 'Default vehicle updated', variant: 'success' });
    },
  });

  const vehicles = vehiclesQuery.data?.vehicles ?? [];

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl sm:text-3xl font-bold text-[#0B1220]">
            My Electric Vehicles
          </h1>
          <p className="mt-1 text-sm text-[#64748B]">
            Register your EVs to pre-select connector compatibility during slot booking.
          </p>
        </div>
        <Button type="button" onClick={openAddModal} leftIcon={<Plus className="h-4 w-4" />}>
          Add Vehicle
        </Button>
      </div>

      {vehiclesQuery.isLoading ? (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <Skeleton className="h-40 rounded-2xl" />
          <Skeleton className="h-40 rounded-2xl" />
        </div>
      ) : vehiclesQuery.isError ? (
        <ErrorState
          message="Could not load your vehicles."
          onRetry={() => vehiclesQuery.refetch()}
        />
      ) : vehicles.length === 0 ? (
        <EmptyState
          icon={<Car className="h-6 w-6" />}
          title="No vehicles registered yet"
          description="Add your electric car, two-wheeler, or commercial EV with its supported connector types."
          action={
            <Button type="button" onClick={openAddModal} leftIcon={<Plus className="h-4 w-4" />}>
              Add Your First Vehicle
            </Button>
          }
        />
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {vehicles.map((v) => (
            <div
              key={v.id}
              className={`rounded-2xl border bg-white p-5 space-y-4 ${
                v.is_default ? 'border-[#2563EB]' : 'border-[#E2E8F0]'
              }`}
            >
              <div className="flex items-start justify-between gap-3">
                <div>
                  <div className="flex items-center gap-2 text-xs text-[#64748B]">
                    <span>{v.category}</span>
                    {v.is_default && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span className="font-semibold text-[#2563EB]">Default Vehicle</span>
                      </>
                    )}
                  </div>
                  <h2 className="mt-1 text-lg font-semibold text-[#111827]">
                    {v.brand} {v.model}
                  </h2>
                  {v.registration_number && (
                    <p className="mt-0.5 font-mono text-xs text-[#64748B] tabular-nums">
                      {v.registration_number}
                    </p>
                  )}
                </div>

                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => openEditModal(v)}
                    aria-label={`Edit ${v.brand} ${v.model}`}
                    className="rounded-lg p-2 text-[#64748B] hover:bg-[#F1F5F9] hover:text-[#111827] cursor-pointer"
                  >
                    <Pencil className="h-4 w-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setDeletingVehicle(v)}
                    aria-label={`Delete ${v.brand} ${v.model}`}
                    className="rounded-lg p-2 text-[#64748B] hover:bg-red-50 hover:text-[#DC2626] cursor-pointer"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3 text-xs border-t border-[#F1F5F9] pt-3">
                <div>
                  <p className="text-[#64748B]">Compatible Connectors</p>
                  <p className="mt-0.5 font-medium text-[#111827]">
                    {v.compatible_connectors.join(', ')}
                  </p>
                </div>
                <div>
                  <p className="text-[#64748B]">Battery / Max Charge</p>
                  <p className="mt-0.5 font-medium text-[#111827] tabular-nums">
                    {v.battery_capacity_kwh ? `${v.battery_capacity_kwh} kWh` : 'Not set'} ·{' '}
                    {v.max_charging_kw ? `${v.max_charging_kw} kW` : 'Not set'}
                  </p>
                </div>
              </div>

              {!v.is_default && (
                <div className="pt-1">
                  <button
                    type="button"
                    onClick={() => setDefaultMutation.mutate(v.id)}
                    className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#2563EB] hover:underline cursor-pointer"
                  >
                    <Star className="h-3.5 w-3.5" />
                    Set as default vehicle
                  </button>
                </div>
              )}
            </div>
          ))}
        </div>
      )}

      {/* Add / Edit Vehicle Modal */}
      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editingVehicle ? 'Edit Vehicle' : 'Add Electric Vehicle'}
        description="Enter your vehicle details and compatible charging port standards."
      >
        <form onSubmit={handleSubmit(onSubmit)} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <Input
              label="Brand"
              placeholder="e.g., Tata, MG, Ather"
              error={errors.brand?.message}
              {...register('brand')}
            />
            <Input
              label="Model"
              placeholder="e.g., Nexon.ev LR"
              error={errors.model?.message}
              {...register('model')}
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <Select
              label="Vehicle Category"
              error={errors.category?.message}
              options={[
                { value: '4W Car', label: '4W Car' },
                { value: '2W Scooter/Bike', label: '2W Scooter / Bike' },
                { value: '3W Commercial', label: '3W Commercial' },
                { value: 'Commercial Fleet', label: 'Commercial Fleet' },
              ]}
              {...register('category')}
            />
            <Input
              label="Registration Number (optional)"
              placeholder="KA01AB1234"
              error={errors.registration_number?.message}
              {...register('registration_number')}
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <Input
              label="Battery Capacity (kWh)"
              type="number"
              step="0.1"
              placeholder="40.5"
              error={errors.battery_capacity_kwh?.message}
              {...register('battery_capacity_kwh')}
            />
            <Input
              label="Max Charging Power (kW)"
              type="number"
              step="0.5"
              placeholder="50"
              error={errors.max_charging_kw?.message}
              {...register('max_charging_kw')}
            />
          </div>

          <div>
            <p className="text-sm font-medium text-[#111827] mb-2">Compatible Connectors</p>
            <div className="flex flex-wrap gap-2">
              {CONNECTOR_CHOICES.map((conn) => {
                const active = selectedConnectors.includes(conn);
                return (
                  <button
                    key={conn}
                    type="button"
                    onClick={() => toggleConnector(conn)}
                    className={`rounded-lg border px-3 py-1.5 text-xs font-medium cursor-pointer transition-colors ${
                      active
                        ? 'border-[#2563EB] bg-[#EFF6FF] text-[#2563EB]'
                        : 'border-[#E2E8F0] bg-white text-[#64748B] hover:text-[#111827]'
                    }`}
                  >
                    {conn}
                  </button>
                );
              })}
            </div>
            {errors.compatible_connectors && (
              <p className="mt-1 text-xs text-[#DC2626]">
                {errors.compatible_connectors.message}
              </p>
            )}
          </div>

          <label className="flex items-center gap-2 text-sm text-[#111827] cursor-pointer">
            <input
              type="checkbox"
              {...register('is_default')}
              className="rounded border-[#CBD5E1] text-[#2563EB]"
            />
            <span>Set as my default vehicle</span>
          </label>

          <div className="pt-2 flex justify-end gap-3">
            <Button type="button" variant="outline" onClick={() => setModalOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" loading={isSubmitting}>
              {editingVehicle ? 'Save Changes' : 'Add Vehicle'}
            </Button>
          </div>
        </form>
      </Modal>

      <ConfirmDialog
        open={Boolean(deletingVehicle)}
        onClose={() => setDeletingVehicle(null)}
        onConfirm={() => deletingVehicle && deleteMutation.mutate(deletingVehicle.id)}
        title="Delete Vehicle"
        message={`Remove ${deletingVehicle?.brand} ${deletingVehicle?.model} from your account?`}
        confirmLabel="Delete Vehicle"
        loading={deleteMutation.isPending}
      />
    </div>
  );
}
