import type { GeneratedTask, PlantBatch, PlantTemplate, Supplement } from "../types/models";
import { addDays, combineDateAndTime, daysBetween, todayKey } from "../utils/date";
import { createId } from "../utils/id";

type PlantScheduleInput = {
  batch: PlantBatch;
  template: PlantTemplate;
  fromDate: string;
  daysAhead: number;
};

export function buildPlantTasks({ batch, template, fromDate, daysAhead }: PlantScheduleInput) {
  const tasks: GeneratedTask[] = [];
  const endDate = addDays(fromDate, daysAhead);
  const startOffset = Math.max(0, daysBetween(batch.startDate, fromDate));
  const endOffset = Math.max(startOffset, daysBetween(batch.startDate, endDate));
  const now = new Date().toISOString();

  for (let offset = startOffset; offset <= endOffset; offset += 1) {
    const dateKey = addDays(batch.startDate, offset);
    const month = parseInt(dateKey.slice(5, 7), 10);

    if (shouldWaterOnOffset(offset, template)) {
      tasks.push(
        task(
          "garden",
          "plant_batch",
          batch.id,
          "water",
          `${batch.name}: water`,
          wateringDetail(batch, template, offset),
          combineDateAndTime(dateKey, "08:00"),
          now
        )
      );
    }

    if (offset === template.establishmentDays) {
      tasks.push(
        task(
          "garden",
          "plant_batch",
          batch.id,
          "transition_low_maintenance",
          `${batch.name}: transition watering`,
          "Establishment window complete. Move to lower-maintenance watering rhythm.",
          combineDateAndTime(dateKey, "09:00"),
          now
        )
      );
    }

    if (
      offset >= template.establishmentDays &&
      (offset - template.establishmentDays) % Math.max(1, template.maintenanceFrequencyDays) === 0
    ) {
      tasks.push(
        task(
          "garden",
          "plant_batch",
          batch.id,
          "maintenance",
          `${batch.name}: ${template.maintenanceTaskType}`,
          [template.name, batch.location, batch.notes].filter(Boolean).join(" · "),
          combineDateAndTime(dateKey, "09:30"),
          now
        )
      );
    }

    if (
      template.harvestStartDays >= 0 &&
      offset >= template.harvestStartDays &&
      (offset - template.harvestStartDays) % Math.max(1, template.harvestFrequencyDays) === 0
    ) {
      tasks.push(
        task(
          "garden",
          "plant_batch",
          batch.id,
          "harvest",
          `${batch.name}: harvest`,
          harvestDetail(template),
          combineDateAndTime(dateKey, "07:30"),
          now
        )
      );
    }

    if (template.seasonalTaskMonth > 0 && month === template.seasonalTaskMonth && dateKey.endsWith("-01")) {
      tasks.push(
        task(
          "garden",
          "plant_batch",
          batch.id,
          "seasonal",
          `${batch.name}: ${template.seasonalTaskType || "seasonal task"}`,
          template.seasonalTaskNotes || "Seasonal maintenance reminder.",
          combineDateAndTime(dateKey, "10:30"),
          now
        )
      );
    }
  }

  return tasks;
}

export function buildSupplementTasks(supplement: Supplement, daysAhead: number) {
  const tasks: GeneratedTask[] = [];
  const now = new Date().toISOString();
  const start = todayKey();
  const startDate = supplement.startDate || start;

  for (let day = 0; day <= daysAhead; day += 1) {
    const dateKey = addDays(start, day);
    if (!shouldTakeOnDate(supplement, dateKey, startDate)) {
      continue;
    }
    tasks.push(
      task(
        "supplements",
        "supplement",
        supplement.id,
        "dose",
        `${supplement.name}: ${displayDose(supplement)}`,
        supplementDetail(supplement),
        combineDateAndTime(dateKey, supplement.timeOfDay),
        now
      )
    );
  }

  return tasks;
}

