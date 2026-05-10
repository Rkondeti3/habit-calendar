import * as SQLite from "expo-sqlite";

let dbPromise: Promise<SQLite.SQLiteDatabase> | null = null;

export function getDb() {
  if (!dbPromise) {
    dbPromise = SQLite.openDatabaseAsync("habit-calendar.db");
  }
  return dbPromise;
}

export async function initDatabase() {
  const db = await getDb();
  await db.execAsync(`
    PRAGMA journal_mode = WAL;

    CREATE TABLE IF NOT EXISTS plant_templates (
      id TEXT PRIMARY KEY NOT NULL,
      name TEXT NOT NULL,
      propagationDays INTEGER NOT NULL,
      maturityDays INTEGER NOT NULL,
      maintenanceStartDays INTEGER NOT NULL,
      harvestStartDays INTEGER NOT NULL,
      harvestEndDays INTEGER NOT NULL,
      wateringIntervalDays INTEGER NOT NULL,
      careIntervalDays INTEGER NOT NULL,
      notes TEXT NOT NULL,
      createdAt TEXT NOT NULL,
      updatedAt TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS plant_batches (
      id TEXT PRIMARY KEY NOT NULL,
      templateId TEXT NOT NULL,
      name TEXT NOT NULL,
      startDate TEXT NOT NULL,
      location TEXT NOT NULL,
      notes TEXT NOT NULL,
      createdAt TEXT NOT NULL,
      updatedAt TEXT NOT NULL,
      FOREIGN KEY (templateId) REFERENCES plant_templates(id)
    );

    CREATE TABLE IF NOT EXISTS supplements (
      id TEXT PRIMARY KEY NOT NULL,
      name TEXT NOT NULL,
      dose TEXT NOT NULL,
      doseAmount TEXT NOT NULL DEFAULT '',
      doseUnit TEXT NOT NULL DEFAULT '',
      brandProduct TEXT NOT NULL DEFAULT '',
      form TEXT NOT NULL DEFAULT '',
      timeOfDay TEXT NOT NULL,
      recurrence TEXT NOT NULL,
      frequency TEXT NOT NULL DEFAULT 'daily',
      daysOfWeek TEXT NOT NULL DEFAULT '',
      foodRule TEXT NOT NULL,
      interactionSpacing TEXT NOT NULL DEFAULT '',
      startDate TEXT NOT NULL DEFAULT '',
      endDate TEXT NOT NULL DEFAULT '',
      status TEXT NOT NULL DEFAULT 'active',
      reasonGoal TEXT NOT NULL DEFAULT '',
      relatedBiomarkers TEXT NOT NULL DEFAULT '',
      notes TEXT NOT NULL,
      active INTEGER NOT NULL,
      createdAt TEXT NOT NULL,
      updatedAt TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS generated_tasks (
      id TEXT PRIMARY KEY NOT NULL,
      calendarType TEXT NOT NULL,
      sourceType TEXT NOT NULL,
      sourceId TEXT NOT NULL,
      taskType TEXT NOT NULL,
      title TEXT NOT NULL,
      detail TEXT NOT NULL,
      dueAt TEXT NOT NULL,
      status TEXT NOT NULL,
      notificationId TEXT,
      createdAt TEXT NOT NULL,
      updatedAt TEXT NOT NULL
    );

    CREATE UNIQUE INDEX IF NOT EXISTS generated_tasks_unique_source_due
      ON generated_tasks(sourceType, sourceId, taskType, dueAt);

    CREATE INDEX IF NOT EXISTS generated_tasks_due_idx ON generated_tasks(dueAt);

    CREATE TABLE IF NOT EXISTS task_logs (
      id TEXT PRIMARY KEY NOT NULL,
      taskId TEXT NOT NULL,
      taskTitle TEXT NOT NULL,
      action TEXT NOT NULL,
      createdAt TEXT NOT NULL
    );
  `);

  await ensurePlantProfileColumns(db);
  await ensureSupplementColumns(db);
}

