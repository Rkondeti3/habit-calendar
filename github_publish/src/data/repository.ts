import { getDb } from "./database";
import { buildPlantTasks, buildSupplementTasks } from "./schedule";
import type {
  BackupBundle,
  GeneratedTask,
  NewPlantBatch,
  NewPlantTemplate,
  NewSupplement,
  PlantBatch,
  PlantTemplate,
  Supplement,
  TaskLog
} from "../types/models";
import { todayKey } from "../utils/date";
import { createId } from "../utils/id";

type DbSupplement = Omit<Supplement, "active"> & { active: number };
type DbPlantTemplate = Omit<PlantTemplate, "edible" | "isHarvestable" | "germinationMoistureCritical"> & {
  edible: number | boolean;
  isHarvestable: number | boolean;
  germinationMoistureCritical: number | boolean;
};

export async function addPlantTemplate(input: NewPlantTemplate) {
  const db = await getDb();
  const now = new Date().toISOString();
  const template: PlantTemplate = { ...input, id: createId("template"), createdAt: now, updatedAt: now };
  await db.runAsync(
    `INSERT INTO plant_templates
      (id, name, plantType, plantingMethod, locationType, sunRequirement, waterSensitivity, establishmentDays, wateringPhase1Days, wateringPhase1IntervalDays, wateringPhase2Days, wateringPhase2IntervalDays, wateringAfterEstablishmentIntervalDays, wateringCheckFrequencyDays, soilMoistureRule, edible, isHarvestable, germinationDaysMin, germinationDaysMax, germinationMoistureCritical, harvestStartDays, harvestFrequencyDays, maxHarvestPercent, cutMethodNotes, maintenanceTaskType, maintenanceFrequencyDays, seasonalTaskMonth, seasonalTaskType, seasonalTaskNotes, propagationDays, maturityDays, maintenanceStartDays, harvestEndDays, wateringIntervalDays, careIntervalDays, notes, createdAt, updatedAt)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    template.id,
    template.name,
    template.plantType,
    template.plantingMethod,
    template.locationType,
    template.sunRequirement,
    template.waterSensitivity,
    template.establishmentDays,
    template.wateringPhase1Days,
    template.wateringPhase1IntervalDays,
    template.wateringPhase2Days,
    template.wateringPhase2IntervalDays,
    template.wateringAfterEstablishmentIntervalDays,
    template.wateringCheckFrequencyDays,
    template.soilMoistureRule,
    template.edible ? 1 : 0,
    template.isHarvestable ? 1 : 0,
    template.germinationDaysMin,
    template.germinationDaysMax,
    template.germinationMoistureCritical ? 1 : 0,
    template.harvestStartDays,
    template.harvestFrequencyDays,
    template.maxHarvestPercent,
    template.cutMethodNotes,
    template.maintenanceTaskType,
    template.maintenanceFrequencyDays,
    template.seasonalTaskMonth,
    template.seasonalTaskType,
    template.seasonalTaskNotes,
    template.propagationDays ?? 0,
    template.maturityDays ?? 0,
    template.maintenanceStartDays ?? 0,
    template.harvestEndDays ?? 0,
    template.wateringIntervalDays ?? 2,
    template.careIntervalDays ?? 7,
    template.notes,
    template.createdAt,
    template.updatedAt
  );
  return template;
}

export async function getPlantTemplates() {
  const db = await getDb();
  const rows = await db.getAllAsync<DbPlantTemplate>("SELECT * FROM plant_templates ORDER BY name ASC");
  return rows.map(normalizeTemplate);
}

export async function updatePlantTemplate(templateId: string, patch: NewPlantTemplate) {
  const db = await getDb();
  const current = await db.getFirstAsync<DbPlantTemplate>("SELECT * FROM plant_templates WHERE id = ?", templateId);
  if (!current) {
    throw new Error("Plant profile not found");
  }
  const merged = normalizeTemplate({
    ...normalizeTemplate(current),
    ...patch,
    id: templateId,
    updatedAt: new Date().toISOString()
  });

  await db.execAsync("BEGIN TRANSACTION");
  try {
    await db.runAsync(
      `UPDATE plant_templates
        SET name = ?, plantType = ?, plantingMethod = ?, locationType = ?, sunRequirement = ?, waterSensitivity = ?, establishmentDays = ?, wateringPhase1Days = ?, wateringPhase1IntervalDays = ?, wateringPhase2Days = ?, wateringPhase2IntervalDays = ?, wateringAfterEstablishmentIntervalDays = ?, wateringCheckFrequencyDays = ?, soilMoistureRule = ?, edible = ?, isHarvestable = ?, germinationDaysMin = ?, germinationDaysMax = ?, germinationMoistureCritical = ?, harvestStartDays = ?, harvestFrequencyDays = ?, maxHarvestPercent = ?, cutMethodNotes = ?, maintenanceTaskType = ?, maintenanceFrequencyDays = ?, seasonalTaskMonth = ?, seasonalTaskType = ?, seasonalTaskNotes = ?, propagationDays = ?, maturityDays = ?, maintenanceStartDays = ?, harvestEndDays = ?, wateringIntervalDays = ?, careIntervalDays = ?, notes = ?, updatedAt = ?
        WHERE id = ?`,
      merged.name,
      merged.plantType,
      merged.plantingMethod,
      merged.locationType,
      merged.sunRequirement,
      merged.waterSensitivity,
      merged.establishmentDays,
      merged.wateringPhase1Days,
      merged.wateringPhase1IntervalDays,
      merged.wateringPhase2Days,
      merged.wateringPhase2IntervalDays,
      merged.wateringAfterEstablishmentIntervalDays,
      merged.wateringCheckFrequencyDays,
      merged.soilMoistureRule,
      merged.edible ? 1 : 0,
      merged.isHarvestable ? 1 : 0,
      merged.germinationDaysMin,
      merged.germinationDaysMax,
      merged.germinationMoistureCritical ? 1 : 0,
      merged.harvestStartDays,
      merged.harvestFrequencyDays,
      merged.maxHarvestPercent,
      merged.cutMethodNotes,
      merged.maintenanceTaskType,
      merged.maintenanceFrequencyDays,
      merged.seasonalTaskMonth,
      merged.seasonalTaskType,
      merged.seasonalTaskNotes,
      merged.propagationDays ?? 0,
      merged.maturityDays ?? 0,
      merged.maintenanceStartDays ?? 0,
      merged.harvestEndDays ?? 0,
      merged.wateringIntervalDays ?? 2,
      merged.careIntervalDays ?? 7,
      merged.notes,
      merged.updatedAt,
      templateId
    );
    await db.runAsync(
      `DELETE FROM generated_tasks
        WHERE sourceType = 'plant_batch'
          AND status = 'pending'
          AND sourceId IN (SELECT id FROM plant_batches WHERE templateId = ?)`,
      templateId
    );
    await db.execAsync("COMMIT");
  } catch (error) {
    await db.execAsync("ROLLBACK");
    throw error;
  }

  await regenerateUpcomingTasks(30);
  return merged;
}

export async function addPlantBatch(input: NewPlantBatch) {
  const db = await getDb();
  const now = new Date().toISOString();
  const batch: PlantBatch = { ...input, id: createId("batch"), createdAt: now, updatedAt: now };
  await db.runAsync(
    `INSERT INTO plant_batches (id, templateId, name, startDate, location, notes, createdAt, updatedAt)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    batch.id,
    batch.templateId,
    batch.name,
    batch.startDate,
    batch.location,
    batch.notes,
    batch.createdAt,
    batch.updatedAt
  );
  await regenerateUpcomingTasks(30);
  return batch;
}

