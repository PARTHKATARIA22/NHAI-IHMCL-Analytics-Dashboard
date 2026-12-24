export type TariffMatchType =
  | 'EXACT'
  | 'CARRIED_FORWARD'
  | 'UPDATE_IN_RANGE'
  | 'RECORD';

export interface TariffRow {
  vehicleClass: string;
  singleJourney: number;
  returnJourney: number;
  monthlyPass: number;
  commercialDistrict: number;
}

export interface MatchedTariffSnapshot {
  date: string; // 'YYYY-MM-DD'
  concessionaireName: string;
  singleJourney: number[];
  returnJourney: number[];
  monthlyPass: number[];
  commercialDistrict: number[];
  hasDistrictCommercialData: boolean;
  rows: TariffRow[];
  matchType: TariffMatchType;
}

export interface PlazaTariffSearchResult {
  netcCode: string;
  plazaName: string;
  totalUpdates: number;
  earliestDate: string | null;
  latestDate: string | null;
  snapshots: MatchedTariffSnapshot[];
}

export interface PlazaTariffOption {
  netcCode: string;
  plazaName: string;
  totalUpdates: number;
  earliestDate: string | null;
  latestDate: string | null;
}

export interface PlazaTariffStatusResponse {
  status: string;
  configured: boolean;
  connected?: boolean;
  collectionName: string;
  dbName?: string;
  documentCount?: number;
  message?: string;
}

export interface PlazaTariffSearchResponse {
  status: string;
  query: {
    q: string;
    fromDate: string | null;
    toDate: string | null;
  };
  vehicleClasses: string[];
  results: PlazaTariffSearchResult[];
}
