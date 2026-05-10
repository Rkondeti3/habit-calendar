import type {
  NewPlantBatch,
  NewPlantTemplate,
  PlantLocationType,
  PlantType,
  PlantingMethod,
  SunRequirement,
  WaterSensitivity
} from "../types/models";

type ParseResult = {
  homeLocation: string;
  profiles: NewPlantTemplate[];
  plants: Array<{ name: string; profileName: string; startDate: string; location: string; notes: string }>;
  skippedProfiles: number;
  skippedPlants: number;
};

type LooseObj = Record<string, unknown>;

const plantTypeValues = new Set<PlantType>([
  "herb",
  "vegetable",
  "flower_annual",
  "perennial",
  "shrub",
  "tree",
  "groundcover"
]);
const plantingMethodValues = new Set<PlantingMethod>([
  "seed",
  "starter_plant",
  "transplant",
  "established_existing",
  "volunteer_wild"
]);
const locationTypeValues = new Set<PlantLocationType>([
  "container",
  "raised_bed",
  "ground_front_yard",
  "ground_backyard",
  "shade_bed",
  "full_sun_bed"
]);
const sunValues = new Set<SunRequirement>(["full_sun", "part_sun", "part_shade", "shade"]);
const sensitivityValues = new Set<WaterSensitivity>([
  "drought_tolerant",
  "moderate",
  "moisture_loving",
  "container_dries_fast"
]);

export function parsePlantImport(rawText: string, fallbackDate: string): ParseResult {
  const parsed = JSON.parse(rawText) as unknown;
  if (!isObject(parsed)) {
    throw new Error("Import payload must be a JSON object.");
  }

  const profilesRaw = Array.isArray(parsed.plantProfiles) ? parsed.plantProfiles : [];
  const plantsRaw = Array.isArray(parsed.plants) ? parsed.plants : [];
  const homeLocation = asText(parsed.homeLocation).trim();

  const profiles: NewPlantTemplate[] = [];
  let skippedProfiles = 0;
  for (const row of profilesRaw) {
    if (!isObject(row)) {
      skippedProfiles += 1;
      continue;
    }
    const name = asText(row.name).trim();
    if (!name) {
      skippedProfiles += 1;
      continue;
    }
    profiles.push({
      name,
      plantType: asEnum(row.plantType, plantTypeValues, "herb"),
      plantingMethod: asEnum(row.plantingMethod, plantingMethodValues, "transplant"),
      locationType: asEnum(row.locationType, locationTypeValues, "ground_backyard"),
      sunRequirement: asEnum(row.sunRequirement, sunValues, "part_sun"),
      waterSensitivity: asEnum(row.waterSensitivity, sensitivityValues, "moderate"),
      establishmentDays: asInt(row.establishmentDays, 42),
      wateringPhase1Days: asInt(row.wateringPhase1Days, 14),
      wateringPhase1IntervalDays: asInt(row.wateringPhase1IntervalDays, 1),
      wateringPhase2Days: asInt(row.wateringPhase2Days, 30),
      wateringPhase2IntervalDays: asInt(row.wateringPhase2IntervalDays, 2),
      wateringAfterEstablishmentIntervalDays: asInt(row.wateringAfterEstablishmentIntervalDays, 7),
      wateringCheckFrequencyDays: asInt(row.wateringCheckFrequencyDays, 1),
      soilMoistureRule: asText(row.soilMoistureRule).trim(),
      edible: asBool(row.edible, true),
      isHarvestable: asBool(row.isHarvestable, true),
      germinationDaysMin: asInt(row.germinationDaysMin, 0),
      germinationDaysMax: asInt(row.germinationDaysMax, 0),
      germinationMoistureCritical: asBool(row.germinationMoistureCritical, false),
      harvestStartDays: asInt(row.harvestStartDays, 0),
      harvestFrequencyDays: asInt(row.harvestFrequencyDays, 7),
      maxHarvestPercent: asInt(row.maxHarvestPercent, 30),
      cutMethodNotes: asText(row.cutMethodNotes).trim(),
      maintenanceTaskType: asText(row.maintenanceTaskType).trim() || "check pests",
      maintenanceFrequencyDays: asInt(row.maintenanceFrequencyDays, 14),
      seasonalTaskMonth: clamp(asInt(row.seasonalTaskMonth, 0), 0, 12),
      seasonalTaskType: asText(row.seasonalTaskType).trim(),
      seasonalTaskNotes: asText(row.seasonalTaskNotes).trim(),
      notes: asText(row.notes).trim(),
      propagationDays: 0,
      maturityDays: 0,
      maintenanceStartDays: 0,
      harvestEndDays: 0,
      wateringIntervalDays: 2,
      careIntervalDays: 7
    });
  }

  const plants: Array<{ name: string; profileName: string; startDate: string; location: string; notes: string }> = [];
  let skippedPlants = 0;
  for (const row of plantsRaw) {
    if (!isObject(row)) {
      skippedPlants += 1;
      continue;
    }
    const name = asText(row.name).trim();
    const profileName = asText(row.profileName).trim();
    if (!name || !profileName) {
      skippedPlants += 1;
      continue;
    }
    plants.push({
      name,
      profileName,
      startDate: normalizeDate(asText(row.startDate), fallbackDate),
      location: asText(row.location).trim(),
      notes: asText(row.notes).trim()
    });
  }

  return { homeLocation, profiles, plants, skippedProfiles, skippedPlants };
}

function asText(input: unknown) {
  return String(input ?? "");
}

function asInt(input: unknown, fallback: number) {
  const n = Number.parseInt(String(input ?? ""), 10);
  return Number.isFinite(n) ? Math.max(0, n) : fallback;
}

function asBool(input: unknown, fallback: boolean) {
  if (typeof input === "boolean") return input;
  const t = String(input ?? "").trim().toLowerCase();
  if (!t) return fallback;
  if (["true", "1", "yes"].includes(t)) return true;
  if (["false", "0", "no"].includes(t)) return false;
  return fallback;
}

function asEnum<T extends string>(input: unknown, allowed: Set<T>, fallback: T): T {
  const t = String(input ?? "").trim() as T;
  return allowed.has(t) ? t : fallback;
}

function normalizeDate(input: string, fallback: string) {
  const trimmed = input.trim();
  return /^\d{4}-\d{2}-\d{2}$/.test(trimmed) ? trimmed : fallback;
}

function clamp(value: number, min: number, max: number) {
  if (value < min) return min;
  if (value > max) return max;
  return value;
}

function isObject(input: unknown): input is LooseObj {
  return typeof input === "object" && input !== null;
}