export async function updatePlantBatch(batchId: string, patch: Partial<NewPlantBatch>) {
  const db = await getDb();
  const current = await db.getFirstAsync<PlantBatch>("SELECT * FROM plant_batches WHERE id = ?", batchId);
  if (!current) {
    throw new Error("Plant not found");
  }

  const merged: PlantBatch = {
    ...current,
    ...patch,
    id: batchId,
    updatedAt: new Date().toISOString()
  };

  await db.execAsync("BEGIN TRANSACTION");
  try {
    await db.runAsync(
      `UPDATE plant_batches
        SET templateId = ?, name = ?, startDate = ?, location = ?, notes = ?, updatedAt = ?
        WHERE id = ?`,
      merged.templateId,
      merged.name,
      merged.startDate,
      merged.location,
      merged.notes,
      merged.updatedAt,
      batchId
    );
    await db.runAsync(
      "DELETE FROM generated_tasks WHERE sourceType = 'plant_batch' AND sourceId = ? AND status = 'pending'",
      batchId
    );
    await db.execAsync("COMMIT");
  } catch (error) {
    await db.execAsync("ROLLBACK");
    throw error;
  }

  await regenerateUpcomingTasks(30);
  return merged;
}

export async function listPlantBatches() {
  const db = await getDb();
  return db.getAllAsync<PlantBatch>("SELECT * FROM plant_batches ORDER BY startDate DESC");
}

