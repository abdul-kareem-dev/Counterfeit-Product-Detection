import { AlertOctagon, AlertTriangle, CheckCircle2 } from 'lucide-react';
import type { RiskStatus } from '../types/api';

interface RiskIndicatorProps {
  status: RiskStatus | string;
  size?: 'sm' | 'md' | 'lg';
}

export function RiskIndicator({ status, size = 'sm' }: RiskIndicatorProps) {
  const normalized = status.toUpperCase();

  if (normalized === 'GENUINE') {
    return (
      <span
        className={`inline-flex items-center gap-1.5 font-semibold tracking-tight text-emerald-700 bg-emerald-50 border border-emerald-200 rounded-md whitespace-nowrap shrink-0 ${
          size === 'lg'
            ? 'px-3.5 py-2 text-sm'
            : size === 'md'
              ? 'px-2.5 py-1 text-xs'
              : 'px-2 py-0.5 text-xs'
        }`}
      >
        <CheckCircle2 className={size === 'lg' ? 'w-4 h-4' : 'w-3.5 h-3.5'} aria-hidden="true" />
        <span>GENUINE</span>
      </span>
    );
  }

  if (normalized === 'COUNTERFEIT') {
    return (
      <span
        className={`inline-flex items-center gap-1.5 font-semibold tracking-tight text-red-700 bg-red-50 border border-red-200 rounded-md whitespace-nowrap shrink-0 ${
          size === 'lg'
            ? 'px-3.5 py-2 text-sm'
            : size === 'md'
              ? 'px-2.5 py-1 text-xs'
              : 'px-2 py-0.5 text-xs'
        }`}
      >
        <AlertOctagon className={size === 'lg' ? 'w-4 h-4' : 'w-3.5 h-3.5'} aria-hidden="true" />
        <span>COUNTERFEIT</span>
      </span>
    );
  }

  return (
    <span
      className={`inline-flex items-center gap-1.5 font-semibold tracking-tight text-amber-800 bg-amber-50 border border-amber-200 rounded-md whitespace-nowrap shrink-0 ${
        size === 'lg'
          ? 'px-3.5 py-2 text-sm'
          : size === 'md'
            ? 'px-2.5 py-1 text-xs'
            : 'px-2 py-0.5 text-xs'
      }`}
    >
      <AlertTriangle className={size === 'lg' ? 'w-4 h-4' : 'w-3.5 h-3.5'} aria-hidden="true" />
      <span>REQUIRES MANUAL REVIEW</span>
    </span>
  );
}
