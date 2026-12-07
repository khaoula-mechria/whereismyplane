// Formats des fichiers exportés par `scripts/export_site_data.py` (dossier `data/site/`).

export type Band = "low" | "medium" | "high";

/** Indicateurs d'un groupe de vols ; `null` quand moins de 30 vols notés (D-16). */
export interface RateBlock {
  flights: number;
  scored: number;
  delay_rate: number | null;
  avg_delay_min: number | null;
  cancel_rate: number | null;
}

export interface HourRow extends RateBlock {
  hour: number;
}

export interface GroupRow extends RateBlock {
  code: string;
  name: string;
}

export interface PeriodStats {
  summary: RateBlock;
  by_hour: HourRow[];
  by_airline: GroupRow[];
  top_destinations: GroupRow[];
}

export interface AirportStats {
  name: string;
  /** `all` et un bloc par mois `AAAA-MM`. */
  periods: Record<string, PeriodStats>;
}

/** `airports.json` */
export type AirportsFile = Record<string, AirportStats>;

export interface Reason {
  text: string;
  direction: "up" | "down";
  feature: string;
}

export interface Weather {
  temperature_c: number | null;
  wind_mps: number | null;
  visibility_km: number | null;
  /** Base des nuages ; `null` = pas de nuages bas. */
  cloud_base_m: number | null;
  /** Âge du dernier relevé au moment de l'estimation (minutes). */
  report_age_min: number | null;
  missing: boolean;
}

export interface FlightRecord {
  id: string;
  date: string;
  /** Heure locale programmée, `HH:MM`. */
  time: string;
  flight: string;
  carrier: string;
  destination: string;
  actual_delay_min: number | null;
  was_late: boolean;
  /** Risque estimé par le modèle à T-1h. */
  risk: number;
  band: Band;
  reasons: Reason[];
  weather: Weather;
}

/** `flights-<AP>.json` : compagnie → période → vols les plus en retard. */
export type FlightsFile = Record<string, Record<string, FlightRecord[]>>;

/** `departures-<AP>.json` */
export interface DeparturesFile {
  date: string;
  label: string;
  flights: FlightRecord[];
}

/** `names.json` */
export interface NamesFile {
  airlines: Record<string, string>;
  airports: Record<string, string>;
}

export interface BandCheck {
  band: Band;
  share_of_flights: number;
  actually_late: number;
}

/** `about.json` */
export interface AboutFile {
  period: { start: string; end: string };
  airports: Array<{ code: string; name: string }>;
  model_version: string;
  risk_bands: { low_below: number; high_from: number; checked_on: string; bands: BandCheck[] };
  departures_day: string;
}

export interface PreparedAnswer {
  question: string;
  answer: string;
  origin: "data" | "documents";
  sources: Array<{ label: string; path?: string }>;
}

/** `assistant.json` */
export type AssistantFile = PreparedAnswer[];
