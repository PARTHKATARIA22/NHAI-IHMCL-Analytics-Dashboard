import { closeMongo, getPlazaTariffsCollection } from '../db/mongo.js';

interface SeedPlazaTariffDoc {
  netc_code: string;
  plaza_name: string;
  updates: Array<{
    date: string;
    concessionaire_name: string;
    rates: number[][];
  }>;
}

const SAMPLE_PLAZA_TARIFFS: SeedPlazaTariffDoc[] = [
  {
    netc_code: '536123',
    plaza_name: 'Sangariya Toll Plaza',
    updates: [
      {
        date: '2024-04-01',
        concessionaire_name: 'NHAI Toll Operations (Legacy)',
        rates: [
          [135, 215, 440, 675, 675, 675, 860],
          [205, 320, 660, 1015, 1015, 1015, 1290],
          [4520, 7150, 14650, 22480, 22480, 22480, 28600],
          [0, 0, 0, 0, 0, 0, 0],
        ],
      },
      {
        date: '2025-04-01',
        concessionaire_name: 'PF Infra Highways Pvt. Ltd.',
        rates: [
          [145, 225, 460, 705, 705, 705, 900],
          [215, 335, 690, 1060, 1060, 1060, 1350],
          [4800, 7500, 15320, 23510, 23510, 23510, 29900],
          [0, 0, 0, 0, 0, 0, 0],
        ],
      },
      {
        date: '2026-04-01',
        concessionaire_name: 'AJE Corridor Concessionaires Ltd.',
        rates: [
          [150, 235, 480, 735, 735, 735, 935],
          [225, 350, 720, 1105, 1105, 1105, 1405],
          [5010, 7825, 15980, 24530, 24530, 24530, 31200],
          [0, 0, 0, 0, 0, 0, 0],
        ],
      },
    ],
  },
  {
    netc_code: '536772',
    plaza_name: '14SSW',
    updates: [
      {
        date: '2025-01-15',
        concessionaire_name: 'NorthWest Expressways Infra',
        rates: [
          [85, 135, 285, 445, 445, 445, 565],
          [125, 200, 425, 665, 665, 665, 845],
          [2810, 4520, 9480, 14820, 14820, 14820, 18850],
        ],
      },
      {
        date: '2026-02-01',
        concessionaire_name: 'AJE Corridor Concessionaires Ltd.',
        rates: [
          [90, 145, 300, 470, 470, 470, 595],
          [135, 215, 450, 705, 705, 705, 895],
          [2990, 4810, 10020, 15640, 15640, 15640, 19900],
        ],
      },
    ],
  },
  {
    netc_code: '536124',
    plaza_name: 'Chohilanwali Toll Plaza',
    updates: [
      {
        date: '2024-06-01',
        concessionaire_name: 'Bikaner-Hanumangarh Tollways',
        rates: [
          [110, 175, 365, 560, 560, 560, 710],
          [165, 265, 550, 840, 840, 840, 1065],
          [3680, 5840, 12180, 18650, 18650, 18650, 23650],
          [55, 90, 180, 280, 280, 280, 355],
        ],
      },
      {
        date: '2025-07-01',
        concessionaire_name: 'RajPath Infra Developers',
        rates: [
          [120, 190, 395, 605, 605, 605, 770],
          [180, 285, 595, 910, 910, 910, 1155],
          [4010, 6340, 13180, 20190, 20190, 20190, 25680],
          [60, 95, 195, 305, 305, 305, 385],
        ],
      },
    ],
  },
  {
    netc_code: '546007',
    plaza_name: 'Jaitpur',
    updates: [
      {
        date: '2025-03-01',
        concessionaire_name: 'Desert Corridor Toll Operators',
        rates: [
          [165, 260, 535, 825, 825, 825, 1045],
          [245, 390, 805, 1240, 1240, 1240, 1570],
          [5490, 8680, 17850, 27480, 27480, 27480, 34820],
          [85, 130, 270, 415, 415, 415, 525],
        ],
      },
      {
        date: '2026-01-01',
        concessionaire_name: 'AJE Corridor Concessionaires Ltd.',
        rates: [
          [175, 275, 565, 870, 870, 870, 1105],
          [260, 415, 850, 1305, 1305, 1305, 1660],
          [5820, 9190, 18890, 29050, 29050, 29050, 36840],
          [90, 140, 285, 435, 435, 435, 555],
        ],
      },
    ],
  },
  {
    netc_code: '536724',
    plaza_name: 'Dadal G',
    updates: [
      {
        date: '2024-04-01',
        concessionaire_name: 'Tharad Infra Ventures',
        rates: [
          [125, 200, 415, 640, 640, 640, 815],
          [190, 300, 625, 960, 960, 960, 1220],
          [4160, 6670, 13840, 21320, 21320, 21320, 27150],
          [0, 0, 0, 0, 0, 0, 0],
        ],
      },
      {
        date: '2025-04-01',
        concessionaire_name: 'AJE-2 Mobility Partners',
        rates: [
          [135, 215, 445, 685, 685, 685, 870],
          [200, 320, 665, 1025, 1025, 1025, 1305],
          [4490, 7180, 14850, 22890, 22890, 22890, 29040],
          [0, 0, 0, 0, 0, 0, 0],
        ],
      },
    ],
  },
  {
    netc_code: '536722',
    plaza_name: 'TP21 Deora',
    updates: [
      {
        date: '2025-04-01',
        concessionaire_name: 'AJE-2 Mobility Partners',
        rates: [
          [105, 165, 345, 535, 535, 535, 680],
          [155, 250, 520, 800, 800, 800, 1020],
          [3490, 5510, 11520, 17840, 17840, 17840, 22680],
          [55, 85, 175, 270, 270, 270, 340],
        ],
      },
    ],
  },
];

async function seedPlazaTariffs() {
  const collection = await getPlazaTariffsCollection();

  await collection.createIndex({ netc_code: 1 }, { unique: true });
  await collection.createIndex({ plaza_name: 1 });

  for (const doc of SAMPLE_PLAZA_TARIFFS) {
    await collection.updateOne(
      { netc_code: doc.netc_code },
      { $set: doc },
      { upsert: true }
    );
    console.log(
      `Upserted ${doc.netc_code} — ${doc.plaza_name} (${doc.updates.length} snapshots)`
    );
  }

  const total = await collection.countDocuments();
  console.log(
    `\nMongoDB seed complete: ${collection.dbName}.${collection.collectionName} now has ${total} documents.`
  );
}

seedPlazaTariffs()
  .catch((err) => {
    console.error('MongoDB seed failed:', err instanceof Error ? err.message : err);
    process.exitCode = 1;
  })
  .finally(async () => {
    await closeMongo();
  });