function task(
  calendarType: GeneratedTask["calendarType"],
  sourceType: GeneratedTask["sourceType"],
  sourceId: string,
  taskType: string,
  title: string,
  detail: string,
  dueAt: string,
  now: string
): GeneratedTask {
  return {
    id: createId("task"),
    calendarType,
    sourceType,
    sourceId,
    taskType,
    title,
    detail: detail.trim(),
    dueAt,
    status: "pending",
    notificationId: null,
    createdAt: now,
    updatedAt: now
  };
}

function shouldWaterOnOffset(offset: number, template: PlantTemplate) {
  if (offset <= template.wateringPhase1Days) {
    return offset % Math.max(1, template.wateringPhase1IntervalDays) === 0;
  }
  if (offset <= template.wateringPhase2Days) {
    return (offset - template.wateringPhase1Days) % Math.max(1, template.wateringPhase2IntervalDays) === 0;
  }
  return (offset - template.wateringPhase2Days) % Math.max(1, template.wateringAfterEstablishmentIntervalDays) === 0;
}

function wateringDetail(batch: PlantBatch, template: PlantTemplate, offset: number) {
  const phase =
    offset <= template.wateringPhase1Days
      ? "Phase 1 establishment"
      : offset <= template.wateringPhase2Days
        ? "Phase 2 establishment"
        : "Low-maintenance phase";
  return [phase, template.waterSensitivity, template.soilMoistureRule, batch.location, batch.notes]
    .filter(Boolean)
    .join(" · ");
}

function harvestDetail(template: PlantTemplate) {
  return [`Max harvest ${template.maxHarvestPercent}%`, template.cutMethodNotes, template.notes]
    .filter(Boolean)
    .join(" · ");
}

function shouldTakeOnDate(supplement: Supplement, dateKey: string, startDate: string) {
  if (supplement.status === "as_needed" || supplement.frequency === "as_needed") {
    return false;
  }
  if (supplement.endDate && dateKey > supplement.endDate) {
    return false;
  }
  if (dateKey < startDate) {
    return false;
  }

  const dayOffset = daysBetween(startDate, dateKey);
  switch (supplement.frequency) {
    case "daily":
      return true;
    case "every_other_day":
      return dayOffset % 2 === 0;
    case "twice_weekly":
      return weeklySlotForTwice(dateKey, startDate);
    case "weekly":
      return dayOffset % 7 === 0;
    case "specific_days":
      return matchesSpecificDays(dateKey, supplement.daysOfWeek);
    default:
      return true;
  }
}

function weeklySlotForTwice(dateKey: string, startDate: string) {
  const dow = new Date(`${dateKey}T12:00:00`).getDay();
  const startDow = new Date(`${startDate}T12:00:00`).getDay();
  const secondDow = (startDow + 3) % 7;
  return dow === startDow || dow === secondDow;
}

function matchesSpecificDays(dateKey: string, daysCsv: string) {
  const tokens = daysCsv
    .split(",")
    .map((part) => part.trim().toLowerCase())
    .filter(Boolean);
  if (tokens.length === 0) {
    return false;
  }
  const names = ["sun", "mon", "tue", "wed", "thu", "fri", "sat"] as const;
  const dow = names[new Date(`${dateKey}T12:00:00`).getDay()] ?? "sun";
  return tokens.includes(dow);
}

function supplementDetail(supplement: Supplement) {
  return [
    supplement.foodRule,
    supplement.interactionSpacing,
    supplement.reasonGoal ? `Goal: ${supplement.reasonGoal}` : "",
    supplement.relatedBiomarkers ? `Biomarkers: ${supplement.relatedBiomarkers}` : "",
    supplement.notes
  ]
    .filter(Boolean)
    .join(" · ");
}

function displayDose(supplement: Supplement) {
  return [supplement.doseAmount, supplement.doseUnit].filter(Boolean).join(" ").trim() || supplement.dose || "dose";
}
