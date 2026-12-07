import { describe, expect, it, vi } from "vitest";
import { boardState, clockText, firstUpcoming, riskAvailableAt, toMinutes } from "../src/data/board";
import { HORIZON_LABEL, HORIZON_MIN } from "../src/config";
import { DataUnavailableError, createSiteData, dataUrl } from "../src/data/site";
import { questionKey } from "../src/pages/assistant";
import { normalize, searchFlights } from "../src/data/search";
import type { FlightRecord } from "../src/data/types";
import { parseRoute, routeHash } from "../src/router";
import { actualOutcome, formatDuration, formatPct, formatPeriod, periodLabel, weatherRows } from "../src/ui/format";

describe("routes", () => {
  it("page par défaut : Home", () => {
    expect(parseRoute("")).toEqual({ page: "home", airport: null, query: {} });
    expect(parseRoute("#/nowhere")).toMatchObject({ page: "home" });
  });

  it("aéroport et paramètres valides", () => {
    expect(parseRoute("#/airports/jfk?month=2024-07&airline=B6&flight=2025-04-17_B6119_JFK_0515")).toEqual({
      page: "airports",
      airport: "JFK",
      query: { month: "2024-07", airline: "B6", flight: "2025-04-17_B6119_JFK_0515" },
    });
    expect(parseRoute("#/departures/LGA?time=09:30")).toEqual({ page: "departures", airport: "LGA", query: { time: "09:30" } });
  });

  it("liste blanche : aéroport inconnu et valeurs mal formées ignorés", () => {
    const r = parseRoute("#/airports/ORD?month=2024-13&airline=<script>&flight=../../x&time=25:00&evil=1");
    expect(r).toEqual({ page: "airports", airport: null, query: {} });
  });

  it("page My flight : aéroport et vol choisi", () => {
    expect(parseRoute("#/flight/ewr?flight=2025-04-17_UA1234_EWR_0815")).toEqual({
      page: "flight",
      airport: "EWR",
      query: { flight: "2025-04-17_UA1234_EWR_0815" },
    });
  });

  it("aller-retour route → ancre → route", () => {
    const hash = routeHash("airports", "EWR", { month: "all", airline: "UA" });
    expect(hash).toBe("#/airports/EWR?month=all&airline=UA");
    expect(parseRoute(hash)).toEqual({ page: "airports", airport: "EWR", query: { month: "all", airline: "UA" } });
    expect(routeHash("home", "JFK")).toBe("#/home");
    expect(routeHash("airports", null, { airline: "bad value" })).toBe("#/airports");
  });
});

describe("tableau des départs : horloge et règle T-1h", () => {
  it("conversions d'heure", () => {
    expect(toMinutes("05:15")).toBe(315);
    expect(clockText(315)).toBe("05:15");
    expect(clockText(-5)).toBe("00:00");
    expect(clockText(5000)).toBe("23:59");
    expect(() => toMinutes("5h15")).toThrow();
  });

  it("risque visible seulement à partir de 1 h avant le départ (ADR-0023)", () => {
    expect(HORIZON_MIN).toBe(60);
    expect(HORIZON_LABEL).toBe("T-1h");
    expect(boardState("10:00", 5, toMinutes("08:59"))).toBe("early");
    expect(boardState("10:00", 5, toMinutes("09:00"))).toBe("estimated");
    expect(riskAvailableAt("10:00")).toBe(toMinutes("09:00"));
    expect(riskAvailableAt("00:30")).toBe(0);
  });

  it("résultat réel seulement une fois le vol parti (heure programmée + retard)", () => {
    expect(boardState("10:00", 40, toMinutes("10:00"))).toBe("waiting");
    expect(boardState("10:00", 40, toMinutes("10:39"))).toBe("waiting");
    expect(boardState("10:00", 40, toMinutes("10:40"))).toBe("departed");
    // Parti en avance : parti avant l'heure programmée.
    expect(boardState("10:00", -6, toMinutes("09:54"))).toBe("departed");
    expect(boardState("10:00", -6, toMinutes("09:53"))).toBe("estimated");
    // Sans heure réelle : considéré parti à l'heure programmée.
    expect(boardState("10:00", null, toMinutes("10:00"))).toBe("departed");
    expect(boardState("10:00", null, toMinutes("09:59"))).toBe("estimated");
  });

  it("premier vol à venir", () => {
    expect(firstUpcoming(["05:00", "06:00", "07:00"], toMinutes("06:00"))).toBe(2);
    expect(firstUpcoming(["05:00"], toMinutes("06:00"))).toBe(1);
  });
});

describe("formats", () => {
  it("pourcentages et durées", () => {
    expect(formatPct(0.2094)).toBe("21%");
    expect(formatPct(null)).toBe("–");
    expect(formatDuration(42)).toBe("42 min");
    expect(formatDuration(1136)).toBe("18 h 56 min");
    expect(formatDuration(120)).toBe("2 h");
  });

  it("périodes en anglais", () => {
    expect(periodLabel("2024-07")).toBe("July 2024");
    expect(periodLabel("all")).toBe("All months");
    expect(formatPeriod("2023-01-01", "2025-07-31")).toBe("January 2023 – July 2025");
  });

  it("résultat réel en mots, seuil de 15 minutes", () => {
    expect(actualOutcome(-8)).toEqual({ text: "Left on time (8 min early)", late: false });
    expect(actualOutcome(0)).toEqual({ text: "Left on time", late: false });
    expect(actualOutcome(15)).toEqual({ text: "Left 15 min late", late: false });
    expect(actualOutcome(16)).toEqual({ text: "Left 16 min late", late: true });
    expect(actualOutcome(null).late).toBeNull();
  });

  it("météo : valeurs absentes écrites en clair", () => {
    const rows = weatherRows({ temperature_c: 6.7, wind_mps: null, visibility_km: 16.1, cloud_base_m: null, report_age_min: 24, missing: false });
    expect(rows).toEqual([
      ["Temperature", "6.7 °C"],
      ["Wind", "not reported"],
      ["Visibility", "16.1 km"],
      ["Low clouds", "none"],
    ]);
  });

  it("questions de l'assistant comparées sans casse ni ponctuation", () => {
    expect(questionKey("What does 'T-1h' mean?")).toBe(questionKey("what does t 1h mean"));
  });
});

