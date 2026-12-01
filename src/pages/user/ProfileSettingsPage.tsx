import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { LogOut, Car, Heart, CalendarClock, Shield, ChevronRight, HelpCircle } from 'lucide-react';
import { useAuth } from '@/src/contexts/AuthContext';
import { useToast } from '@/src/contexts/ToastContext';
import { authService } from '@/src/services/auth.service';
import { changePasswordSchema, profileSchema } from '@/src/schemas';
import { Input } from '@/src/components/common/FormControls';
import { Button } from '@/src/components/common/Button';
import { PWAInstallButton } from '@/src/components/pwa/PWAInstallButton';
import type { z } from 'zod';

export function ProfileSettingsPage() {
  const { user, refreshUser, logout } = useAuth();
  const { showToast } = useToast();
  const navigate = useNavigate();

  const [prefs, setPrefs] = useState(
    user?.notificationPrefs ?? {
      bookingReminders: true,
      availabilityAlerts: true,
      promotions: false,
    }
  );
  const [savingPrefs, setSavingPrefs] = useState(false);

  const profileForm = useForm<z.infer<typeof profileSchema>>({
    resolver: zodResolver(profileSchema),
    defaultValues: {
      name: user?.name || '',
      phone: user?.phone || '',
    },
  });

  const passwordForm = useForm<z.infer<typeof changePasswordSchema>>({
    resolver: zodResolver(changePasswordSchema),
  });

  const onSaveProfile = async (values: z.infer<typeof profileSchema>) => {
    try {
      await authService.updateProfile({ name: values.name, phone: values.phone });
      await refreshUser();
      showToast({ title: 'Profile updated', variant: 'success' });
    } catch (err) {
      showToast({
        title: 'Update failed',
        description: err instanceof Error ? err.message : 'Try again.',
        variant: 'error',
      });
    }
  };

  const onSavePrefs = async () => {
    setSavingPrefs(true);
    try {
      await authService.updateProfile({ notificationPrefs: prefs });
      await refreshUser();
      showToast({ title: 'Notification preferences saved', variant: 'success' });
    } catch {
      showToast({ title: 'Unable to save preferences', variant: 'error' });
    } finally {
      setSavingPrefs(false);
    }
  };

  const onChangePassword = async (values: z.infer<typeof changePasswordSchema>) => {
    try {
      await authService.changePassword({
        currentPassword: values.currentPassword,
        newPassword: values.newPassword,
      });
      passwordForm.reset();
      showToast({ title: 'Password updated', variant: 'success' });
    } catch (err) {
      showToast({
        title: 'Password change failed',
        description: err instanceof Error ? err.message : 'Check your current password.',
        variant: 'error',
      });
    }
  };

  const handleLogout = async () => {
    await logout();
    navigate('/');
  };

  return (
    <div className="max-w-3xl space-y-6">
      <div>
        <h1 className="font-display text-2xl sm:text-3xl font-bold text-[#0B1220]">
          Profile & Settings
        </h1>
        <p className="mt-1 text-sm text-[#64748B]">
          Manage your personal contact information, notification preferences, and password.
        </p>
      </div>

      {/* Mobile & Tablet Account Hub Shortcuts (<= 1023px only) */}
      <div className="lg:hidden space-y-4">
        <div className="rounded-2xl border border-[#E2E8F0] bg-white p-4 flex items-center gap-3.5">
          <div className="h-12 w-12 rounded-2xl bg-[#2563EB] text-white font-display font-bold text-base flex items-center justify-center shrink-0">
            {user?.name?.slice(0, 2).toUpperCase() || 'VP'}
          </div>
          <div className="min-w-0 flex-1">
            <p className="text-base font-bold text-[#0B1220] truncate">{user?.name}</p>
            <p className="text-xs text-[#64748B] truncate">{user?.email}</p>
          </div>
        </div>

        <PWAInstallButton variant="card" />

        <div className="rounded-2xl border border-[#E2E8F0] bg-white divide-y divide-[#F1F5F9]">
          <Link
            to="/vehicles"
            className="min-h-[52px] px-4 flex items-center justify-between active:bg-[#F8FAFC]"
          >
            <span className="flex items-center gap-3 text-sm font-medium text-[#111827]">
              <Car className="h-4 w-4 text-[#2563EB]" />
              My Electric Vehicles
            </span>
            <ChevronRight className="h-4 w-4 text-[#94A3B8]" />
          </Link>
          <Link
            to="/favourites"
            className="min-h-[52px] px-4 flex items-center justify-between active:bg-[#F8FAFC]"
          >
            <span className="flex items-center gap-3 text-sm font-medium text-[#111827]">
              <Heart className="h-4 w-4 text-[#DC2626]" />
              Saved Stations
            </span>
            <ChevronRight className="h-4 w-4 text-[#94A3B8]" />
          </Link>
          <Link
            to="/bookings"
            className="min-h-[52px] px-4 flex items-center justify-between active:bg-[#F8FAFC]"
          >
            <span className="flex items-center gap-3 text-sm font-medium text-[#111827]">
              <CalendarClock className="h-4 w-4 text-[#2563EB]" />
              Booking History
            </span>
            <ChevronRight className="h-4 w-4 text-[#94A3B8]" />
          </Link>
          {user?.role === 'admin' && (
            <Link
              to="/admin"
              className="min-h-[52px] px-4 flex items-center justify-between active:bg-[#F8FAFC]"
            >
              <span className="flex items-center gap-3 text-sm font-semibold text-[#1D4ED8]">
                <Shield className="h-4 w-4 text-[#2563EB]" />
                Admin Operations Console
              </span>
              <ChevronRight className="h-4 w-4 text-[#94A3B8]" />
            </Link>
          )}
        </div>
      </div>

      {/* Personal Information */}
      <section className="rounded-2xl border border-[#E2E8F0] bg-white p-6 space-y-4">
        <h2 className="text-base font-semibold text-[#111827]">Personal Information</h2>
        <form onSubmit={profileForm.handleSubmit(onSaveProfile)} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <Input
              label="Full name"
              error={profileForm.formState.errors.name?.message}
              {...profileForm.register('name')}
            />
            <Input
              label="Phone number"
              placeholder="+91 98765 43210"
              error={profileForm.formState.errors.phone?.message}
              {...profileForm.register('phone')}
            />
          </div>
          <Input label="Email address" value={user?.email || ''} disabled />
          <Button type="submit" loading={profileForm.formState.isSubmitting}>
            Save Profile
          </Button>
        </form>
      </section>

      {/* Notification Preferences */}
      <section className="rounded-2xl border border-[#E2E8F0] bg-white p-6 space-y-4">
        <h2 className="text-base font-semibold text-[#111827]">Notification Preferences</h2>
        <div className="space-y-3 text-sm">
          <label className="flex items-center justify-between gap-4 cursor-pointer">
            <div>
              <p className="font-medium text-[#111827]">Booking Reminders</p>
              <p className="text-xs text-[#64748B]">Reminders before your scheduled charging slot</p>
            </div>
            <input
              type="checkbox"
              checked={prefs.bookingReminders}
              onChange={(e) => setPrefs((p) => ({ ...p, bookingReminders: e.target.checked }))}
              className="h-4 w-4 rounded border-[#CBD5E1] text-[#2563EB]"
            />
          </label>
          <label className="flex items-center justify-between gap-4 cursor-pointer">
            <div>
              <p className="font-medium text-[#111827]">Availability Alerts</p>
              <p className="text-xs text-[#64748B]">Notifications if a reserved charger goes offline</p>
            </div>
            <input
              type="checkbox"
              checked={prefs.availabilityAlerts}
              onChange={(e) => setPrefs((p) => ({ ...p, availabilityAlerts: e.target.checked }))}
              className="h-4 w-4 rounded border-[#CBD5E1] text-[#2563EB]"
            />
          </label>
        </div>
        <Button type="button" variant="outline" loading={savingPrefs} onClick={onSavePrefs}>
          Save Preferences
        </Button>
      </section>

      {/* Password Management */}
      <section className="rounded-2xl border border-[#E2E8F0] bg-white p-6 space-y-4">
        <h2 className="text-base font-semibold text-[#111827]">Password Management</h2>
        <form onSubmit={passwordForm.handleSubmit(onChangePassword)} className="space-y-4">
          <Input
            label="Current password"
            type="password"
            error={passwordForm.formState.errors.currentPassword?.message}
            {...passwordForm.register('currentPassword')}
          />
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <Input
              label="New password"
              type="password"
              error={passwordForm.formState.errors.newPassword?.message}
              {...passwordForm.register('newPassword')}
            />
            <Input
              label="Confirm new password"
              type="password"
              error={passwordForm.formState.errors.confirmPassword?.message}
              {...passwordForm.register('confirmPassword')}
            />
          </div>
          <Button type="submit" loading={passwordForm.formState.isSubmitting}>
            Update Password
          </Button>
        </form>
      </section>

      <div className="lg:hidden rounded-2xl border border-[#E2E8F0] bg-white p-4 flex items-start gap-3">
        <HelpCircle className="h-4 w-4 text-[#2563EB] shrink-0 mt-0.5" />
        <div className="text-xs text-[#64748B] leading-relaxed">
          <p className="font-semibold text-[#111827]">Data Transparency & Support</p>
          <p className="mt-0.5">
            VoltPath indexes verified partner hubs alongside national public registries. Live availability is shown strictly where supported by an integrated operator.
          </p>
        </div>
      </div>

      <div className="pt-2">
        <Button
          type="button"
          variant="outline"
          onClick={handleLogout}
          leftIcon={<LogOut className="h-4 w-4 text-[#DC2626]" />}
          className="w-full sm:w-auto min-h-[44px] lg:min-h-0 text-[#DC2626] border-red-200 hover:bg-red-50"
        >
          Sign Out of Account
        </Button>
      </div>
    </div>
  );
}
