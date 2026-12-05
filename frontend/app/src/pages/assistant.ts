// Page Assistant : questions sur les retards. Avec une clé d'API, `POST /v1/chat` (outils nommés,
// chiffres vérifiés par grounding.py). Sans clé, les trois questions suggérées reçoivent des
// réponses préparées par l'export, calculées sur nos données (`assistant.json`) ; aucune autre
// réponse n'est inventée.

import { ApiError } from "../api/errors";
import type { ChatResponse, ChatSource } from "../api/types";
import { isDocumentSource, isToolSource } from "../api/types";
import type { AppContext, Page } from "../app";
import { CHAT_MAX_CHARS } from "../config";
import type { PreparedAnswer } from "../data/types";
import { byId, h, icon } from "../ui/dom";

/** Outils nommés de `src/aeropulse/tools/` (aucun accès SQL libre). */
const TOOL_LABELS: Record<string, string> = {
  get_airline_delay_statistics: "Flight statistics by airline",
  get_airport_delay_statistics: "Flight statistics by airport",
  get_route_delay_statistics: "Flight statistics by route",
  get_flight_statistics: "Flight statistics",
  predict_flight_delay: "Delay model",
  explain_prediction: "Delay model explanation",
  generate_delay_report: "Delay report",
  search_documentation: "Project documents",
};

/** Clé de comparaison d'une question (casse, espaces et ponctuation ignorés). */
export function questionKey(text: string): string {
  return text.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
}

function badge(kind: "data" | "documents" | "checked" | "warn", text: string): HTMLElement {
  return h("span", { class: `tag tag-${kind}` }, [kind === "checked" ? icon("ok") : kind === "warn" ? icon("warn") : null, text]);
}

const ORIGIN_BADGE = {
  data: (): HTMLElement => badge("data", "📊 From flight data"),
  documents: (): HTMLElement => badge("documents", "📄 From project documents"),
};

function sourceLabel(source: ChatSource): string | null {
  if (isDocumentSource(source)) return `📄 ${typeof source.title === "string" && source.title ? source.title : source.path}`;
  if (isToolSource(source)) return `📊 ${TOOL_LABELS[source.tool] ?? source.tool}`;
  return null;
}

function bubble(kind: "user" | "bot", children: Array<Node | string | null>): HTMLElement {
  return h("div", { class: `msg msg-${kind}` }, children);
}

function preparedBubble(answer: PreparedAnswer): HTMLElement {
  return bubble("bot", [
    h("p", { text: answer.answer }),
    h("p", { class: "msg-tags" }, [
      ORIGIN_BADGE[answer.origin](),
      answer.origin === "data" ? badge("checked", "Numbers computed from the data") : null,
    ]),
    h("ul", { class: "sources", "aria-label": "Sources" }, answer.sources.map((s) => h("li", { text: s.path ? `📄 ${s.path}` : `📊 ${s.label}` }))),
  ]);
}

function liveBubble(d: ChatResponse): HTMLElement {
  const fromDocs = d.sources.some(isDocumentSource);
  const fromData = d.sources.some((s) => isToolSource(s) && s.tool !== "search_documentation");
  const tags: HTMLElement[] = [];
  if (fromData) tags.push(ORIGIN_BADGE.data());
  if (fromDocs) tags.push(ORIGIN_BADGE.documents());
  tags.push(d.grounded ? badge("checked", "Numbers checked") : badge("warn", "Answer withheld: it quoted a number not found in the data"));
  if (d.truncated) tags.push(badge("warn", "Answer cut short"));
  const labels = [...new Set(d.sources.map(sourceLabel).filter((s): s is string => s !== null))];
  return bubble("bot", [
    h("p", { text: d.answer }),
    h("p", { class: "msg-tags" }, tags),
    labels.length ? h("ul", { class: "sources", "aria-label": "Sources" }, labels.map((l) => h("li", { text: l }))) : null,
  ]);
}

