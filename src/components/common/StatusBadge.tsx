import {
  CheckCircle2,
  Clock,
  AlertTriangle,
  XCircle,
  HelpCircle,
  Lock,
} from 'lucide-react';
import type { ConnectorStatus } from '@/src/types';
import { getConnectorStatusLabel } from '@/src/utils/format';

export function ConnectorStatusBadge({ status }: { status: ConnectorStatus }) {
  const label = getConnectorStatusLabel(status);
  const config: Record<
    ConnectorStatus,
    { classes: string; icon: React.ReactNode }
  > = {
    available: {
      classes: 'bg-emerald-50 text-[#16A34A] border-emerald-200',
      icon: <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />,
    },
    occupied: {
      classes: 'bg-amber-50 text-[#D97706] border-amber-200',
      icon: <Clock className="h-3.5 w-3.5 shrink-0" />,
    },
    reserved: {
      classes: 'bg-[#EFF6FF] text-[#2563EB] border-[#BFDBFE]',
      icon: <Lock className="h-3.5 w-3.5 shrink-0" />,
    },
    out_of_service: {
      classes: 'bg-red-50 text-[#DC2626] border-red-200',
      icon: <XCircle className="h-3.5 w-3.5 shrink-0" />,
    },
    stale: {
      classes: 'bg-amber-50 text-[#D97706] border-amber-200',
      icon: <AlertTriangle className="h-3.5 w-3.5 shrink-0" />,
    },
    unknown: {
      classes: 'bg-[#F1F5F9] text-[#64748B] border-[#E2E8F0]',
      icon: <HelpCircle className="h-3.5 w-3.5 shrink-0" />,
    },
  };

  const c = config[status] || config.unknown;

  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-xs font-medium whitespace-nowrap shrink-0 ${c.classes}`}
    >
      {c.icon}
      <span>{label}</span>
    </span>
  );
}

export function BookingStatusBadge({
  status,
}: {
  status: 'pending' | 'confirmed' | 'completed' | 'cancelled' | 'failed' | 'expired' | string;
}) {
  if (status === 'pending') {
    return (
      <span className="inline-flex items-center gap-1.5 rounded-lg border border-amber-200 bg-amber-50 px-2.5 py-1 text-xs font-medium text-[#D97706] whitespace-nowrap shrink-0">
        <Clock className="h-3.5 w-3.5 shrink-0" />
        Pending
      </span>
    );
  }
  if (status === 'confirmed') {
    return (
      <span className="inline-flex items-center gap-1.5 rounded-lg border border-[#BFDBFE] bg-[#EFF6FF] px-2.5 py-1 text-xs font-medium text-[#2563EB] whitespace-nowrap shrink-0">
        <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
        Confirmed
      </span>
    );
  }
  if (status === 'completed') {
    return (
      <span className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-200 bg-emerald-50 px-2.5 py-1 text-xs font-medium text-[#16A34A] whitespace-nowrap shrink-0">
        <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
        Completed
      </span>
    );
  }
  if (status === 'expired') {
    return (
      <span className="inline-flex items-center gap-1.5 rounded-lg border border-[#E2E8F0] bg-[#F1F5F9] px-2.5 py-1 text-xs font-medium text-[#64748B] whitespace-nowrap shrink-0">
        <Clock className="h-3.5 w-3.5 shrink-0" />
        Expired
      </span>
    );
  }
  if (status === 'failed') {
    return (
      <span className="inline-flex items-center gap-1.5 rounded-lg border border-red-200 bg-red-50 px-2.5 py-1 text-xs font-medium text-[#DC2626] whitespace-nowrap shrink-0">
        <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
        Failed
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1.5 rounded-lg border border-red-200 bg-red-50 px-2.5 py-1 text-xs font-medium text-[#DC2626] whitespace-nowrap shrink-0">
      <XCircle className="h-3.5 w-3.5 shrink-0" />
      Cancelled
    </span>
  );
}

export function VerificationBadge({
  status,
}: {
  status: 'verified' | 'unverified' | 'inactive' | string;
}) {
  if (status === 'verified') {
    return (
      <span className="inline-flex items-center gap-1 rounded-lg border border-[#BFDBFE] bg-[#EFF6FF] px-2 py-0.5 text-xs font-medium text-[#1D4ED8] whitespace-nowrap shrink-0">
        <CheckCircle2 className="h-3 w-3 shrink-0" />
        Verified
      </span>
    );
  }
  if (status === 'inactive') {
    return (
      <span className="inline-flex items-center gap-1 rounded-lg border border-red-200 bg-red-50 px-2 py-0.5 text-xs font-medium text-[#DC2626] whitespace-nowrap shrink-0">
        <XCircle className="h-3 w-3 shrink-0" />
        Inactive
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1 rounded-lg border border-amber-200 bg-amber-50 px-2 py-0.5 text-xs font-medium text-[#D97706] whitespace-nowrap shrink-0">
      <AlertTriangle className="h-3 w-3 shrink-0" />
      Unverified
    </span>
  );
}