export async function addSupplement(input: NewSupplement) {
  const db = await getDb();
  const now = new Date().toISOString();
  const supplement: Supplement = normalizeSupplement({ ...input, id: createId("supplement"), createdAt: now, updatedAt: now });
  await db.runAsync(
    `INSERT INTO supplements
      (id, name, dose, doseAmount, doseUnit, brandProduct, form, timeOfDay, recurrence, frequency, daysOfWeek, foodRule, interactionSpacing, startDate, endDate, status, reasonGoal, relatedBiomarkers, notes, active, createdAt, updatedAt)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    supplement.id,
    supplement.name,
    supplement.dose,
    supplement.doseAmount,
    supplement.doseUnit,
    supplement.brandProduct,
    supplement.form,
    supplement.timeOfDay,
    supplement.recurrence,
    supplement.frequency,
    supplement.daysOfWeek,
    supplement.foodRule,
    supplement.interactionSpacing,
    supplement.startDate,
    supplement.endDate,
    supplement.status,
    supplement.reasonGoal,
    supplement.relatedBiomarkers,
    supplement.notes,
    supplement.active ? 1 : 0,
    supplement.createdAt,
    supplement.updatedAt
  );
  await regenerateUpcomingTasks(30);
  return supplement;
}

export async function deleteSupplement(supplementId: string) {
  const db = await getDb();
  await db.execAsync("BEGIN TRANSACTION");
  try {
    await db.runAsync("DELETE FROM generated_tasks WHERE sourceType = 'supplement' AND sourceId = ?", supplementId);
    await db.runAsync("DELETE FROM supplements WHERE id = ?", supplementId);
    await db.execAsync("COMMIT");
  } catch (error) {
    await db.execAsync("ROLLBACK");
    throw error;
  }
}

export async function updateSupplement(supplementId: string, patch: Partial<NewSupplement>) {
  const db = await getDb();
  const current = await db.getFirstAsync<DbSupplement>("SELECT * FROM supplements WHERE id = ?", supplementId);
  if (!current) {
    throw new Error("Supplement not found");
  }
  const now = new Date().toISOString();
  const normalizedCurrent = normalizeSupplement({ ...current, active: Boolean(current.active) });
  const merged = normalizeSupplement({
    ...normalizedCurrent,
    ...patch,
    id: supplementId,
    updatedAt: now
  });

  await db.execAsync("BEGIN TRANSACTION");
  try {
    await db.runAsync(
      `UPDATE supplements
        SET name = ?, dose = ?, doseAmount = ?, doseUnit = ?, brandProduct = ?, form = ?, timeOfDay = ?, recurrence = ?, frequency = ?, daysOfWeek = ?, foodRule = ?, interactionSpacing = ?, startDate = ?, endDate = ?, status = ?, reasonGoal = ?, relatedBiomarkers = ?, notes = ?, active = ?, updatedAt = ?
        WHERE id = ?`,
      merged.name,
      merged.dose,
      merged.doseAmount,
      merged.doseUnit,
      merged.brandProduct,
      merged.form,
      merged.timeOfDay,
      merged.recurrence,
      merged.frequency,
      merged.daysOfWeek,
      merged.foodRule,
      merged.interactionSpacing,
      merged.startDate,
      merged.endDate,
      merged.status,
      merged.reasonGoal,
      merged.relatedBiomarkers,
      merged.notes,
      merged.active ? 1 : 0,
      merged.updatedAt,
      supplementId
    );

    await db.runAsync(
      "DELETE FROM generated_tasks WHERE sourceType = 'supplement' AND sourceId = ? AND status = 'pending'",
      supplementId
    );
    await db.execAsync("COMMIT");
  } catch (error) {
    await db.execAsync("ROLLBACK");
    throw error;
  }

  await regenerateUpcomingTasks(30);
  return merged;
}

export async function listSupplements() {
  const db = await getDb();
  const rows = await db.getAllAsync<DbSupplement>("SELECT * FROM supplements ORDER BY timeOfDay ASC");
  return rows.map((row) => normalizeSupplement({ ...row, active: Boolean(row.active) }));
}

export async function regenerateUpcomingTasks(daysAhead: number) {
  const db = await getDb();
  const [templates, batches, supplements] = await Promise.all([getPlantTemplates(), listPlantBatches(), listSupplements()]);
  const templateById = new Map(templates.map((template) => [template.id, template]));
  const generated: GeneratedTask[] = [];

  for (const batch of batches) {
    const template = templateById.get(batch.templateId);
    if (template) {
      generated.push(...buildPlantTasks({ batch, template, fromDate: todayKey(), daysAhead }));
    }
  }

  for (const supplement of supplements.filter((item) => item.active && !["paused", "stopped"].includes(item.status))) {
    generated.push(...buildSupplementTasks(supplement, daysAhead));
  }

  for (const task of generated) {
    await db.runAsync(
      `INSERT OR IGNORE INTO generated_tasks
        (id, calendarType, sourceType, sourceId, taskType, title, detail, dueAt, status, notificationId, createdAt, updatedAt)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      task.id,
      task.calendarType,
      task.sourceType,
      task.sourceId,
      task.taskType,
      task.title,
      task.detail,
      task.dueAt,
      task.status,
      task.notificationId,
      task.createdAt,
      task.updatedAt
    );
  }
}

