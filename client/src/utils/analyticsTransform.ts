import type {
  ClassBreakdownItem,
  DirectionSummary,
  FilterVehicleClass,
} from '../types/analytics.ts';

export function aggregateDirectionByClass(
  summary: DirectionSummary | null,
  availableClasses: FilterVehicleClass[],
  selectedClassIds: number[]
): ClassBreakdownItem[] {
  if (!summary) return [];

  const classMap = new Map<number, ClassBreakdownItem>();

  const targetClasses =
    selectedClassIds.length > 0
      ? availableClasses.filter((vc) => selectedClassIds.includes(vc.id))
      : availableClasses;

  for (const vc of targetClasses) {
    classMap.set(vc.id, {
      vehicleClassId: vc.id,
      className: vc.className,
      displayOrder: vc.displayOrder,
      etcAmount: 0,
      etcCount: 0,
      annualPassAmount: 0,
      annualPassCount: 0,
      totalAmount: 0,
      totalCount: 0,
    });
  }

  for (const seg of summary.segments) {
    for (const cls of seg.classBreakdown) {
      let existing = classMap.get(cls.vehicleClassId);
      if (!existing) {
        existing = {
          vehicleClassId: cls.vehicleClassId,
          className: cls.className,
          displayOrder: cls.displayOrder,
          etcAmount: 0,
          etcCount: 0,
          annualPassAmount: 0,
          annualPassCount: 0,
          totalAmount: 0,
          totalCount: 0,
        };
        classMap.set(cls.vehicleClassId, existing);
      }
      existing.etcAmount += cls.etcAmount;
      existing.etcCount += cls.etcCount;
      existing.annualPassAmount += cls.annualPassAmount;
      existing.annualPassCount += cls.annualPassCount;
      existing.totalAmount += cls.totalAmount;
      existing.totalCount += cls.totalCount;
    }
  }

  return Array.from(classMap.values())
    .map((item) => ({
      ...item,
      etcAmount: Math.round(item.etcAmount * 100) / 100,
      annualPassAmount: Math.round(item.annualPassAmount * 100) / 100,
      totalAmount: Math.round(item.totalAmount * 100) / 100,
    }))
    .sort((a, b) => a.displayOrder - b.displayOrder || a.vehicleClassId - b.vehicleClassId);
}

export interface ComparisonChartPoint {
  label: string;
  forwardEtc: number;
  reverseEtc: number;
  forwardAp: number;
  reverseAp: number;
}

export function buildSegmentComparisonSeries(
  forward: DirectionSummary,
  reverse: DirectionSummary | null,
  isForwardIncreasing: boolean
): ComparisonChartPoint[] {
  const pairMap = new Map<
    string,
    ComparisonChartPoint & { lowOrder: number; highOrder: number }
  >();

  const ensurePair = (
    pAId: number,
    pAName: string,
    pAOrder: number,
    pBId: number,
    pBName: string,
    pBOrder: number
  ) => {
    const lowIsA = pAOrder <= pBOrder;
    const lowId = lowIsA ? pAId : pBId;
    const highId = lowIsA ? pBId : pAId;
    const lowName = lowIsA ? pAName : pBName;
    const highName = lowIsA ? pBName : pAName;
    const lowOrder = Math.min(pAOrder, pBOrder);
    const highOrder = Math.max(pAOrder, pBOrder);

    const key = `${lowId}-${highId}`;
    let entry = pairMap.get(key);
    if (!entry) {
      const label = isForwardIncreasing
        ? `${lowName}→${highName}`
        : `${highName}→${lowName}`;
      entry = {
        label,
        forwardEtc: 0,
        reverseEtc: 0,
        forwardAp: 0,
        reverseAp: 0,
        lowOrder,
        highOrder,
      };
      pairMap.set(key, entry);
    }
    return entry;
  };

  for (const seg of forward.segments) {
    const point = ensurePair(
      seg.entryPlazaId,
      seg.entryPlazaName,
      seg.entryPlazaOrder,
      seg.exitPlazaId,
      seg.exitPlazaName,
      seg.exitPlazaOrder
    );
    point.forwardEtc += seg.etcAmount;
    point.forwardAp += seg.annualPassAmount;
  }

  if (reverse) {
    for (const seg of reverse.segments) {
      const point = ensurePair(
        seg.entryPlazaId,
        seg.entryPlazaName,
        seg.entryPlazaOrder,
        seg.exitPlazaId,
        seg.exitPlazaName,
        seg.exitPlazaOrder
      );
      point.reverseEtc += seg.etcAmount;
      point.reverseAp += seg.annualPassAmount;
    }
  }

  return Array.from(pairMap.values()).map(({ lowOrder: _l, highOrder: _h, ...pt }) => ({
    ...pt,
    forwardEtc: Math.round(pt.forwardEtc * 100) / 100,
    reverseEtc: Math.round(pt.reverseEtc * 100) / 100,
    forwardAp: Math.round(pt.forwardAp * 100) / 100,
    reverseAp: Math.round(pt.reverseAp * 100) / 100,
  }));
}

export function buildClassComparisonSeries(
  forward: DirectionSummary,
  reverse: DirectionSummary | null,
  availableClasses: FilterVehicleClass[],
  selectedClassIds: number[]
): ComparisonChartPoint[] {
  const fwdClasses = aggregateDirectionByClass(
    forward,
    availableClasses,
    selectedClassIds
  );
  const revClasses = aggregateDirectionByClass(
    reverse,
    availableClasses,
    selectedClassIds
  );
  const revMap = new Map(revClasses.map((c) => [c.vehicleClassId, c]));

  return fwdClasses.map((fc) => {
    const rc = revMap.get(fc.vehicleClassId);
    return {
      label: fc.className,
      forwardEtc: fc.etcAmount,
      reverseEtc: rc?.etcAmount ?? 0,
      forwardAp: fc.annualPassAmount,
      reverseAp: rc?.annualPassAmount ?? 0,
    };
  });
}
