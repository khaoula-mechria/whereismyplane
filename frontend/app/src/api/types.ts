// Contrat de `POST /v1/chat` (src/aeropulse/api/assistant_handler.py, docs/02-architecture/api-design.md).
// Les champs inconnus sont tolérés à la lecture.

/** Source renvoyée par un outil nommé (statistiques, prédiction…). */
export interface ToolSource {
  tool: string;
  source?: string | null;
  [key: string]: unknown;
}

/** Passage documentaire (outil `search_documentation`). */
export interface DocumentSource {
  path: string;
  title?: string;
  text: string;
  [key: string]: unknown;
}

export type ChatSource = ToolSource | DocumentSource | Record<string, unknown>;

export interface ChatResponse {
  answer: string;
  sources: ChatSource[];
  tool_calls: number;
  truncated: boolean;
  /** Vrai si chaque chiffre de la réponse figure dans les résultats des outils (grounding.py). */
  grounded: boolean;
}

/** Réponse de `POST /v1/predict` (src/aeropulse/api/predict_service.py), champs utilisés. */
export interface PredictResponse {
  mode: "manual" | "replay";
  delay_probability: number;
  is_delayed_predicted: boolean;
  threshold: number;
  model_versions: { classification: string; [key: string]: unknown };
  [key: string]: unknown;
}

export function isDocumentSource(source: ChatSource): source is DocumentSource {
  return typeof source["path"] === "string" && typeof source["text"] === "string";
}

export function isToolSource(source: ChatSource): source is ToolSource {
  return typeof source["tool"] === "string";
}