async function ensurePlantProfileColumns(db: SQLite.SQLiteDatabase) {
  const columns: Array<{ name: string; type: string; defaultSql: string }> = [
    { name: "plantType", type: "TEXT", defaultSql: "'herb'" },
    { name: "plantingMethod", type: "TEXT", defaultSql: "'transplant'" },
    { name: "locationType", type: "TEXT", defaultSql: "'ground_backyard'" },
    { name: "sunRequirement", type: "TEXT", defaultSql: "'part_sun'" },
    { name: "waterSensitivity", type: "TEXT", defaultSql: "'moderate'" },
    { name: "establishmentDays", type: "INTEGER", defaultSql: "42" },
    { name: "wateringPhase1Days", type: "INTEGER", defaultSql: "14" },
    { name: "wateringPhase1IntervalDays", type: "INTEGER", defaultSql: "1" },
    { name: "wateringPhase2Days", type: "INTEGER", defaultSql: "30" },
    { name: "wateringPhase2IntervalDays", type: "INTEGER", defaultSql: "2" },
    { name: "wateringAfterEstablishmentIntervalDays", type: "INTEGER", defaultSql: "7" },
    { name: "wateringCheckFrequencyDays", type: "INTEGER", defaultSql: "1" },
    { name: "soilMoistureRule", type: "TEXT", defaultSql: "''" },
    { name: "edible", type: "INTEGER", defaultSql: "1" },
    { name: "isHarvestable", type: "INTEGER", defaultSql: "1" },
    { name: "germinationDaysMin", type: "INTEGER", defaultSql: "0" },
    { name: "germinationDaysMax", type: "INTEGER", defaultSql: "0" },
    { name: "germinationMoistureCritical", type: "INTEGER", defaultSql: "0" },
    { name: "harvestFrequencyDays", type: "INTEGER", defaultSql: "7" },
    { name: "maxHarvestPercent", type: "INTEGER", defaultSql: "30" },
    { name: "cutMethodNotes", type: "TEXT", defaultSql: "''" },
    { name: "maintenanceTaskType", type: "TEXT", defaultSql: "'check pests'" },
    { name: "maintenanceFrequencyDays", type: "INTEGER", defaultSql: "14" },
    { name: "seasonalTaskMonth", type: "INTEGER", defaultSql: "0" },
    { name: "seasonalTaskType", type: "TEXT", defaultSql: "''" },
    { name: "seasonalTaskNotes", type: "TEXT", defaultSql: "''" }
  ];

  for (const column of columns) {
    try {
      await db.execAsync(
        `ALTER TABLE plant_templates ADD COLUMN ${column.name} ${column.type} NOT NULL DEFAULT ${column.defaultSql};`
      );
    } catch {
      // Column already exists on upgraded installs.
    }
  }
}

async function ensureSupplementColumns(db: SQLite.SQLiteDatabase) {
  const columns: Array<{ name: string; type: string; defaultSql: string }> = [
    { name: "doseAmount", type: "TEXT", defaultSql: "''" },
    { name: "doseUnit", type: "TEXT", defaultSql: "''" },
    { name: "brandProduct", type: "TEXT", defaultSql: "''" },
    { name: "form", type: "TEXT", defaultSql: "''" },
    { name: "frequency", type: "TEXT", defaultSql: "'daily'" },
    { name: "daysOfWeek", type: "TEXT", defaultSql: "''" },
    { name: "interactionSpacing", type: "TEXT", defaultSql: "''" },
    { name: "startDate", type: "TEXT", defaultSql: "''" },
    { name: "endDate", type: "TEXT", defaultSql: "''" },
    { name: "status", type: "TEXT", defaultSql: "'active'" },
    { name: "reasonGoal", type: "TEXT", defaultSql: "''" },
    { name: "relatedBiomarkers", type: "TEXT", defaultSql: "''" }
  ];

  for (const column of columns) {
    try {
      await db.execAsync(
        `ALTER TABLE supplements ADD COLUMN ${column.name} ${column.type} NOT NULL DEFAULT ${column.defaultSql};`
      );
    } catch {
      // Column already exists on upgraded installs.
    }
  }
}