export async function getTodayTasks() {
  const db = await getDb();
  const start = new Date();
  start.setHours(0, 0, 0, 0);
  const end = new Date(start);
  end.setDate(end.getDate() + 1);
  return db.getAllAsync<GeneratedTask>(
    `SELECT * FROM generated_tasks
      WHERE dueAt >= ? AND dueAt < ?
      ORDER BY dueAt ASC`,
    start.toISOString(),
    end.toISOString()
  );
}

export async function getTasksForDate(dateKey: string) {
  const db = await getDb();
  const start = new Date(`${dateKey}T00:00:00`);
  const end = new Date(start);
  end.setDate(end.getDate() + 1);
  return db.getAllAsync<GeneratedTask>(
    `SELECT * FROM generated_tasks
      WHERE dueAt >= ? AND dueAt < ?
      ORDER BY dueAt ASC`,
    start.toISOString(),
    end.toISOString()
  );
}

export async function getPendingCountsForDateRange(startDateKey: string, endDateKey: string) {
  const db = await getDb();
  const start = new Date(`${startDateKey}T00:00:00`);
  const end = new Date(`${endDateKey}T00:00:00`);
  end.setDate(end.getDate() + 1);
  return db.getAllAsync<{ dateKey: string; pendingCount: number }>(
    `SELECT substr(dueAt, 1, 10) AS dateKey, COUNT(*) AS pendingCount
      FROM generated_tasks
      WHERE status = 'pending' AND dueAt >= ? AND dueAt < ?
      GROUP BY substr(dueAt, 1, 10)`,
    start.toISOString(),
    end.toISOString()
  );
}

export async function getPendingTasksForDateRange(startDateKey: string, endDateKey: string) {
  const db = await getDb();
  const start = new Date(`${startDateKey}T00:00:00`);
  const end = new Date(`${endDateKey}T00:00:00`);
  end.setDate(end.getDate() + 1);
  return db.getAllAsync<GeneratedTask>(
    `SELECT * FROM generated_tasks
      WHERE status = 'pending' AND dueAt >= ? AND dueAt < ?
      ORDER BY dueAt ASC`,
    start.toISOString(),
    end.toISOString()
  );
}

