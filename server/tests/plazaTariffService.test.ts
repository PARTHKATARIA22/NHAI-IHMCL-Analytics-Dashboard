import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  normalizePlazaTariffDocument,
  parseIsoDate,
  resolveSnapshotsForQuery,
  TARIFF_VEHICLE_CLASSES,
} from '../src/services/plazaTariffService.js';

test('parseIsoDate handles ISO, Date, and DD-MM-YYYY formats without timezone drift', () => {
  assert.equal(parseIsoDate('2002-02-01'), '2002-02-01');
  assert.equal(parseIsoDate('1-02-2002'), '2002-02-01');
  assert.equal(parseIsoDate('02/03/2002'), '2002-03-02');
  assert.equal(parseIsoDate(new Date('2026-01-01T00:00:00.000Z')), '2026-01-01');
  assert.equal(parseIsoDate('31-02-2026'), null);
  assert.equal(parseIsoDate(''), null);
});

test('normalizes 3-array matrix using fixed screenshot vehicle order', () => {
  const doc = normalizePlazaTariffDocument({
    netc_code: '536123',
    plaza_name: 'Sangariya Toll Plaza',
    updates: [
      {
        date: '2-03-2002',
        concessionaire_name: 'XYZ Highways',
        rates: [
          [160, 250, 500, 750, 750, 750, 950],
          [240, 375, 750, 1125, 1125, 1125, 1425],
          [5200, 8000, 16500, 25000, 25000, 25000, 32000],
        ],
      },
      {
        date: '1-02-2002',
        concessionaire_name: 'PF Infra',
        rates: [
          [150, 235, 480, 735, 735, 735, 935],
          [225, 350, 720, 1105, 1105, 1105, 1405],
          [5010, 7825, 15980, 24530, 24530, 24530, 31200],
        ],
      },
    ],
  });

  assert.ok(doc);
  assert.equal(doc.netcCode, '536123');
  assert.equal(doc.earliestDate, '2002-02-01');
  assert.equal(doc.latestDate, '2002-03-02');
  // Chronologically sorted ascending
  assert.equal(doc.updates[0].concessionaireName, 'PF Infra');
  assert.equal(doc.updates[0].rows.length, TARIFF_VEHICLE_CLASSES.length);
  // arr[0][1] -> Single Journey, LCV
  assert.equal(doc.updates[0].rows[1].vehicleClass, 'LCV');
  assert.equal(doc.updates[0].rows[1].singleJourney, 235);
  assert.equal(doc.updates[0].rows[1].returnJourney, 350);
  assert.equal(doc.updates[0].rows[1].monthlyPass, 7825);
  assert.equal(doc.updates[0].rows[1].commercialDistrict, 0);
  assert.equal(doc.updates[0].hasDistrictCommercialData, false);
});

test('pinpoint and interval snapshot resolution match previous or exact dates', () => {
  const doc = normalizePlazaTariffDocument({
    netc_code: '536123',
    plaza_name: 'Sangariya Toll Plaza',
    updates: [
      { date: '2002-02-01', concessionaire_name: 'PF', rates: [[150], [225], [5010]] },
      { date: '2002-03-02', concessionaire_name: 'XYA', rates: [[160], [240], [5200]] },
      { date: '2002-05-10', concessionaire_name: 'ABC', rates: [[170], [255], [5400]] },
    ],
  })!;

  // Pinpoint 2002-02-03 -> carries forward 2002-02-01 (PF)
  const carry = resolveSnapshotsForQuery(doc.updates, '2002-02-03', '2002-02-03');
  assert.equal(carry.length, 1);
  assert.equal(carry[0].date, '2002-02-01');
  assert.equal(carry[0].concessionaireName, 'PF');
  assert.equal(carry[0].matchType, 'CARRIED_FORWARD');

  // Exact match on 2002-03-02 -> XYA
  const exact = resolveSnapshotsForQuery(doc.updates, '2002-03-02', null);
  assert.equal(exact.length, 1);
  assert.equal(exact[0].concessionaireName, 'XYA');
  assert.equal(exact[0].matchType, 'EXACT');

  // Before earliest update -> empty
  const none = resolveSnapshotsForQuery(doc.updates, '2002-01-15', '2002-01-15');
  assert.equal(none.length, 0);

  // Interval 2002-02-10 -> 2002-04-01 includes baseline PF (carried forward) + XYA (update in range), newest first
  const range = resolveSnapshotsForQuery(doc.updates, '2002-02-10', '2002-04-01');
  assert.deepEqual(
    range.map((s) => [s.date, s.concessionaireName, s.matchType]),
    [
      ['2002-03-02', 'XYA', 'UPDATE_IN_RANGE'],
      ['2002-02-01', 'PF', 'CARRIED_FORWARD'],
    ]
  );

  // All history when no dates passed
  const all = resolveSnapshotsForQuery(doc.updates);
  assert.deepEqual(
    all.map((s) => s.concessionaireName),
    ['ABC', 'XYA', 'PF']
  );
});

test('supports optional 4th commercial district array and named keys', () => {
  const doc = normalizePlazaTariffDocument({
    netcCode: '999001',
    plazaName: 'Demo Plaza',
    updates: [
      {
        effectiveDate: '2026-01-01',
        concessionaireName: 'NHAI Operator',
        singleJourney: [100, 150, 300, 450, 450, 450, 600],
        returnJourney: [150, 225, 450, 675, 675, 675, 900],
        monthlyPass: [3300, 5000, 10000, 15000, 15000, 15000, 20000],
        commercialDistrict: [50, 75, 150, 225, 225, 225, 300],
      },
    ],
  })!;

  assert.equal(doc.updates[0].hasDistrictCommercialData, true);
  assert.equal(doc.updates[0].rows[6].vehicleClass, '7 or more Axle');
  assert.equal(doc.updates[0].rows[6].commercialDistrict, 300);
});
