import { Zap } from 'lucide-react';
import type { EvseConnector } from '@/src/types';
import { ConnectorStatusBadge } from '@/src/components/common/StatusBadge';
import { formatTimestamp, isStaleTimestamp } from '@/src/utils/format';

interface ConnectorCardProps {
  connector: EvseConnector;
  selected?: boolean;
  onSelect?: () => void;
}

export function ConnectorCard({ connector, selected = false, onSelect }: ConnectorCardProps) {
  const effectiveStatus =
    connector.status !== 'unknown' &&
    connector.status !== 'out_of_service' &&
    isStaleTimestamp(connector.last_updated_at, 48)
      ? 'stale'
      : connector.status;

  return (
    <div
      onClick={onSelect}
      className={`rounded-xl border bg-white p-4 transition-all ${
        onSelect ? 'cursor-pointer' : ''
      } ${
        selected
          ? 'border-[#2563EB] ring-2 ring-[#2563EB]/20 bg-[#EFF6FF]/30'
          : 'border-[#E2E8F0] hover:border-[#BFDBFE]'
      }`}
    >
      <div className="flex items-start justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <Zap className="h-4 w-4 text-[#2563EB] shrink-0" />
            <span className="text-sm font-semibold text-[#111827]">
              {connector.connector_type}
            </span>
            <span className="text-xs text-[#64748B]">
              {connector.current_type} · <span className="tabular-nums font-medium text-[#111827]">{connector.max_power_kw} kW</span>
            </span>
          </div>
          <p className="mt-1 font-mono text-xs text-[#64748B] tabular-nums">
            EVSE {connector.evse_uid} · Port #{connector.connector_number}
          </p>
        </div>
        <ConnectorStatusBadge status={effectiveStatus} />
      </div>

      <div className="mt-3 pt-2.5 border-t border-[#F1F5F9] flex flex-wrap items-center justify-between gap-2 text-xs text-[#64748B]">
        <span>Source: {connector.status_source}</span>
        <span className="tabular-nums">Updated {formatTimestamp(connector.last_updated_at)}</span>
      </div>
    </div>
  );
}
