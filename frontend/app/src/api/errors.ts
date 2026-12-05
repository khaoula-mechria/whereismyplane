// Erreurs de l'API (format commun `{"error": {"code", "message", "field", "correlation_id"}}`),
// avec un titre lisible en anglais pour l'interface.

const FRIENDLY: Record<string, string> = {
  invalid_parameter: "The request was refused",
  not_found: "Not found",
  rate_limited: "Too many requests: please wait a moment",
  forbidden: "The API key was refused",
  assistant_unavailable: "The assistant is not switched on yet",
  data_unavailable: "Data unavailable",
  timeout: "No answer in time",
  method_not_allowed: "Method not allowed",
  internal_error: "Something went wrong on the server",
  unreachable: "The API could not be reached",
  not_deployed: "This feature is not switched on in this deployment",
};

export class ApiError extends Error {
  override readonly name = "ApiError";

  constructor(
    readonly status: number,
    readonly code: string,
    readonly detail: string,
    readonly correlationId?: string,
  ) {
    super(FRIENDLY[code] ?? `Error ${status}`);
  }

  /** Titre lisible (sans le détail du serveur). */
  get title(): string {
    return FRIENDLY[this.code] ?? `Error ${this.status}`;
  }
}