describe("chargement des données exportées", () => {
  const ok = (body: unknown): Response => new Response(JSON.stringify(body), { status: 200, headers: { "Content-Type": "application/json" } });

  it("URL relative à la page, un seul téléchargement par fichier", async () => {
    const fetchImpl = vi.fn<typeof fetch>().mockImplementation(() => Promise.resolve(ok({ JFK: {} })));
    const data = createSiteData({ fetchImpl, base: "site-data/", apiKey: () => "" });
    await data.airports();
    await data.airports();
    expect(fetchImpl).toHaveBeenCalledOnce();
    expect(fetchImpl.mock.calls[0]?.[0]).toBe("site-data/airports.json");
    expect(dataUrl("", "a.json")).toBe("a.json");
  });

  it("clé d'API jointe en en-tête quand elle existe (fichiers vol par vol derrière la clé)", async () => {
    const fetchImpl = vi.fn<typeof fetch>().mockResolvedValue(ok({ date: "2025-04-17", label: "x", flights: [] }));
    const data = createSiteData({ fetchImpl, base: "site-data", apiKey: () => "k-123" });
    await data.departures("EWR");
    const [url, init] = fetchImpl.mock.calls[0] ?? [];
    expect(url).toBe("site-data/departures-EWR.json");
    expect((init?.headers as Record<string, string>)["x-api-key"]).toBe("k-123");
  });

  it("échec : erreur lisible, puis nouvel essai possible", async () => {
    const fetchImpl = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(new Response("nope", { status: 404 }))
      .mockResolvedValueOnce(ok({ airlines: {}, airports: {} }));
    const data = createSiteData({ fetchImpl, base: "site-data", apiKey: () => "" });
    await expect(data.names()).rejects.toBeInstanceOf(DataUnavailableError);
    await expect(data.names()).resolves.toEqual({ airlines: {}, airports: {} });
  });

  it("403 : invite à saisir une clé", async () => {
    const fetchImpl = vi.fn<typeof fetch>().mockResolvedValue(new Response("{}", { status: 403 }));
    const data = createSiteData({ fetchImpl, base: "site-data", apiKey: () => "" });
    await expect(data.flights("JFK")).rejects.toThrow(/API key/);
  });
});

describe("recherche d'un vol (My flight)", () => {
  const flight = (flightNo: string, carrier: string, destination: string, time: string): FlightRecord => ({
    id: `2025-04-17_${flightNo.replace(" ", "")}_JFK_${time.replace(":", "")}`,
    date: "2025-04-17",
    time,
    flight: flightNo,
    carrier,
    destination,
    actual_delay_min: 0,
    was_late: false,
    risk: 0.1,
    band: "low",
    reasons: [],
    weather: { temperature_c: null, wind_mps: null, visibility_km: null, cloud_base_m: null, report_age_min: null, missing: true },
  });
  const flights = [
    flight("B6 2073", "B6", "LAX", "08:01"),
    flight("B6 207", "B6", "BOS", "07:00"),
    flight("DL 532", "DL", "DEN", "08:05"),
    flight("AA 2073", "AA", "LAX", "06:00"),
  ];
  const airlines: Record<string, string> = { B6: "JetBlue", DL: "Delta Air Lines", AA: "American Airlines" };
  const airports: Record<string, string> = { LAX: "Los Angeles International Airport", BOS: "Boston Logan", DEN: "Denver International Airport" };
  const find = (q: string): string[] =>
    searchFlights(flights, q, (c) => airlines[c] ?? c, (c) => airports[c] ?? c).map((f) => f.flight);

  it("numéro de vol exact en premier, quelle que soit l'écriture", () => {
    expect(normalize("B6 2073")).toBe("b62073");
    expect(find("b6 2073")[0]).toBe("B6 2073");
    expect(find("B62073")).toEqual(["B6 2073"]);
  });

  it("numéro seul, compagnie, destination (code ou nom)", () => {
    expect(find("2073")).toEqual(["AA 2073", "B6 2073"]);
    expect(find("delta")).toEqual(["DL 532"]);
    expect(find("LAX")).toEqual(["AA 2073", "B6 2073"]);
    expect(find("boston")).toEqual(["B6 207"]);
  });

  it("requête vide ou sans résultat", () => {
    expect(find("   ")).toEqual([]);
    expect(find("zzz")).toEqual([]);
  });

  it("au plus 8 résultats", () => {
    const many = Array.from({ length: 20 }, (_, i) => flight(`B6 ${100 + i}`, "B6", "BOS", "09:00"));
    expect(searchFlights(many, "jetblue", (c) => airlines[c] ?? c, (c) => c)).toHaveLength(8);
  });
});