export async function getPendingUpcomingTasks(limit = 40) {
  const db = await getDb();
  return db.getAllAsync<GeneratedTask>(
    `SELECT * FROM generated_tasks
      WHERE status = 'pending' AND dueAt >= ?
      ORDER BY dueAt ASC
      LIMIT ?`,
    new Date().toISOString(),
    limit
  );
}

export async function setTaskNotificationId(taskId: string, notificationId: string | null) {
  const db = await getDb();
  await db.runAsync("UPDATE generated_tasks SET notificationId = ?, updatedAt = ? WHERE id = ?", notificationId, new Date().toISOString(), taskId);
}

export async function completeTask(taskId: string) {
  await markTask(taskId, "completed");
}

export async function skipTask(taskId: string) {
  await markTask(taskId, "skipped");
}

export async function delayTask(taskId: string, minutes = 30) {
  const db = await getDb();
  const task = await db.getFirstAsync<GeneratedTask>("SELECT * FROM generated_tasks WHERE id = ?", taskId);
  if (!task || task.status !== "pending") {
    return;
  }

  const now = new Date();
  const currentDue = new Date(task.dueAt);
  const base = currentDue.getTime() > now.getTime() ? currentDue : now;
  const delayed = new Date(base.getTime() + Math.max(1, minutes) * 60000).toISOString();

  await db.runAsync(
    "UPDATE generated_tasks SET dueAt = ?, notificationId = NULL, updatedAt = ? WHERE id = ?",
    delayed,
    new Date().toISOString(),
    taskId
  );
}

export async function getHistory(limit = 50) {
  const db = await getDb();
  return db.getAllAsync<TaskLog>("SELECT * FROM task_logs ORDER BY createdAt DESC LIMIT ?", limit);
}

async function markTask(taskId: string, action: TaskLog["action"]) {
  const db = await getDb();
  const task = await db.getFirstAsync<GeneratedTask>("SELECT * FROM generated_tasks WHERE id = ?", taskId);
  if (!task) {
    return;
  }
  const now = new Date().toISOString();
  await db.runAsync("UPDATE generated_tasks SET status = ?, updatedAt = ? WHERE id = ?", action === "completed" ? "completed" : "skipped", now, taskId);
  await db.runAsync(
    "INSERT INTO task_logs (id, taskId, taskTitle, action, createdAt) VALUES (?, ?, ?, ?, ?)",
    createId("log"),
    taskId,
    task.title,
    action,
    now
  );
}

export async function exportBackupBundle(): Promise<BackupBundle> {
  const db = await getDb();
  const [plantTemplates, plantBatches, supplements, generatedTasks, taskLogs] = await Promise.all([
    db.getAllAsync<PlantTemplate>("SELECT * FROM plant_templates"),
    db.getAllAsync<PlantBatch>("SELECT * FROM plant_batches"),
    listSupplements(),
    db.getAllAsync<GeneratedTask>("SELECT * FROM generated_tasks"),
    db.getAllAsync<TaskLog>("SELECT * FROM task_logs")
  ]);

  return {
    version: 1,
    exportedAt: new Date().toISOString(),
    plantTemplates,
    plantBatches,
    supplements,
    generatedTasks,
    taskLogs
  };
}

