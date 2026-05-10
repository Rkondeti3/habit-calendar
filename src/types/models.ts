export type CalendarType = "garden" | "supplements";

export type TaskStatus = "pending" | "completed" | "skipped" | "missed";

export type PlantType =
  | "herb"
  | "vegetable"
  | "flower_annual"
  | "perennial"
  | "shrub"
  | "tree"
  | "groundcover";

export type PlantingMethod = "seed" | "starter_plant" | "transplant" | "established_existing" | "volunteer_wild";

export type PlantLocationType =
  | "container"
  | "raised_bed"
  | "ground_front_yard"
  | "ground_backyard"
  | "shade_bed"
  | "full_sun_bed";

export type SunRequirement = "full_sun" | "part_sun" | "part_shade" | "shade";

export type WaterSensitivity = "drought_tolerant" | "moderate" | "moisture_loving" | "container_dries_fast";

export type SupplementStatus = "active" | "paused" | "stopped" | "trial" | "as_needed";
export type SupplementFrequency = "daily" | "every_other_day" | "twice_weekly" | "weekly" | "specific_days" | "as_needed";

export type PlantTemplate = {
  id: string;
  name: string;
  plantType: PlantType;
  plantingMethod: PlantingMethod;
  locationType: PlantLocationType;
  sunRequirement: SunRequirement;
  waterSensitivity: WaterSensitivity;
  establishmentDays: number;
  wateringPhase1Days: number;
  wateringPhase1IntervalDays: number;
  wateringPhase2Days: number;
  wateringPhase2IntervalDays: number;
  wateringAfterEstablishmentIntervalDays: number;
  wateringCheckFrequencyDays: number;
  soilMoistureRule: string;
  edible: boolean;
  isHarvestable: boolean;
  germinationDaysMin: number;
  germinationDaysMax: number;
  germinationMoistureCritical: boolean;
  harvestStartDays: number;
  harvestFrequencyDays: number;
  maxHarvestPercent: number;
  cutMethodNotes: string;
  maintenanceTaskType: string;
  maintenanceFrequencyDays: number;
  seasonalTaskMonth: number;
  seasonalTaskType: string;
  seasonalTaskNotes: string;
  notes: string;
  propagationDays?: number;
  maturityDays?: number;
  maintenanceStartDays?: number;
  harvestEndDays?: number;
  wateringIntervalDays?: number;
  careIntervalDays?: number;
  createdAt: string;
  updatedAt: string;
};

export type PlantBatch = {
  id: string;
  templateId: string;
  name: string;
  startDate: string;
  location: string;
  notes: string;
  createdAt: string;
  updatedAt: string;
};

export type Supplement = {
  id: string;
  name: string;
  dose: string;
  doseAmount: string;
  doseUnit: string;
  brandProduct: string;
  form: string;
  timeOfDay: string;
  recurrence: "daily";
  frequency: SupplementFrequency;
  daysOfWeek: string;
  foodRule: string;
  interactionSpacing: string;
  startDate: string;
  endDate: string;
  status: SupplementStatus;
  reasonGoal: string;
  relatedBiomarkers: string;
  notes: string;
  active: boolean;
  createdAt: string;
  updatedAt: string;
};

export type GeneratedTask = {
  id: string;
  calendarType: CalendarType;
  sourceType: "plant_batch" | "supplement";
  sourceId: string;
  taskType: string;
  title: string;
  detail: string;
  dueAt: string;
  status: TaskStatus;
  notificationId: string | null;
  createdAt: string;
  updatedAt: string;
};

export type TaskLog = {
  id: string;
  taskId: string;
  taskTitle: string;
  action: "completed" | "skipped" | "missed";
  createdAt: string;
};

export type BackupBundle = {
  version: 1;
  exportedAt: string;
  plantTemplates: PlantTemplate[];
  plantBatches: PlantBatch[];
  supplements: Supplement[];
  generatedTasks: GeneratedTask[];
  taskLogs: TaskLog[];
};

export type NewPlantTemplate = Omit<PlantTemplate, "id" | "createdAt" | "updatedAt">;
export type NewPlantBatch = Omit<PlantBatch, "id" | "createdAt" | "updatedAt">;
export type NewSupplement = Omit<Supplement, "id" | "createdAt" | "updatedAt">;
