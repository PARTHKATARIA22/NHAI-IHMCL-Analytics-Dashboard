import type { FilterMonth } from '../types/analytics.ts';

export function formatINRCompact(amount: number): string {
  const abs = Math.abs(amount);
  const sign = amount < 0 ? '-' : '';

  if (abs >= 1e7) {
    return `${sign}₹${(abs / 1e7).toFixed(2)} Cr`;
  }
  if (abs >= 1e5) {
    return `${sign}₹${(abs / 1e5).toFixed(2)} L`;
  }
  if (abs === 0) {
    return '₹0.00';
  }
  return `${sign}₹${abs.toLocaleString('en-IN', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

export function formatINRExact(amount: number): string {
  return `₹${amount.toLocaleString('en-IN', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

export function formatCountCompact(count: number): string {
  if (count >= 1e5) {
    return `${(count / 1e5).toFixed(1)}L`;
  }
  return count.toLocaleString('en-IN');
}

export function formatMonthRangeLabel(
  selectedValues: string[],
  allMonths: FilterMonth[]
): string {
  if (allMonths.length === 0) return 'No months';
  const target =
    selectedValues.length === 0 || selectedValues.length === allMonths.length
      ? allMonths
      : allMonths.filter((m) => selectedValues.includes(m.value));

  if (target.length === 0) return 'No months';
  if (target.length === 1) return target[0].label;

  // Check if contiguous slice of allMonths
  const firstIdx = allMonths.findIndex((m) => m.value === target[0].value);
  const lastIdx = allMonths.findIndex((m) => m.value === target[target.length - 1].value);
  if (firstIdx !== -1 && lastIdx - firstIdx + 1 === target.length) {
    return `${target[0].label} – ${target[target.length - 1].label}`;
  }

  return target.map((m) => m.label).join(', ');
}