export async function importBackupBundle(bundle: BackupBundle) {
  if (bundle.version !== 1) {
    throw new Error(`Unsupported backup version: ${bundle.version}`);
  }
  const db = await getDb();
  await db.execAsync("BEGIN TRANSACTION");
  try {
    await db.execAsync(`
      DELETE FROM task_logs;
      DELETE FROM generated_tasks;
      DELETE FROM supplements;
      DELETE FROM plant_batches;
      DELETE FROM plant_templates;
    `);

    for (const item of bundle.plantTemplates) {
      const normalized = normalizeTemplate(item);
      await db.runAsync(
        `INSERT INTO plant_templates
          (id, name, plantType, plantingMethod, locationType, sunRequirement, waterSensitivity, establishmentDays, wateringPhase1Days, wateringPhase1IntervalDays, wateringPhase2Days, wateringPhase2IntervalDays, wateringAfterEstablishmentIntervalDays, wateringCheckFrequencyDays, soilMoistureRule, edible, isHarvestable, germinationDaysMin, germinationDaysMax, germinationMoistureCritical, harvestStartDays, harvestFrequencyDays, maxHarvestPercent, cutMethodNotes, maintenanceTaskType, maintenanceFrequencyDays, seasonalTaskMonth, seasonalTaskType, seasonalTaskNotes, propagationDays, maturityDays, maintenanceStartDays, harvestEndDays, wateringIntervalDays, careIntervalDays, notes, createdAt, updatedAt)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        normalized.id,
        normalized.name,
        normalized.plantType,
        normalized.plantingMethod,
        normalized.locationType,
        normalized.sunRequirement,
        normalized.waterSensitivity,
        normalized.establishmentDays,
        normalized.wateringPhase1Days,
        normalized.wateringPhase1IntervalDays,
        normalized.wateringPhase2Days,
        normalized.wateringPhase2IntervalDays,
        normalized.wateringAfterEstablishmentIntervalDays,
        normalized.wateringCheckFrequencyDays,
        normalized.soilMoistureRule,
        normalized.edible ? 1 : 0,
        normalized.isHarvestable ? 1 : 0,
        normalized.germinationDaysMin,
        normalized.germinationDaysMax,
        normalized.germinationMoistureCritical ? 1 : 0,
        normalized.harvestStartDays,
        normalized.harvestFrequencyDays,
        normalized.maxHarvestPercent,
        normalized.cutMethodNotes,
        normalized.maintenanceTaskType,
        normalized.maintenanceFrequencyDays,
        normalized.seasonalTaskMonth,
        normalized.seasonalTaskType,
        normalized.seasonalTaskNotes,
        normalized.propagationDays ?? 0,
        normalized.maturityDays ?? 0,
        normalized.maintenanceStartDays ?? 0,
        normalized.harvestEndDays ?? 0,
        normalized.wateringIntervalDays ?? 2,
        normalized.careIntervalDays ?? 7,
        normalized.notes,
        normalized.createdAt,
        normalized.updatedAt
      );
    }

    for (const item of bundle.plantBatches) {
      await db.runAsync(
        `INSERT INTO plant_batches (id, templateId, name, startDate, location, notes, createdAt, updatedAt)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
        item.id,
        item.templateId,
        item.name,
        item.startDate,
        item.location,
        item.notes,
        item.createdAt,
        item.updatedAt
      );
    }

    for (const item of bundle.supplements) {
      const normalized = normalizeSupplement(item);
      await db.runAsync(
        `INSERT INTO supplements
          (id, name, dose, doseAmount, doseUnit, brandProduct, form, timeOfDay, recurrence, frequency, daysOfWeek, foodRule, interactionSpacing, startDate, endDate, status, reasonGoal, relatedBiomarkers, notes, active, createdAt, updatedAt)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        normalized.id,
        normalized.name,
        normalized.dose,
        normalized.doseAmount,
        normalized.doseUnit,
        normalized.brandProduct,
        normalized.form,
        normalized.timeOfDay,
        normalized.recurrence,
        normalized.frequency,
        normalized.daysOfWeek,
        normalized.foodRule,
        normalized.interactionSpacing,
        normalized.startDate,
        normalized.endDate,
        normalized.status,
        normalized.reasonGoal,
        normalized.relatedBiomarkers,
        normalized.notes,
        normalized.active ? 1 : 0,
        normalized.createdAt,
        normalized.updatedAt
      );
    }

    for (const item of bundle.generatedTasks) {
      await db.runAsync(
        `INSERT INTO generated_tasks
          (id, calendarType, sourceType, sourceId, taskType, title, detail, dueAt, status, notificationId, createdAt, updatedAt)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        item.id,
        item.calendarType,
        item.sourceType,
        item.sourceId,
        item.taskType,
        item.title,
        item.detail,
        item.dueAt,
        item.status,
        item.notificationId,
        item.createdAt,
        item.updatedAt
      );
    }

    for (const item of bundle.taskLogs) {
      await db.runAsync(
        "INSERT INTO task_logs (id, taskId, taskTitle, action, createdAt) VALUES (?, ?, ?, ?, ?)",
        item.id,
        item.taskId,
        item.taskTitle,
        item.action,
        item.createdAt
      );
    }
    await db.execAsync("COMMIT");
  } catch (error) {
    await db.execAsync("ROLLBACK");
    throw error;
  }
}