export function createAssistantPage(ctx: AppContext): Page {
  const log = byId("chat-log", HTMLDivElement);
  const form = byId("chat-form", HTMLFormElement);
  const input = byId("chat-input", HTMLTextAreaElement);
  const chips = byId("chat-chips", HTMLDivElement);
  const mode = byId("assistant-mode", HTMLParagraphElement);
  const submit = byId("chat-send", HTMLButtonElement);
  let prepared: PreparedAnswer[] = [];
  let loaded = false;
  /** Faux dès que l'API répond que `/v1/chat` n'est pas déployé (modèle Bedrock non choisi). */
  let chatDeployed = true;
  input.maxLength = CHAT_MAX_CHARS;

  const find = (message: string): PreparedAnswer | undefined => prepared.find((p) => questionKey(p.question) === questionKey(message));

  function updateMode(): void {
    mode.textContent = !ctx.settings.hasKey()
      ? "Without an API key, the assistant answers the three suggested questions. Add a key in ⚙ Settings to ask your own."
      : chatDeployed
        ? "Connected to the AeroPulse API: ask anything about delays at JFK, Newark and LaGuardia."
        : "The live assistant is not switched on in this deployment yet: the three suggested questions have prepared answers, computed from our data.";
  }

  function scrollDown(): void {
    log.scrollTop = log.scrollHeight;
  }

  async function send(message: string): Promise<void> {
    log.append(bubble("user", [h("p", { text: message })]));
    const known = find(message);
    if (!ctx.settings.hasKey() || !chatDeployed) {
      const fallback = chatDeployed
        ? "I can answer your own questions once an API key is added in ⚙ Settings. Meanwhile, try one of the suggested questions."
        : "The live assistant is not switched on in this deployment yet. Try one of the suggested questions.";
      log.append(known ? preparedBubble(known) : bubble("bot", [h("p", { text: fallback })]));
      scrollDown();
      return;
    }
    const pending = bubble("bot", [h("p", { class: "muted", text: "Looking it up…" })]);
    log.append(pending);
    scrollDown();
    submit.disabled = true;
    try {
      pending.replaceWith(liveBubble(await ctx.api.chat(message)));
    } catch (err) {
      if (err instanceof ApiError && err.code === "not_deployed") {
        chatDeployed = false;
        updateMode();
        pending.replaceWith(
          known
            ? preparedBubble(known)
            : bubble("bot", [h("p", { text: "The live assistant is not switched on in this deployment yet. Try one of the suggested questions." })]),
        );
        return;
      }
      const title = err instanceof ApiError ? err.title : "Something went wrong";
      const parts: Array<Node | string | null> = [h("p", { class: "msg-error" }, [icon("error"), h("span", { text: `${title}.` })])];
      if (known) parts.push(h("p", { class: "muted", text: "Here is the prepared answer instead:" }), preparedBubble(known));
      pending.replaceWith(bubble("bot", parts));
    } finally {
      submit.disabled = false;
      scrollDown();
    }
  }

  form.addEventListener("submit", (event) => {
    event.preventDefault();
    const message = input.value.trim();
    if (!message) {
      input.focus();
      return;
    }
    input.value = "";
    void send(message);
  });
  input.addEventListener("keydown", (event) => {
    if (event.key === "Enter" && !event.shiftKey) {
      event.preventDefault();
      form.requestSubmit();
    }
  });
  ctx.settings.subscribe(updateMode);

  async function load(): Promise<void> {
    try {
      prepared = await ctx.data.assistant();
      loaded = true;
      chips.replaceChildren(
        ...prepared.map((p) => {
          const chip = h("button", { type: "button", class: "chip", text: p.question });
          chip.addEventListener("click", () => void send(p.question));
          return chip;
        }),
      );
    } catch {
      chips.replaceChildren(h("p", { class: "muted", text: "Suggested questions could not be loaded." }));
    }
  }

  return {
    show() {
      updateMode();
      if (!loaded) void load();
      byId("assistant-title", HTMLHeadingElement).focus({ preventScroll: true });
    },
  };
}
