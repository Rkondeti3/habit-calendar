import type { NewSupplement, SupplementFrequency, SupplementStatus } from "../types/models";

type ParseResult = {
  items: NewSupplement[];
  skipped: number;
};

type LooseSupplement = Record<string, unknown>;

const timeAliases: Record<string, string> = {
  morning: "08:00",
  breakfast: "08:00",
  lunch: "12:00",
  afternoon: "15:00",
  dinner: "18:00",
  evening: "19:00",
  bedtime: "21:30",
  night: "21:30"
};

export function parseSupplementImport(rawText: string, fallbackStartDate: string): ParseResult {
  const parsed = JSON.parse(rawText) as unknown;
  const sourceList = Array.isArray(parsed)
    ? parsed
    : isObject(parsed) && Array.isArray(parsed.supplements)
      ? parsed.supplements
      : null;

  if (!sourceList) {
    throw new Error("Use either a JSON array or an object with a supplements array.");
  }

  const items: NewSupplement[] = [];
  let skipped = 0;

  for (const entry of sourceList) {
    if (!isObject(entry)) {
      skipped += 1;
      continue;
    }

    const name = pickText(entry, ["name", "supplementName", "supplement_name", "supplement"]).trim();
    const doseFromText = pickText(entry, ["dose"]);
    const parsedDose = parseDoseText(doseFromText);
    const rawDoseAmount = pickText(entry, ["doseAmount", "dose_amount", "amount"]).trim() || parsedDose.amount;
    const rawDoseUnit = pickText(entry, ["doseUnit", "dose_unit", "unit"]).trim() || parsedDose.unit;
    const doseAmount = rawDoseAmount || "unknown";
    const doseUnit = rawDoseUnit || (rawDoseAmount ? "mg" : "");

    if (!name) {
      skipped += 1;
      continue;
    }

    const status = parseStatus(pickText(entry, ["status", "state"]));
    const frequencyRaw = pickText(entry, ["frequency", "cadence", "schedule"]);
    const daysRaw = pickUnknown(entry, ["daysOfWeek", "days_of_week", "days"]);
    const daysOfWeek = parseDays(daysRaw);
    const frequency = parseFrequency(frequencyRaw, daysOfWeek);
    const startDate = normalizeDate(pickText(entry, ["startDate", "start_date", "started"]), fallbackStartDate);
    const endDate = normalizeDate(pickText(entry, ["endDate", "end_date", "pauseDate", "pausedDate", "stopDate"]), "");
    const timeOfDay = normalizeTime(pickText(entry, ["timeOfDay", "time", "time_window", "timeWindow"]), "08:00");

    const foodRule = pickText(entry, ["foodRule", "food_rule", "food"]).trim() || "with food";
    const interactionSpacing = pickText(entry, ["interactionSpacing", "interaction_spacing", "spacing", "interaction"]).trim();
    const reasonGoal = pickText(entry, ["reasonGoal", "reason_goal", "reason", "goal"]).trim();
    const relatedBiomarkers = pickText(entry, ["relatedBiomarkers", "related_biomarkers", "biomarkers", "marker", "markers"]).trim();
    const notes = pickText(entry, ["notes", "sideEffects", "side_effects"]).trim();
    const brandProduct = pickText(entry, ["brandProduct", "brand", "product"]).trim();
    const form = pickText(entry, ["form"]).trim();

    const dose = [doseAmount, doseUnit].filter(Boolean).join(" ").trim() || "unknown dose";
    items.push({
      name,
      dose,
      doseAmount,
      doseUnit,
      brandProduct,
      form,
      timeOfDay,
      recurrence: "daily",
      frequency,
      daysOfWeek,
      foodRule,
      interactionSpacing,
      startDate,
      endDate,
      status,
      reasonGoal,
      relatedBiomarkers,
      notes,
      active: status === "active" || status === "trial"
    });
  }

  return { items, skipped };
}

function pickUnknown(obj: LooseSupplement, keys: string[]) {
  for (const key of keys) {
    if (key in obj && obj[key] != null) {
      return obj[key];
    }
  }
  return "";
}

function pickText(obj: LooseSupplement, keys: string[]) {
  const value = pickUnknown(obj, keys);
  if (Array.isArray(value)) {
    return value.map((part) => String(part)).join(",");
  }
  return String(value ?? "");
}

function parseDoseText(doseText: string) {
  const match = doseText.trim().match(/^([0-9]+(?:\.[0-9]+)?)\s*(.*)$/);
  if (!match) {
    return { amount: "", unit: "" };
  }
  return { amount: match[1] ?? "", unit: (match[2] ?? "").trim() };
}

function parseStatus(raw: string): SupplementStatus {
  const text = raw.trim().toLowerCase().replace(/[\s-]+/g, "_");
  if (text.includes("pause")) return "paused";
  if (text.includes("stop")) return "stopped";
  if (text.includes("trial")) return "trial";
  if (text.includes("as_needed") || text.includes("asneeded") || text.includes("prn")) return "as_needed";
  return "active";
}

function parseFrequency(raw: string, daysOfWeek: string): SupplementFrequency {
  const text = raw.trim().toLowerCase();
  if (!text && daysOfWeek) {
    return "specific_days";
  }
  if (text.includes("as needed") || text.includes("as-needed") || text.includes("prn")) return "as_needed";
  if (text.includes("every other")) return "every_other_day";
  if (text.includes("2x") || text.includes("twice")) return "twice_weekly";
  if (text.includes("weekly") && !text.includes("twice")) return "weekly";
  if (text.includes("specific") || text.includes("mon") || text.includes("tue") || text.includes("wed")) return "specific_days";
  return "daily";
}

function parseDays(input: unknown) {
  const raw = Array.isArray(input) ? input.map((item) => String(item)).join(",") : String(input ?? "");
  const aliases: Record<string, string> = {
    monday: "mon",
    mon: "mon",
    tuesday: "tue",
    tue: "tue",
    tues: "tue",
    wednesday: "wed",
    wed: "wed",
    thursday: "thu",
    thu: "thu",
    thur: "thu",
    thurs: "thu",
    friday: "fri",
    fri: "fri",
    saturday: "sat",
    sat: "sat",
    sunday: "sun",
    sun: "sun"
  };
  const tokens = raw
    .split(/[,\s/|]+/)
    .map((part) => part.trim().toLowerCase())
    .filter(Boolean)
    .map((part) => aliases[part] ?? "")
    .filter(Boolean);
  return Array.from(new Set(tokens)).join(",");
}

function normalizeDate(raw: string, fallback: string) {
  const text = raw.trim();
  if (!text) {
    return fallback;
  }
  const match = text.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  return match ? text : fallback;
}

function normalizeTime(raw: string, fallback: string) {
  const text = raw.trim().toLowerCase();
  if (!text) {
    return fallback;
  }
  if (timeAliases[text]) {
    return timeAliases[text];
  }
  const match = text.match(/^([01]?\d|2[0-3]):([0-5]\d)$/);
  if (match) {
    const hh = String(match[1]).padStart(2, "0");
    const mm = match[2];
    return `${hh}:${mm}`;
  }
  return fallback;
}

function isObject(input: unknown): input is Record<string, unknown> {
  return typeof input === "object" && input !== null;
}