function normalizeTemplate(template: DbPlantTemplate | PlantTemplate): PlantTemplate {
  return {
    ...template,
    plantType: template.plantType ?? "herb",
    plantingMethod: template.plantingMethod ?? "transplant",
    locationType: template.locationType ?? "ground_backyard",
    sunRequirement: template.sunRequirement ?? "part_sun",
    waterSensitivity: template.waterSensitivity ?? "moderate",
    establishmentDays: template.establishmentDays ?? 42,
    wateringPhase1Days: template.wateringPhase1Days ?? 14,
    wateringPhase1IntervalDays: template.wateringPhase1IntervalDays ?? 1,
    wateringPhase2Days: template.wateringPhase2Days ?? 30,
    wateringPhase2IntervalDays: template.wateringPhase2IntervalDays ?? 2,
    wateringAfterEstablishmentIntervalDays: template.wateringAfterEstablishmentIntervalDays ?? 7,
    wateringCheckFrequencyDays: template.wateringCheckFrequencyDays ?? 1,
    soilMoistureRule: template.soilMoistureRule ?? "",
    edible: Boolean(template.edible ?? true),
    isHarvestable: Boolean(template.isHarvestable ?? true),
    germinationDaysMin: template.germinationDaysMin ?? 0,
    germinationDaysMax: template.germinationDaysMax ?? 0,
    germinationMoistureCritical: Boolean(template.germinationMoistureCritical ?? false),
    harvestStartDays: template.harvestStartDays ?? 0,
    harvestFrequencyDays: template.harvestFrequencyDays ?? 7,
    maxHarvestPercent: template.maxHarvestPercent ?? 30,
    cutMethodNotes: template.cutMethodNotes ?? "",
    maintenanceTaskType: template.maintenanceTaskType ?? "check pests",
    maintenanceFrequencyDays: template.maintenanceFrequencyDays ?? 14,
    seasonalTaskMonth: template.seasonalTaskMonth ?? 0,
    seasonalTaskType: template.seasonalTaskType ?? "",
    seasonalTaskNotes: template.seasonalTaskNotes ?? "",
    propagationDays: template.propagationDays ?? 0,
    maturityDays: template.maturityDays ?? 0,
    maintenanceStartDays: template.maintenanceStartDays ?? 0,
    harvestEndDays: template.harvestEndDays ?? 0,
    wateringIntervalDays: template.wateringIntervalDays ?? 2,
    careIntervalDays: template.careIntervalDays ?? 7
  };
}

function normalizeSupplement(supplement: Supplement): Supplement {
  const doseAmount = supplement.doseAmount ?? "";
  const doseUnit = supplement.doseUnit ?? "";
  const dose = supplement.dose?.trim() || [doseAmount, doseUnit].filter(Boolean).join(" ").trim();
  return {
    ...supplement,
    dose,
    doseAmount,
    doseUnit,
    brandProduct: supplement.brandProduct ?? "",
    form: supplement.form ?? "",
    frequency: supplement.frequency ?? "daily",
    daysOfWeek: supplement.daysOfWeek ?? "",
    interactionSpacing: supplement.interactionSpacing ?? "",
    startDate: supplement.startDate ?? "",
    endDate: supplement.endDate ?? "",
    status: supplement.status ?? (supplement.active ? "active" : "paused"),
    reasonGoal: supplement.reasonGoal ?? "",
    relatedBiomarkers: supplement.relatedBiomarkers ?? "",
    recurrence: "daily",
    active: Boolean(supplement.active)
  };
}
