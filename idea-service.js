const { randomUUID } = require("node:crypto");
const { catalog } = require("./catalog");

class ValidationError extends Error {
  constructor(message) {
    super(message);
    this.name = "ValidationError";
    this.status = 400;
    this.code = "VALIDATION_ERROR";
  }
}

function cleanText(value, limit) {
  if (typeof value !== "string") return "";
  return value
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, limit);
}

function cleanNote(value) {
  if (typeof value !== "string") throw new ValidationError("note must be text");
  return value
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, "")
    .slice(0, 1000)
    .trim();
}

function choose(items) {
  return items[Math.floor(Math.random() * items.length)];
}

function fill(template, values) {
  return template.replace(/\{(\w+)\}/g, (match, key) => values[key] ?? match);
}

function generateIdea(input = {}) {
  if (!input || typeof input !== "object" || Array.isArray(input)) {
    throw new ValidationError("Request body must be an object");
  }

  const modeId = input.mode || "tool";
  const budgetId = input.budget || "quick";
  if (!Object.hasOwn(catalog.modes, modeId)) throw new ValidationError("Choose a supported idea category");
  if (!Object.hasOwn(catalog.budgets, budgetId)) throw new ValidationError("Choose a supported time budget");
  const mode = catalog.modes[modeId];
  const budget = catalog.budgets[budgetId];

  const values = {
    seed: cleanText(input.seed, 100) || choose(mode.seeds),
    move: choose(mode.moves),
    limit: choose(mode.limits),
    output: choose(mode.outputs)
  };

  return {
    id: randomUUID(),
    mode: modeId,
    modeLabel: mode.label,
    budget: budgetId,
    budgetLabel: budget.label,
    title: fill(choose(mode.titles), values),
    summary: "试着" + values.move + "。边界：" + values.limit + "。交付：" + values.output + "。 " + budget.guidance,
    steps: mode.steps.map((step) => fill(step, values)),
    tags: [mode.label, budget.label],
    favorite: false,
    note: "",
    createdAt: new Date().toISOString()
  };
}

function normalizeSavedIdea(input) {
  if (!input || typeof input !== "object" || Array.isArray(input)) {
    throw new ValidationError("Idea must be an object");
  }

  if (!Object.hasOwn(catalog.modes, input.mode) || !Object.hasOwn(catalog.budgets, input.budget)) {
    throw new ValidationError("Idea category or time budget is invalid");
  }
  const mode = catalog.modes[input.mode];
  const budget = catalog.budgets[input.budget];
  const title = cleanText(input.title, 140);
  const summary = cleanText(input.summary, 900);
  const steps = Array.isArray(input.steps)
    ? input.steps.slice(0, 8).map((step) => cleanText(step, 260)).filter(Boolean)
    : [];

  if (!title || !summary || steps.length === 0) throw new ValidationError("Idea title, summary, and steps are required");

  return {
    id: randomUUID(),
    mode: input.mode,
    modeLabel: mode.label,
    budget: input.budget,
    budgetLabel: budget.label,
    title,
    summary,
    steps,
    tags: [mode.label, budget.label],
    favorite: false,
    note: "",
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString()
  };
}

function normalizePatch(input) {
  if (!input || typeof input !== "object" || Array.isArray(input)) {
    throw new ValidationError("Patch must be an object");
  }

  const allowed = new Set(["favorite", "note"]);
  const keys = Object.keys(input);
  if (keys.length === 0 || keys.some((key) => !allowed.has(key))) {
    throw new ValidationError("Only favorite and note can be updated");
  }

  const patch = {};
  if (Object.hasOwn(input, "favorite")) {
    if (typeof input.favorite !== "boolean") throw new ValidationError("favorite must be a boolean");
    patch.favorite = input.favorite;
  }
  if (Object.hasOwn(input, "note")) patch.note = cleanNote(input.note);
  patch.updatedAt = new Date().toISOString();
  return patch;
}

function publicCatalog() {
  return {
    modes: Object.entries(catalog.modes).map(([id, mode]) => ({ id, label: mode.label })),
    budgets: Object.entries(catalog.budgets).map(([id, budget]) => ({ id, label: budget.label }))
  };
}

module.exports = {
  ValidationError,
  generateIdea,
  normalizePatch,
  normalizeSavedIdea,
  publicCatalog
};
