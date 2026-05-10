import { MaterialCommunityIcons } from "@expo/vector-icons";
import * as Notifications from "expo-notifications";
import { StatusBar as ExpoStatusBar } from "expo-status-bar";
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Modal,
  Platform,
  Pressable,
  StatusBar as RNStatusBar,
  ScrollView,
  SafeAreaView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  View
} from "react-native";

import { initDatabase } from "./src/data/database";
import {
  addPlantBatch,
  addPlantTemplate,
  addSupplement,
  completeTask,
  delayTask,
  deleteSupplement,
  exportBackupBundle,
  getHistory,
  getPendingTasksForDateRange,
  getPlantTemplates,
  getTasksForDate,
  importBackupBundle,
  listPlantBatches,
  listSupplements,
  regenerateUpcomingTasks,
  updatePlantBatch,
  updatePlantTemplate,
  updateSupplement,
  skipTask
} from "./src/data/repository";
import {
  NOTIFICATION_ACTION_COMPLETE,
  NOTIFICATION_ACTION_DELAY,
  scheduleUpcomingNotifications
} from "./src/notifications/notifications";
import { useDriveBackup } from "./src/services/driveBackup";
import { parsePlantImport } from "./src/services/plantImport";
import { parseSupplementImport } from "./src/services/supplementImport";
import { fetchWeeklyWeather, type WeatherDay } from "./src/services/weather";
import type {
  CalendarType,
  GeneratedTask,
  NewPlantTemplate,
  NewSupplement,
  PlantBatch,
  PlantLocationType,
  PlantType,
  PlantingMethod,
  PlantTemplate,
  SupplementFrequency,
  SupplementStatus,
  Supplement,
  SunRequirement,
  TaskLog,
  WaterSensitivity
} from "./src/types/models";
import { addDays, formatDateTime, parseDateKey, todayKey, toDateKey } from "./src/utils/date";

type ViewMode = "today" | "add" | "plants" | "supplements" | "history" | "backup";
type DaySection = "morning" | "afternoon" | "evening";
const RAIN_SKIP_THRESHOLD = 55;
const DATE_STRIP_DAYS_BEFORE = 14;
const DATE_STRIP_DAYS_AFTER = 14;
const DATE_STRIP_CARD_WIDTH = 56;
const DATE_STRIP_CARD_GAP = 6;

const calendarLabels: Record<CalendarType, string> = {
  garden: "Garden",
  supplements: "Supplements"
};

const plantTypeOptions: Array<{ value: PlantType; label: string }> = [
  { value: "herb", label: "Herb" },
  { value: "vegetable", label: "Vegetable" },
  { value: "flower_annual", label: "Flower/annual" },
  { value: "perennial", label: "Perennial" },
  { value: "shrub", label: "Shrub" },
  { value: "tree", label: "Tree" },
  { value: "groundcover", label: "Groundcover" }
];

const plantingMethodOptions: Array<{ value: PlantingMethod; label: string }> = [
  { value: "seed", label: "Seed" },
  { value: "starter_plant", label: "Starter plant" },
  { value: "transplant", label: "Transplant" },
  { value: "established_existing", label: "Established" },
  { value: "volunteer_wild", label: "Volunteer/wild" }
];

const locationTypeOptions: Array<{ value: PlantLocationType; label: string }> = [
  { value: "container", label: "Container" },
  { value: "raised_bed", label: "Raised bed" },
  { value: "ground_front_yard", label: "Ground/front yard" },
  { value: "ground_backyard", label: "Ground/backyard" },
  { value: "shade_bed", label: "Shade bed" },
  { value: "full_sun_bed", label: "Full sun bed" }
];

const sunRequirementOptions: Array<{ value: SunRequirement; label: string }> = [
  { value: "full_sun", label: "Full sun" },
  { value: "part_sun", label: "Part sun" },
  { value: "part_shade", label: "Part shade" },
  { value: "shade", label: "Shade" }
];

const waterSensitivityOptions: Array<{ value: WaterSensitivity; label: string }> = [
  { value: "drought_tolerant", label: "Drought tolerant" },
  { value: "moderate", label: "Moderate" },
  { value: "moisture_loving", label: "Moisture-loving" },
  { value: "container_dries_fast", label: "Container dries fast" }
];

const supplementStatusOptions: Array<{ value: SupplementStatus; label: string }> = [
  { value: "active", label: "Active" },
  { value: "paused", label: "Paused" },
  { value: "stopped", label: "Stopped" },
  { value: "trial", label: "Trial" },
  { value: "as_needed", label: "As-needed" }
];

const supplementFrequencyOptions: Array<{ value: SupplementFrequency; label: string }> = [
  { value: "daily", label: "Daily" },
  { value: "every_other_day", label: "Every other day" },
  { value: "twice_weekly", label: "2x/week" },
  { value: "weekly", label: "Weekly" },
  { value: "specific_days", label: "Specific days" },
  { value: "as_needed", label: "As-needed" }
];

const supplementImportExample = `{
  "supplements": [
    {
      "name": "Iron bisglycinate",
      "doseAmount": "25",
      "doseUnit": "mg",
      "frequency": "every other day",
      "time": "morning",
      "foodRule": "empty stomach",
      "startDate": "2026-04-25",
      "status": "active",
      "reasonGoal": "low ferritin",
      "relatedBiomarkers": "ferritin, iron saturation",
      "notes": "avoid coffee and calcium nearby"
    }
  ]
}`;

const plantImportExample = `{
  "homeLocation": "Scotch Plains, NJ",
  "plantProfiles": [
    {
      "name": "Peppermint",
      "plantType": "herb",
      "plantingMethod": "starter_plant",
      "locationType": "container",
      "sunRequirement": "part_sun",
      "waterSensitivity": "container_dries_fast"
    }
  ],
  "plants": [
    {
      "name": "Peppermint",
      "profileName": "Peppermint",
      "startDate": "2026-05-01",
      "location": "container",
      "notes": ""
    }
  ]
}`;

const emptyTemplate = {
  name: "",
  plantType: "herb" as PlantType,
  plantingMethod: "transplant" as PlantingMethod,
  locationType: "ground_backyard" as PlantLocationType,
  sunRequirement: "part_sun" as SunRequirement,
  waterSensitivity: "moderate" as WaterSensitivity,
  establishmentDays: "42",
  wateringPhase1Days: "14",
  wateringPhase1IntervalDays: "1",
  wateringPhase2Days: "30",
  wateringPhase2IntervalDays: "2",
  wateringAfterEstablishmentIntervalDays: "7",
  wateringCheckFrequencyDays: "1",
  soilMoistureRule: "",
  edible: true,
  isHarvestable: true,
  germinationDaysMin: "0",
  germinationDaysMax: "0",
  germinationMoistureCritical: false,
  harvestStartDays: "0",
  harvestFrequencyDays: "7",
  maxHarvestPercent: "30",
  cutMethodNotes: "",
  maintenanceTaskType: "check pests",
  maintenanceFrequencyDays: "14",
  seasonalTaskMonth: "0",
  seasonalTaskType: "",
  seasonalTaskNotes: "",
  careIntervalDays: "7",
  notes: ""
};

const emptyBatch = {
  templateId: "",
  name: "",
  startDate: todayKey(),
  location: "",
  notes: ""
};

const emptySupplement = {
  name: "",
  doseAmount: "",
  doseUnit: "mg",
  timeOfDay: "08:00",
  frequency: "daily" as SupplementFrequency,
  daysOfWeek: "mon,wed,fri",
  startDate: todayKey(),
  endDate: "",
  status: "active" as SupplementStatus,
  foodRule: "with food",
  interactionSpacing: "",
  reasonGoal: "",
  relatedBiomarkers: "",
  notes: ""
};

type SupplementFormState = typeof emptySupplement;
type PlantBatchFormState = typeof emptyBatch;
type PlantTemplateFormState = typeof emptyTemplate;

function templateToFormState(template: PlantTemplate): PlantTemplateFormState {
  return {
    name: template.name,
    plantType: template.plantType,
    plantingMethod: template.plantingMethod,
    locationType: template.locationType,
    sunRequirement: template.sunRequirement,
    waterSensitivity: template.waterSensitivity,
    establishmentDays: String(template.establishmentDays),
    wateringPhase1Days: String(template.wateringPhase1Days),
    wateringPhase1IntervalDays: String(template.wateringPhase1IntervalDays),
    wateringPhase2Days: String(template.wateringPhase2Days),
    wateringPhase2IntervalDays: String(template.wateringPhase2IntervalDays),
    wateringAfterEstablishmentIntervalDays: String(template.wateringAfterEstablishmentIntervalDays),
    wateringCheckFrequencyDays: String(template.wateringCheckFrequencyDays),
    soilMoistureRule: template.soilMoistureRule,
    edible: Boolean(template.edible),
    isHarvestable: Boolean(template.isHarvestable),
    germinationDaysMin: String(template.germinationDaysMin),
    germinationDaysMax: String(template.germinationDaysMax),
    germinationMoistureCritical: Boolean(template.germinationMoistureCritical),
    harvestStartDays: String(template.harvestStartDays),
    harvestFrequencyDays: String(template.harvestFrequencyDays),
    maxHarvestPercent: String(template.maxHarvestPercent),
    cutMethodNotes: template.cutMethodNotes,
    maintenanceTaskType: template.maintenanceTaskType,
    maintenanceFrequencyDays: String(template.maintenanceFrequencyDays),
    seasonalTaskMonth: String(template.seasonalTaskMonth),
    seasonalTaskType: template.seasonalTaskType,
    seasonalTaskNotes: template.seasonalTaskNotes,
    careIntervalDays: String(template.careIntervalDays ?? 7),
    notes: template.notes
  };
}

function templateInputFromForm(form: PlantTemplateFormState): NewPlantTemplate {
  return {
    name: form.name.trim(),
    plantType: form.plantType,
    plantingMethod: form.plantingMethod,
    locationType: form.locationType,
    sunRequirement: form.sunRequirement,
    waterSensitivity: form.waterSensitivity,
    establishmentDays: parsePositiveInt(form.establishmentDays, 42),
    wateringPhase1Days: parsePositiveInt(form.wateringPhase1Days, 14),
    wateringPhase1IntervalDays: parsePositiveInt(form.wateringPhase1IntervalDays, 1),
    wateringPhase2Days: parsePositiveInt(form.wateringPhase2Days, 30),
    wateringPhase2IntervalDays: parsePositiveInt(form.wateringPhase2IntervalDays, 2),
    wateringAfterEstablishmentIntervalDays: parsePositiveInt(form.wateringAfterEstablishmentIntervalDays, 7),
    wateringCheckFrequencyDays: parsePositiveInt(form.wateringCheckFrequencyDays, 1),
    soilMoistureRule: form.soilMoistureRule.trim(),
    edible: Boolean(form.edible),
    isHarvestable: Boolean(form.isHarvestable),
    germinationDaysMin: parsePositiveInt(form.germinationDaysMin, 0),
    germinationDaysMax: parsePositiveInt(form.germinationDaysMax, 0),
    germinationMoistureCritical: Boolean(form.germinationMoistureCritical),
    harvestStartDays: parseIntAllowNegative(form.harvestStartDays, 0),
    harvestFrequencyDays: parsePositiveInt(form.harvestFrequencyDays, 7),
    maxHarvestPercent: parsePositiveInt(form.maxHarvestPercent, 30),
    cutMethodNotes: form.cutMethodNotes.trim(),
    maintenanceTaskType: form.maintenanceTaskType.trim() || "check pests",
    maintenanceFrequencyDays: parsePositiveInt(form.maintenanceFrequencyDays, 14),
    seasonalTaskMonth: parseSeasonalMonth(form.seasonalTaskMonth),
    seasonalTaskType: form.seasonalTaskType.trim(),
    seasonalTaskNotes: form.seasonalTaskNotes.trim(),
    propagationDays: 0,
    maturityDays: 0,
    maintenanceStartDays: 0,
    harvestEndDays: 0,
    wateringIntervalDays: 2,
    careIntervalDays: parsePositiveInt(form.careIntervalDays, 7),
    notes: form.notes.trim()
  };
}

export default function App() {
  const [ready, setReady] = useState(false);
  const [mode, setMode] = useState<ViewMode>("today");
  const [selectedDateKey, setSelectedDateKey] = useState(todayKey());
  const [tasks, setTasks] = useState<GeneratedTask[]>([]);
  const [weekTasks, setWeekTasks] = useState<GeneratedTask[]>([]);
  const [history, setHistory] = useState<TaskLog[]>([]);
  const [templates, setTemplates] = useState<PlantTemplate[]>([]);
  const [batches, setBatches] = useState<PlantBatch[]>([]);
  const [supplements, setSupplements] = useState<Supplement[]>([]);
  const [visibleCalendars, setVisibleCalendars] = useState<Record<CalendarType, boolean>>({
    garden: true,
    supplements: true
  });
  const [templateForm, setTemplateForm] = useState(emptyTemplate);
  const [batchForm, setBatchForm] = useState(emptyBatch);
  const [plantImportText, setPlantImportText] = useState("");
  const [supplementForm, setSupplementForm] = useState(emptySupplement);
  const [supplementImportText, setSupplementImportText] = useState("");
  const [editingTask, setEditingTask] = useState<GeneratedTask | null>(null);
  const [selectedSupplement, setSelectedSupplement] = useState<Supplement | null>(null);
  const [editSupplementForm, setEditSupplementForm] = useState<SupplementFormState | null>(null);
  const [deleteCandidateSupplement, setDeleteCandidateSupplement] = useState<Supplement | null>(null);
  const [selectedPlantBatch, setSelectedPlantBatch] = useState<PlantBatch | null>(null);
  const [editPlantBatchForm, setEditPlantBatchForm] = useState<PlantBatchFormState | null>(null);
  const [editPlantTemplateForm, setEditPlantTemplateForm] = useState<PlantTemplateFormState | null>(null);
  const [expandedSections, setExpandedSections] = useState<Record<DaySection, boolean>>({
    morning: true,
    afternoon: true,
    evening: true
  });
  const [weatherLocation, setWeatherLocation] = useState("Scotch Plains, NJ");
  const [weatherLocationDraft, setWeatherLocationDraft] = useState("Scotch Plains, NJ");
  const [weatherEditingLocation, setWeatherEditingLocation] = useState(false);
  const [weatherLoading, setWeatherLoading] = useState(false);
  const [weatherError, setWeatherError] = useState("");
  const [weatherLocationLabel, setWeatherLocationLabel] = useState("Scotch Plains, NJ");
  const [weatherByDate, setWeatherByDate] = useState<Record<string, WeatherDay>>({});
  const [datePickerVisible, setDatePickerVisible] = useState(false);
  const [datePickerMonthKey, setDatePickerMonthKey] = useState(startOfMonthKey(todayKey()));
  const [dayStripViewportWidth, setDayStripViewportWidth] = useState(0);

  const drive = useDriveBackup();
  const handledNotificationActions = useRef<Set<string>>(new Set());
  const dayStripRef = useRef<ScrollView | null>(null);

  const dateStripKeys = useMemo(
    () => buildDateStripKeys(selectedDateKey, DATE_STRIP_DAYS_BEFORE, DATE_STRIP_DAYS_AFTER),
    [selectedDateKey]
  );

  const refresh = useCallback(async (focusDateKey: string) => {
    const stripDates = buildDateStripKeys(focusDateKey, DATE_STRIP_DAYS_BEFORE, DATE_STRIP_DAYS_AFTER);
    const rangeStart = stripDates.at(0) ?? focusDateKey;
    const rangeEnd = stripDates.at(-1) ?? focusDateKey;
    await regenerateUpcomingTasks(30);
    const [nextTasks, nextWeekTasks, nextHistory, nextTemplates, nextBatches, nextSupplements] =
      await Promise.all([
        getTasksForDate(focusDateKey),
        getPendingTasksForDateRange(rangeStart, rangeEnd),
        getHistory(40),
        getPlantTemplates(),
        listPlantBatches(),
        listSupplements()
      ]);
    setTasks(nextTasks);
    setWeekTasks(nextWeekTasks);
    setHistory(nextHistory);
    setTemplates(nextTemplates);
    setBatches(nextBatches);
    setSupplements(nextSupplements);
    await scheduleUpcomingNotifications(nextTasks);
  }, []);

  const handleNotificationAction = useCallback(
    async (response: Notifications.NotificationResponse) => {
      const actionId = response.actionIdentifier;
      if (actionId !== NOTIFICATION_ACTION_COMPLETE && actionId !== NOTIFICATION_ACTION_DELAY) {
        return;
      }

      const responseKey = `${response.notification.request.identifier}:${actionId}`;
      if (handledNotificationActions.current.has(responseKey)) {
        return;
      }
      handledNotificationActions.current.add(responseKey);

      const data = response.notification.request.content.data as { taskId?: string } | undefined;
      const taskId = data?.taskId;
      if (!taskId) {
        return;
      }

      if (actionId === NOTIFICATION_ACTION_COMPLETE) {
        await completeTask(taskId);
      } else if (actionId === NOTIFICATION_ACTION_DELAY) {
        await delayTask(taskId, 30);
      }

      await refresh(selectedDateKey);
      await Notifications.clearLastNotificationResponseAsync();
    },
    [refresh, selectedDateKey]
  );

  useEffect(() => {
    async function boot() {
      try {
        await initDatabase();
      } catch (error) {
        Alert.alert("Startup issue", String(error));
      } finally {
        setReady(true);
      }
    }
    boot();
  }, []);

  useEffect(() => {
    if (!ready) {
      return;
    }
    refresh(selectedDateKey).catch((error) => Alert.alert("Refresh issue", String(error)));
  }, [ready, refresh, selectedDateKey]);

  useEffect(() => {
    if (!ready) {
      return;
    }

    const responseSubscription = Notifications.addNotificationResponseReceivedListener((response) => {
      handleNotificationAction(response).catch((error) =>
        Alert.alert("Notification action failed", String(error))
      );
    });

    Notifications.getLastNotificationResponseAsync()
      .then((response) => {
        if (!response) {
          return;
        }
        return handleNotificationAction(response);
      })
      .catch((error) => Alert.alert("Notification restore failed", String(error)));

    return () => {
      responseSubscription.remove();
    };
  }, [handleNotificationAction, ready]);

  useEffect(() => {
    if (templates.length > 0 && !batchForm.templateId) {
      setBatchForm((current) => ({ ...current, templateId: templates[0]?.id ?? "" }));
    }
  }, [batchForm.templateId, templates]);

  useEffect(() => {
    if (dayStripViewportWidth <= 0) {
      return;
    }
    const index = dateStripKeys.indexOf(selectedDateKey);
    if (index < 0) {
      return;
    }
    const contentWidth =
      dateStripKeys.length * DATE_STRIP_CARD_WIDTH +
      Math.max(0, dateStripKeys.length - 1) * DATE_STRIP_CARD_GAP;
    const rawOffset =
      index * (DATE_STRIP_CARD_WIDTH + DATE_STRIP_CARD_GAP) -
      (dayStripViewportWidth - DATE_STRIP_CARD_WIDTH) / 2;
    const maxOffset = Math.max(0, contentWidth - dayStripViewportWidth);
    const targetOffset = Math.max(0, Math.min(rawOffset, maxOffset));
    dayStripRef.current?.scrollTo({ x: targetOffset, animated: true });
  }, [dateStripKeys, dayStripViewportWidth, selectedDateKey]);

  useEffect(() => {
    if (!ready) {
      return;
    }
    const rangeStart = dateStripKeys.at(0);
    const rangeEnd = dateStripKeys.at(-1);
    if (!rangeStart || !rangeEnd) {
      return;
    }

    let active = true;
    setWeatherLoading(true);
    setWeatherError("");

    fetchWeeklyWeather(weatherLocation, rangeStart, rangeEnd)
      .then((result) => {
        if (!active) {
          return;
        }
        setWeatherLocationLabel(result.locationLabel || weatherLocation);
        const map: Record<string, WeatherDay> = {};
        for (const day of result.days) {
          map[day.dateKey] = day;
        }
        setWeatherByDate(map);
      })
      .catch((error) => {
        if (!active) {
          return;
        }
        console.warn("Weather fetch issue", error);
        setWeatherError(normalizeWeatherError(error));
      })
      .finally(() => {
        if (!active) {
          return;
        }
        setWeatherLoading(false);
      });

    return () => {
      active = false;
    };
  }, [dateStripKeys, ready, weatherLocation]);

  const filteredTasks = useMemo(
    () => tasks.filter((task) => visibleCalendars[task.calendarType] && task.status === "pending"),
    [tasks, visibleCalendars]
  );

  const weekPendingCounts = useMemo(() => {
    const counts: Record<string, number> = {};
    for (const dateKey of dateStripKeys) {
      counts[dateKey] = 0;
    }
    for (const task of weekTasks) {
      if (!visibleCalendars[task.calendarType]) {
        continue;
      }
      const dateKey = toDateKey(new Date(task.dueAt));
      counts[dateKey] = (counts[dateKey] ?? 0) + 1;
    }
    return counts;
  }, [dateStripKeys, visibleCalendars, weekTasks]);

  const groupedTasks = useMemo(() => {
    return {
      morning: filteredTasks.filter((task) => hourOf(task.dueAt) < 12),
      afternoon: filteredTasks.filter((task) => hourOf(task.dueAt) >= 12 && hourOf(task.dueAt) < 17),
      evening: filteredTasks.filter((task) => hourOf(task.dueAt) >= 17)
    };
  }, [filteredTasks]);
  const nextTask = filteredTasks[0] ?? null;

  const templateNameById = useMemo(
    () => new Map(templates.map((template) => [template.id, template.name])),
    [templates]
  );

  async function handleComplete(task: GeneratedTask) {
    await completeTask(task.id);
    await refresh(selectedDateKey);
  }

  async function handleWeatherAwareSkip(task: GeneratedTask) {
    const rain = rainChanceForTask(task, weatherByDate);
    await skipTask(task.id);
    await refresh(selectedDateKey);
    if (rain !== null && rain >= RAIN_SKIP_THRESHOLD) {
      Alert.alert("Watering skipped", `Rain chance is ${Math.round(rain)}%, so this skip was weather-recommended.`);
    }
  }

  async function handleAddTemplate() {
    if (!templateForm.name.trim()) {
      Alert.alert("Plant profile needs a name", "Add the plant name first.");
      return;
    }
    await addPlantTemplate(templateInputFromForm(templateForm));
    setTemplateForm(emptyTemplate);
    await refresh(selectedDateKey);
  }

  async function handleAddBatch() {
    if (!batchForm.templateId || !batchForm.name.trim()) {
      Alert.alert("Batch needs details", "Pick a template and name the plant batch.");
      return;
    }
    await addPlantBatch({
      templateId: batchForm.templateId,
      name: batchForm.name.trim(),
      startDate: batchForm.startDate.trim() || todayKey(),
      location: batchForm.location.trim(),
      notes: batchForm.notes.trim()
    });
    setBatchForm({ ...emptyBatch, templateId: batchForm.templateId });
    await refresh(selectedDateKey);
  }

  function openPlantEditor(batch: PlantBatch) {
    const template = templates.find((item) => item.id === batch.templateId);
    setSelectedPlantBatch(batch);
    setEditPlantBatchForm({
      templateId: batch.templateId,
      name: batch.name,
      startDate: batch.startDate,
      location: batch.location,
      notes: batch.notes
    });
    setEditPlantTemplateForm(template ? templateToFormState(template) : null);
  }

  function closePlantEditor() {
    setSelectedPlantBatch(null);
    setEditPlantBatchForm(null);
    setEditPlantTemplateForm(null);
  }

  function handleEditPlantTemplateChange(templateId: string) {
    if (!editPlantBatchForm) {
      return;
    }
    const nextTemplate = templates.find((item) => item.id === templateId);
    setEditPlantBatchForm({ ...editPlantBatchForm, templateId });
    if (nextTemplate) {
      setEditPlantTemplateForm(templateToFormState(nextTemplate));
    }
  }

  async function handleSavePlantEdits() {
    if (!selectedPlantBatch || !editPlantBatchForm || !editPlantTemplateForm) {
      return;
    }
    if (!editPlantBatchForm.templateId || !editPlantBatchForm.name.trim()) {
      Alert.alert("Missing details", "Plant name and profile are required.");
      return;
    }
    if (!editPlantTemplateForm.name.trim()) {
      Alert.alert("Missing profile name", "Plant profile needs a name.");
      return;
    }
    await updatePlantTemplate(editPlantBatchForm.templateId, templateInputFromForm(editPlantTemplateForm));
    await updatePlantBatch(selectedPlantBatch.id, {
      templateId: editPlantBatchForm.templateId,
      name: editPlantBatchForm.name.trim(),
      startDate: editPlantBatchForm.startDate.trim() || todayKey(),
      location: editPlantBatchForm.location.trim(),
      notes: editPlantBatchForm.notes.trim()
    });
    await refresh(selectedDateKey);
    closePlantEditor();
  }

  async function handleAddSupplement() {
    if (!supplementForm.name.trim() || !supplementForm.doseAmount.trim()) {
      Alert.alert("Supplement needs details", "Add a supplement name and dose amount.");
      return;
    }
    const dose = [supplementForm.doseAmount.trim(), supplementForm.doseUnit.trim()].filter(Boolean).join(" ");
    await addSupplement({
      name: supplementForm.name.trim(),
      dose,
      doseAmount: supplementForm.doseAmount.trim(),
      doseUnit: supplementForm.doseUnit.trim(),
      brandProduct: "",
      form: "",
      timeOfDay: supplementForm.timeOfDay.trim() || "08:00",
      recurrence: "daily",
      frequency: supplementForm.frequency,
      daysOfWeek: supplementForm.daysOfWeek.trim(),
      foodRule: supplementForm.foodRule.trim(),
      interactionSpacing: supplementForm.interactionSpacing.trim(),
      startDate: supplementForm.startDate.trim() || todayKey(),
      endDate: supplementForm.endDate.trim(),
      status: supplementForm.status,
      reasonGoal: supplementForm.reasonGoal.trim(),
      relatedBiomarkers: supplementForm.relatedBiomarkers.trim(),
      notes: supplementForm.notes.trim(),
      active: supplementForm.status === "active" || supplementForm.status === "trial"
    });
    setSupplementForm(emptySupplement);
    await refresh(selectedDateKey);
  }

  async function handleImportSupplements() {
    if (!supplementImportText.trim()) {
      Alert.alert("Nothing to import", "Paste a JSON list from your ChatGPT project first.");
      return;
    }
    let parsed: { items: NewSupplement[]; skipped: number };
    try {
      parsed = parseSupplementImport(supplementImportText, todayKey());
    } catch (error) {
      Alert.alert("Import failed", `Could not parse JSON. ${String(error)}`);
      return;
    }

    if (parsed.items.length === 0) {
      Alert.alert("No valid supplements found", "Check names and dose amounts in your import payload.");
      return;
    }

    const existing = new Set(supplements.map(supplementDedupKey));
    let duplicateSkipped = 0;
    for (const item of parsed.items) {
      const key = supplementDedupKey(item);
      if (existing.has(key)) {
        duplicateSkipped += 1;
        continue;
      }
      await addSupplement(item);
      existing.add(key);
    }
    setSupplementImportText("");

    try {
      await refresh(selectedDateKey);
      const skippedCount = parsed.skipped + duplicateSkipped;
      const importedCount = parsed.items.length - duplicateSkipped;
      const skippedNote = skippedCount > 0 ? ` (${skippedCount} skipped)` : "";
      Alert.alert("Import complete", `${importedCount} supplement(s) imported${skippedNote}.`);
    } catch (error) {
      const skippedCount = parsed.skipped + duplicateSkipped;
      const importedCount = parsed.items.length - duplicateSkipped;
      const skippedNote = skippedCount > 0 ? ` (${skippedCount} skipped)` : "";
      Alert.alert(
        "Imported with reminder issue",
        `${importedCount} supplement(s) imported${skippedNote}, but reminder scheduling had an issue: ${String(error)}`
      );
    }
  }

  async function handleImportPlants() {
    if (!plantImportText.trim()) {
      Alert.alert("Nothing to import", "Paste plant JSON first.");
      return;
    }
    let parsed: ReturnType<typeof parsePlantImport>;
    try {
      parsed = parsePlantImport(plantImportText, todayKey());
    } catch (error) {
      Alert.alert("Import failed", `Could not parse JSON. ${String(error)}`);
      return;
    }

    const profileByName = new Map<string, PlantTemplate>();
    for (const profile of templates) {
      profileByName.set(profile.name.trim().toLowerCase(), profile);
    }

    let profileImported = 0;
    let profileSkippedByDup = 0;
    for (const profile of parsed.profiles) {
      const key = profile.name.trim().toLowerCase();
      if (profileByName.has(key)) {
        profileSkippedByDup += 1;
        continue;
      }
      const created = await addPlantTemplate(profile as NewPlantTemplate);
      profileByName.set(key, created);
      profileImported += 1;
    }

    const existingBatchKeys = new Set(
      batches.map((batch) => plantBatchDedupKey(batch.name, batch.templateId, batch.startDate))
    );

    let plantImported = 0;
    let plantSkippedByDup = 0;
    let plantSkippedByMissingProfile = 0;
    for (const plant of parsed.plants) {
      const profile = profileByName.get(plant.profileName.trim().toLowerCase());
      if (!profile) {
        plantSkippedByMissingProfile += 1;
        continue;
      }
      const dedupKey = plantBatchDedupKey(plant.name, profile.id, plant.startDate);
      if (existingBatchKeys.has(dedupKey)) {
        plantSkippedByDup += 1;
        continue;
      }
      await addPlantBatch({
        templateId: profile.id,
        name: plant.name,
        startDate: plant.startDate,
        location: plant.location,
        notes: plant.notes
      });
      existingBatchKeys.add(dedupKey);
      plantImported += 1;
    }

    setPlantImportText("");
    await refresh(selectedDateKey);

    const skippedProfiles = parsed.skippedProfiles + profileSkippedByDup;
    const skippedPlants = parsed.skippedPlants + plantSkippedByDup + plantSkippedByMissingProfile;
    Alert.alert(
      "Plant import complete",
      `Profiles: ${profileImported} imported${skippedProfiles ? ` (${skippedProfiles} skipped)` : ""}\nPlants: ${plantImported} imported${skippedPlants ? ` (${skippedPlants} skipped)` : ""}${parsed.homeLocation ? `\nLocation: ${parsed.homeLocation}` : ""}`
    );
  }

  async function handleDeleteSupplement(supplement: Supplement) {
    await deleteSupplement(supplement.id);
    if (selectedSupplement?.id === supplement.id) {
      closeSupplementEditor();
    }
    if (deleteCandidateSupplement?.id === supplement.id) {
      setDeleteCandidateSupplement(null);
    }
    await refresh(selectedDateKey);
  }

  function openSupplementEditor(supplement: Supplement) {
    setSelectedSupplement(supplement);
    setEditSupplementForm({
      name: supplement.name,
      doseAmount: supplement.doseAmount,
      doseUnit: supplement.doseUnit,
      timeOfDay: supplement.timeOfDay || "08:00",
      frequency: supplement.frequency,
      daysOfWeek: supplement.daysOfWeek,
      startDate: supplement.startDate || todayKey(),
      endDate: supplement.endDate,
      status: supplement.status,
      foodRule: supplement.foodRule,
      interactionSpacing: supplement.interactionSpacing,
      reasonGoal: supplement.reasonGoal,
      relatedBiomarkers: supplement.relatedBiomarkers,
      notes: supplement.notes
    });
  }

  function closeSupplementEditor() {
    setSelectedSupplement(null);
    setEditSupplementForm(null);
  }

  async function handleSaveSupplementEdits() {
    if (!selectedSupplement || !editSupplementForm) {
      return;
    }
    if (!editSupplementForm.name.trim() || !editSupplementForm.doseAmount.trim()) {
      Alert.alert("Missing details", "Name and dose amount are required.");
      return;
    }
    const dose = [editSupplementForm.doseAmount.trim(), editSupplementForm.doseUnit.trim()].filter(Boolean).join(" ");
    await updateSupplement(selectedSupplement.id, {
      name: editSupplementForm.name.trim(),
      dose,
      doseAmount: editSupplementForm.doseAmount.trim(),
      doseUnit: editSupplementForm.doseUnit.trim(),
      timeOfDay: editSupplementForm.timeOfDay.trim() || "08:00",
      recurrence: "daily",
      frequency: editSupplementForm.frequency,
      daysOfWeek: editSupplementForm.daysOfWeek.trim(),
      foodRule: editSupplementForm.foodRule.trim(),
      interactionSpacing: editSupplementForm.interactionSpacing.trim(),
      startDate: editSupplementForm.startDate.trim() || todayKey(),
      endDate: editSupplementForm.endDate.trim(),
      status: editSupplementForm.status,
      reasonGoal: editSupplementForm.reasonGoal.trim(),
      relatedBiomarkers: editSupplementForm.relatedBiomarkers.trim(),
      notes: editSupplementForm.notes.trim(),
      active: editSupplementForm.status === "active" || editSupplementForm.status === "trial"
    });
    await refresh(selectedDateKey);
    closeSupplementEditor();
  }

  function confirmDeleteSupplement(supplement: Supplement) {
    setDeleteCandidateSupplement(supplement);
  }

  async function handleRemoveDuplicateSupplements() {
    const seen = new Set<string>();
    let removed = 0;
    for (const supplement of supplements) {
      const key = supplementDedupKey(supplement);
      if (seen.has(key)) {
        await deleteSupplement(supplement.id);
        removed += 1;
      } else {
        seen.add(key);
      }
    }
    await refresh(selectedDateKey);
    Alert.alert("Duplicate cleanup complete", `${removed} duplicate supplement(s) removed.`);
  }

  async function handleBackup() {
    const bundle = await exportBackupBundle();
    await drive.backup(bundle);
  }

  async function handleRestore() {
    const bundle = await drive.restore();
    if (!bundle) {
      return;
    }
    await importBackupBundle(bundle);
    await refresh(selectedDateKey);
    Alert.alert("Restore complete", "Your local calendar data was rebuilt from Google Drive.");
  }

  function handleSaveWeatherLocation() {
    const next = weatherLocationDraft.trim();
    if (!next) {
      Alert.alert("Location needed", "Enter a city or town.");
      return;
    }
    setWeatherLocation(next);
    setWeatherEditingLocation(false);
  }

  function handleJumpToToday() {
    setMode("today");
    setSelectedDateKey(todayKey());
  }

  function openDatePicker() {
    setDatePickerMonthKey(startOfMonthKey(selectedDateKey));
    setDatePickerVisible(true);
  }

  function handlePickDate(dateKey: string) {
    setSelectedDateKey(dateKey);
    setDatePickerVisible(false);
  }

  if (!ready) {
    return (
      <SafeAreaView style={styles.loading}>
        <ActivityIndicator size="large" color="#2E7D5B" />
        <Text style={styles.loadingText}>Preparing your calendar</Text>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.screen}>
      <ExpoStatusBar style="dark" />
      <View style={styles.header}>
        <View>
          <Text style={styles.kicker}>Habit Calendar</Text>
          <Text style={styles.title}>Today Plan</Text>
        </View>
        <Pressable style={styles.dateBadge} onPress={openDatePicker}>
          <MaterialCommunityIcons name="calendar-today" size={18} color="#2E5F4D" />
          <Text style={styles.dateBadgeText}>{selectedDateKey}</Text>
        </Pressable>
      </View>

      <View style={styles.dayNav}>
        <Pressable style={styles.dayNavButton} onPress={() => setSelectedDateKey(addDays(selectedDateKey, -1))}>
          <MaterialCommunityIcons name="chevron-left" size={22} color="#2E5F4D" />
        </Pressable>
        <Text style={styles.dayNavLabel}>{formatFullDateLabel(selectedDateKey)}</Text>
        <Pressable style={styles.dayNavButton} onPress={() => setSelectedDateKey(addDays(selectedDateKey, 1))}>
          <MaterialCommunityIcons name="chevron-right" size={22} color="#2E5F4D" />
        </Pressable>
      </View>

      <ScrollView
        ref={dayStripRef}
        horizontal
        showsHorizontalScrollIndicator={false}
        removeClippedSubviews={false}
        directionalLockEnabled
        onLayout={(event) => setDayStripViewportWidth(event.nativeEvent.layout.width)}
        style={styles.weekStrip}
        contentContainerStyle={styles.weekStripContent}
      >
        {dateStripKeys.map((dateKey) => {
          const selected = dateKey === selectedDateKey;
          const count = weekPendingCounts[dateKey] ?? 0;
          const weather = weatherByDate[dateKey];
          return (
            <Pressable key={dateKey} style={[styles.weekDay, selected && styles.weekDayActive]} onPress={() => setSelectedDateKey(dateKey)}>
              <Text style={[styles.weekDayName, selected && styles.weekDayNameActive]}>{shortWeekday(dateKey)}</Text>
              <Text style={[styles.weekDayNumber, selected && styles.weekDayNumberActive]}>{dayOfMonth(dateKey)}</Text>
              <MaterialCommunityIcons
                name={weather?.icon ?? "weather-partly-cloudy"}
                size={18}
                color={selected ? "#2E5F4D" : "#607168"}
                style={styles.weekWeatherIcon}
              />
              <Text style={[styles.weekTemp, selected && styles.weekTempActive]}>
                {weather ? `${Math.round(weather.tempMaxF)}° ${Math.round(weather.tempMinF)}°` : "--"}
              </Text>
              <Text style={[styles.weekCount, selected && styles.weekCountActive]}>{count}</Text>
            </Pressable>
          );
        })}
      </ScrollView>

      <View style={styles.weatherBar}>
        <View style={styles.weatherBarLeft}>
          <MaterialCommunityIcons name="map-marker-radius-outline" size={16} color="#2E5F4D" />
          <Text style={styles.weatherBarText} numberOfLines={1}>
            {weatherLocationLabel}
          </Text>
        </View>
        <View style={styles.weatherBarRight}>
          {weatherLoading ? <ActivityIndicator size="small" color="#2E7D5B" /> : null}
          <Pressable
            style={styles.weatherEditButton}
            onPress={() => {
              setWeatherLocationDraft(weatherLocation);
              setWeatherEditingLocation(true);
            }}
          >
            <MaterialCommunityIcons name="pencil-outline" size={16} color="#2E5F4D" />
            <Text style={styles.weatherEditText}>Location</Text>
          </Pressable>
        </View>
      </View>
      {weatherError ? <Text style={styles.weatherErrorText}>{weatherError}</Text> : null}

      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        removeClippedSubviews={false}
        style={styles.segmentedScroll}
        contentContainerStyle={styles.segmented}
      >
        <NavButton icon="timeline-clock" label="Today" active={mode === "today"} onPress={handleJumpToToday} />
        <NavButton icon="plus-box" label="Add" active={mode === "add"} onPress={() => setMode("add")} />
        <NavButton icon="sprout" label="Plants" active={mode === "plants"} onPress={() => setMode("plants")} />
        <NavButton icon="pill-multiple" label="Supps" active={mode === "supplements"} onPress={() => setMode("supplements")} />
        <NavButton icon="history" label="History" active={mode === "history"} onPress={() => setMode("history")} />
        <NavButton icon="cloud-upload" label="Backup" active={mode === "backup"} onPress={() => setMode("backup")} />
      </ScrollView>

      <CalendarToggles visibleCalendars={visibleCalendars} onChange={setVisibleCalendars} />

      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        {mode === "today" && (
          <View>
            <Stats tasks={filteredTasks} batches={batches.length} supplements={supplements.length} />
            <View style={styles.focusCard}>
              <View style={styles.focusHeader}>
                <MaterialCommunityIcons name="clock-check-outline" size={18} color="#2E5F4D" />
                <Text style={styles.focusLabel}>Next up</Text>
              </View>
              {nextTask ? (
                <View style={styles.focusBody}>
                  <Pressable style={styles.focusTextWrap} onPress={() => setEditingTask(nextTask)}>
                    <Text style={styles.focusTitle}>{nextTask.title}</Text>
                    <Text style={styles.focusMeta}>
                      {formatDateTime(nextTask.dueAt, true)} · {nextTask.calendarType === "supplements" ? "Supplement" : "Garden"}
                    </Text>
                  </Pressable>
                  <View style={styles.focusActions}>
                    <IconButton icon="check" label="Complete task" onPress={() => handleComplete(nextTask)} />
                    <IconButton icon="skip-next" label="Skip task" onPress={() => handleWeatherAwareSkip(nextTask)} muted />
                  </View>
                </View>
              ) : (
                <Text style={styles.emptyText}>All clear for today.</Text>
              )}
            </View>
            <TimelineSection
              title="Morning"
              tasks={groupedTasks.morning}
              weatherByDate={weatherByDate}
              expanded={expandedSections.morning}
              onToggle={() => setExpandedSections((current) => ({ ...current, morning: !current.morning }))}
              onComplete={handleComplete}
              onSkip={handleWeatherAwareSkip}
              onEdit={setEditingTask}
            />
            <TimelineSection
              title="Afternoon"
              tasks={groupedTasks.afternoon}
              weatherByDate={weatherByDate}
              expanded={expandedSections.afternoon}
              onToggle={() => setExpandedSections((current) => ({ ...current, afternoon: !current.afternoon }))}
              onComplete={handleComplete}
              onSkip={handleWeatherAwareSkip}
              onEdit={setEditingTask}
            />
            <TimelineSection
              title="Evening"
              tasks={groupedTasks.evening}
              weatherByDate={weatherByDate}
              expanded={expandedSections.evening}
              onToggle={() => setExpandedSections((current) => ({ ...current, evening: !current.evening }))}
              onComplete={handleComplete}
              onSkip={handleWeatherAwareSkip}
              onEdit={setEditingTask}
            />
          </View>
        )}

        {mode === "add" && (
          <View style={styles.formStack}>
            <Panel icon="sprout" title="Plant Profile">
              <Field label="Plant name" value={templateForm.name} onChangeText={(name) => setTemplateForm({ ...templateForm, name })} />
              <ChoicePicker
                label="Plant type"
                value={templateForm.plantType}
                options={plantTypeOptions}
                onChange={(plantType) => setTemplateForm({ ...templateForm, plantType })}
              />
              <ChoicePicker
                label="Planting method"
                value={templateForm.plantingMethod}
                options={plantingMethodOptions}
                onChange={(plantingMethod) => setTemplateForm({ ...templateForm, plantingMethod })}
              />
              <ChoicePicker
                label="Location type"
                value={templateForm.locationType}
                options={locationTypeOptions}
                onChange={(locationType) => setTemplateForm({ ...templateForm, locationType })}
              />
              <View style={styles.twoCol}>
                <ChoicePicker
                  label="Sun requirement"
                  value={templateForm.sunRequirement}
                  options={sunRequirementOptions}
                  onChange={(sunRequirement) => setTemplateForm({ ...templateForm, sunRequirement })}
                />
                <ChoicePicker
                  label="Water sensitivity"
                  value={templateForm.waterSensitivity}
                  options={waterSensitivityOptions}
                  onChange={(waterSensitivity) => setTemplateForm({ ...templateForm, waterSensitivity })}
                />
              </View>

              <View style={styles.twoCol}>
                <Field label="Establishment days" keyboardType="number-pad" value={templateForm.establishmentDays} onChangeText={(establishmentDays) => setTemplateForm({ ...templateForm, establishmentDays })} />
                <Field label="Water phase 1 ends day" keyboardType="number-pad" value={templateForm.wateringPhase1Days} onChangeText={(wateringPhase1Days) => setTemplateForm({ ...templateForm, wateringPhase1Days })} />
              </View>
              <View style={styles.twoCol}>
                <Field label="Water phase 1 interval" keyboardType="number-pad" value={templateForm.wateringPhase1IntervalDays} onChangeText={(wateringPhase1IntervalDays) => setTemplateForm({ ...templateForm, wateringPhase1IntervalDays })} />
                <Field label="Water phase 2 ends day" keyboardType="number-pad" value={templateForm.wateringPhase2Days} onChangeText={(wateringPhase2Days) => setTemplateForm({ ...templateForm, wateringPhase2Days })} />
              </View>
              <View style={styles.twoCol}>
                <Field label="Water phase 2 interval" keyboardType="number-pad" value={templateForm.wateringPhase2IntervalDays} onChangeText={(wateringPhase2IntervalDays) => setTemplateForm({ ...templateForm, wateringPhase2IntervalDays })} />
                <Field label="Water after establishment" keyboardType="number-pad" value={templateForm.wateringAfterEstablishmentIntervalDays} onChangeText={(wateringAfterEstablishmentIntervalDays) => setTemplateForm({ ...templateForm, wateringAfterEstablishmentIntervalDays })} />
              </View>

              <View style={styles.twoCol}>
                <Field label="Harvest starts (days)" keyboardType="default" value={templateForm.harvestStartDays} onChangeText={(harvestStartDays) => setTemplateForm({ ...templateForm, harvestStartDays })} />
                <Field label="Harvest frequency days" keyboardType="number-pad" value={templateForm.harvestFrequencyDays} onChangeText={(harvestFrequencyDays) => setTemplateForm({ ...templateForm, harvestFrequencyDays })} />
              </View>
              <View style={styles.twoCol}>
                <Field label="Max harvest %" keyboardType="number-pad" value={templateForm.maxHarvestPercent} onChangeText={(maxHarvestPercent) => setTemplateForm({ ...templateForm, maxHarvestPercent })} />
                <Field label="Maintenance frequency" keyboardType="number-pad" value={templateForm.maintenanceFrequencyDays} onChangeText={(maintenanceFrequencyDays) => setTemplateForm({ ...templateForm, maintenanceFrequencyDays })} />
              </View>
              <Field label="Maintenance task type" value={templateForm.maintenanceTaskType} onChangeText={(maintenanceTaskType) => setTemplateForm({ ...templateForm, maintenanceTaskType })} />
              <Field label="Cut method notes" value={templateForm.cutMethodNotes} onChangeText={(cutMethodNotes) => setTemplateForm({ ...templateForm, cutMethodNotes })} multiline />

              <View style={styles.twoCol}>
                <Field label="Seasonal task month (0-12)" keyboardType="number-pad" value={templateForm.seasonalTaskMonth} onChangeText={(seasonalTaskMonth) => setTemplateForm({ ...templateForm, seasonalTaskMonth })} />
                <Field label="Seasonal task type" value={templateForm.seasonalTaskType} onChangeText={(seasonalTaskType) => setTemplateForm({ ...templateForm, seasonalTaskType })} />
              </View>
              <Field label="Seasonal task notes" value={templateForm.seasonalTaskNotes} onChangeText={(seasonalTaskNotes) => setTemplateForm({ ...templateForm, seasonalTaskNotes })} multiline />
              <Field label="General notes" value={templateForm.notes} onChangeText={(notes) => setTemplateForm({ ...templateForm, notes })} multiline />
              <ActionButton icon="content-save" label="Save profile" onPress={handleAddTemplate} />
            </Panel>

            <Panel icon="seed" title="Plant Batch">
              {templates.length === 0 ? (
                <Text style={styles.emptyText}>Create a plant profile first, then add a tracked plant from it.</Text>
              ) : (
                <>
                  <Text style={styles.label}>Plant profile</Text>
                  <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.choiceRow}>
                    {templates.map((template) => (
                      <Pressable
                        key={template.id}
                        style={[styles.choice, batchForm.templateId === template.id && styles.choiceActive]}
                        onPress={() => setBatchForm({ ...batchForm, templateId: template.id })}
                      >
                        <Text style={[styles.choiceText, batchForm.templateId === template.id && styles.choiceTextActive]}>{template.name}</Text>
                      </Pressable>
                    ))}
                  </ScrollView>
                  <Field label="Plant name in your garden" value={batchForm.name} onChangeText={(name) => setBatchForm({ ...batchForm, name })} />
                  <Field label="Planted/transplanted date YYYY-MM-DD" value={batchForm.startDate} onChangeText={(startDate) => setBatchForm({ ...batchForm, startDate })} />
                  <Field label="Location" value={batchForm.location} onChangeText={(location) => setBatchForm({ ...batchForm, location })} />
                  <Field label="Notes" value={batchForm.notes} onChangeText={(notes) => setBatchForm({ ...batchForm, notes })} multiline />
                  <ActionButton icon="plus-circle" label="Add plant" onPress={handleAddBatch} />
                </>
              )}

              <Text style={styles.importTitle}>Bulk import plants</Text>
              <Text style={styles.importHelp}>Paste JSON with plantProfiles + plants.</Text>
              <TextInput
                value={plantImportText}
                onChangeText={setPlantImportText}
                multiline
                textAlignVertical="top"
                style={styles.importBox}
                placeholder={plantImportExample}
                placeholderTextColor="#8A968E"
              />
              <ActionButton icon="database-import" label="Import Plant JSON" onPress={handleImportPlants} secondary />
            </Panel>

            <Panel icon="pill" title="Supplement">
              <Field label="Supplement name" value={supplementForm.name} onChangeText={(name) => setSupplementForm({ ...supplementForm, name })} />
              <View style={styles.twoCol}>
                <Field label="Dose amount" value={supplementForm.doseAmount} onChangeText={(doseAmount) => setSupplementForm({ ...supplementForm, doseAmount })} keyboardType="number-pad" />
                <Field label="Dose unit" value={supplementForm.doseUnit} onChangeText={(doseUnit) => setSupplementForm({ ...supplementForm, doseUnit })} />
              </View>
              <ChoicePicker
                label="Status"
                value={supplementForm.status}
                options={supplementStatusOptions}
                onChange={(status) => setSupplementForm({ ...supplementForm, status })}
              />
              <ChoicePicker
                label="Frequency"
                value={supplementForm.frequency}
                options={supplementFrequencyOptions}
                onChange={(frequency) => setSupplementForm({ ...supplementForm, frequency })}
              />
              {supplementForm.frequency === "specific_days" && (
                <Field
                  label="Days of week (csv: mon,wed,fri)"
                  value={supplementForm.daysOfWeek}
                  onChangeText={(daysOfWeek) => setSupplementForm({ ...supplementForm, daysOfWeek })}
                />
              )}
              <View style={styles.twoCol}>
                <Field label="Time HH:MM" value={supplementForm.timeOfDay} onChangeText={(timeOfDay) => setSupplementForm({ ...supplementForm, timeOfDay })} />
                <Field label="Food rule" value={supplementForm.foodRule} onChangeText={(foodRule) => setSupplementForm({ ...supplementForm, foodRule })} />
              </View>
              <View style={styles.twoCol}>
                <Field label="Start date YYYY-MM-DD" value={supplementForm.startDate} onChangeText={(startDate) => setSupplementForm({ ...supplementForm, startDate })} />
                <Field label="End/pause date YYYY-MM-DD" value={supplementForm.endDate} onChangeText={(endDate) => setSupplementForm({ ...supplementForm, endDate })} />
              </View>
              <Field label="Interaction spacing" value={supplementForm.interactionSpacing} onChangeText={(interactionSpacing) => setSupplementForm({ ...supplementForm, interactionSpacing })} />
              <Field label="Reason/goal" value={supplementForm.reasonGoal} onChangeText={(reasonGoal) => setSupplementForm({ ...supplementForm, reasonGoal })} />
              <Field label="Related biomarkers" value={supplementForm.relatedBiomarkers} onChangeText={(relatedBiomarkers) => setSupplementForm({ ...supplementForm, relatedBiomarkers })} />
              <Field label="Notes" value={supplementForm.notes} onChangeText={(notes) => setSupplementForm({ ...supplementForm, notes })} multiline />
              <ActionButton icon="plus-circle" label="Add supplement" onPress={handleAddSupplement} />

              <Text style={styles.importTitle}>Bulk import from ChatGPT</Text>
              <Text style={styles.importHelp}>Paste JSON array or {"{ supplements: [] }"} format.</Text>
              <TextInput
                value={supplementImportText}
                onChangeText={setSupplementImportText}
                multiline
                textAlignVertical="top"
                style={styles.importBox}
                placeholder={supplementImportExample}
                placeholderTextColor="#8A968E"
              />
              <ActionButton icon="database-import" label="Import JSON" onPress={handleImportSupplements} secondary />
            </Panel>
          </View>
        )}

        {mode === "history" && (
          <Panel icon="history" title="Task History">
            {history.length === 0 ? (
              <Text style={styles.emptyText}>Completed and skipped tasks will show up here.</Text>
            ) : (
              history.map((entry) => (
                <View key={entry.id} style={styles.historyRow}>
                  <MaterialCommunityIcons name={entry.action === "completed" ? "check-circle" : "debug-step-over"} size={20} color={entry.action === "completed" ? "#2E7D5B" : "#976B2A"} />
                  <View style={styles.historyText}>
                    <Text style={styles.historyTitle}>{entry.taskTitle}</Text>
                    <Text style={styles.historyMeta}>{entry.action} · {formatDateTime(entry.createdAt)}</Text>
                  </View>
                </View>
              ))
            )}
          </Panel>
        )}

        {mode === "supplements" && (
          <Panel icon="pill-multiple" title="Supplements">
            <View style={styles.suppActions}>
              <ActionButton icon="content-duplicate" label="Remove duplicates" onPress={handleRemoveDuplicateSupplements} secondary />
            </View>
            {supplements.length === 0 ? (
              <Text style={styles.emptyText}>No supplements yet.</Text>
            ) : (
              supplements.map((supplement) => (
                <View key={supplement.id} style={styles.suppRow}>
                  <Pressable style={styles.suppMain} onPress={() => openSupplementEditor(supplement)}>
                    <Text style={styles.suppTitle}>{supplement.name}</Text>
                    <Text style={styles.suppMeta}>{[supplement.dose, supplement.status].filter(Boolean).join(" · ")}</Text>
                  </Pressable>
                  <IconButton icon="delete-outline" label="Delete supplement" onPress={() => confirmDeleteSupplement(supplement)} muted />
                </View>
              ))
            )}
          </Panel>
        )}

        {mode === "plants" && (
          <Panel icon="sprout" title="Plants">
            {batches.length === 0 ? (
              <Text style={styles.emptyText}>No plants added yet.</Text>
            ) : (
              batches.map((batch) => (
                <View key={batch.id} style={styles.suppRow}>
                  <Pressable style={styles.suppMain} onPress={() => openPlantEditor(batch)}>
                    <Text style={styles.suppTitle}>{batch.name}</Text>
                    <Text style={styles.suppMeta}>
                      {[
                        templateNameById.get(batch.templateId) ?? "Unknown profile",
                        batch.startDate,
                        batch.location
                      ]
                        .filter(Boolean)
                        .join(" · ")}
                    </Text>
                  </Pressable>
                  <IconButton icon="pencil-outline" label="Edit plant" onPress={() => openPlantEditor(batch)} muted />
                </View>
              ))
            )}
          </Panel>
        )}

        {mode === "backup" && (
          <Panel icon="cloud-sync" title="Google Drive Backup">
            <Text style={styles.backupCopy}>
              Backups use Google Drive app data storage. Add Android and web OAuth client IDs in app.json before using Drive on a real build.
            </Text>
            <View style={styles.backupActions}>
              <ActionButton icon="cloud-upload" label={drive.busy ? "Working..." : "Back up now"} onPress={handleBackup} disabled={drive.busy} />
              <ActionButton icon="cloud-download" label={drive.busy ? "Working..." : "Restore"} onPress={handleRestore} disabled={drive.busy} secondary />
            </View>
            <Text style={styles.statusText}>{drive.status}</Text>
          </Panel>
        )}
      </ScrollView>

      {datePickerVisible ? (
        <Modal visible transparent animationType="fade" onRequestClose={() => setDatePickerVisible(false)}>
          <View style={styles.modalScrim}>
            <View style={[styles.modalCard, styles.datePickerCard]}>
              <View style={styles.datePickerHeader}>
                <Pressable
                  style={styles.dayNavButton}
                  onPress={() => setDatePickerMonthKey(shiftMonth(datePickerMonthKey, -1))}
                >
                  <MaterialCommunityIcons name="chevron-left" size={22} color="#2E5F4D" />
                </Pressable>
                <Text style={styles.datePickerMonthLabel}>{formatMonthLabel(datePickerMonthKey)}</Text>
                <Pressable
                  style={styles.dayNavButton}
                  onPress={() => setDatePickerMonthKey(shiftMonth(datePickerMonthKey, 1))}
                >
                  <MaterialCommunityIcons name="chevron-right" size={22} color="#2E5F4D" />
                </Pressable>
              </View>

              <View style={styles.datePickerWeekHeader}>
                {["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].map((label) => (
                  <Text key={label} style={styles.datePickerWeekdayText}>
                    {label}
                  </Text>
                ))}
              </View>

              {buildMonthGrid(datePickerMonthKey).map((week, weekIndex) => (
                <View key={`${datePickerMonthKey}-${weekIndex}`} style={styles.datePickerWeekRow}>
                  {week.map((dateKey, dayIndex) => {
                    if (!dateKey) {
                      return (
                        <View
                          key={`empty-${weekIndex}-${dayIndex}`}
                          style={[styles.datePickerDayCell, styles.datePickerDayCellEmpty]}
                        />
                      );
                    }
                    const selected = dateKey === selectedDateKey;
                    const isToday = dateKey === todayKey();
                    return (
                      <Pressable
                        key={dateKey}
                        style={[
                          styles.datePickerDayCell,
                          selected && styles.datePickerDayCellSelected,
                          isToday && styles.datePickerDayCellToday
                        ]}
                        onPress={() => handlePickDate(dateKey)}
                      >
                        <Text
                          style={[
                            styles.datePickerDayText,
                            selected && styles.datePickerDayTextSelected
                          ]}
                        >
                          {dayOfMonth(dateKey)}
                        </Text>
                      </Pressable>
                    );
                  })}
                </View>
              ))}

              <View style={styles.modalActions}>
                <ActionButton icon="calendar-today" label="Today" onPress={() => handlePickDate(todayKey())} />
                <ActionButton icon="close" label="Cancel" onPress={() => setDatePickerVisible(false)} secondary />
              </View>
            </View>
          </View>
        </Modal>
      ) : null}

      {weatherEditingLocation ? (
        <Modal visible transparent animationType="fade" onRequestClose={() => setWeatherEditingLocation(false)}>
          <View style={styles.modalScrim}>
            <View style={styles.modalCard}>
              <Text style={styles.modalTitle}>Weather Location</Text>
              <Field
                label="City, State"
                value={weatherLocationDraft}
                onChangeText={setWeatherLocationDraft}
              />
              <View style={styles.modalActions}>
                <ActionButton icon="content-save" label="Save" onPress={handleSaveWeatherLocation} />
                <ActionButton icon="close" label="Cancel" onPress={() => setWeatherEditingLocation(false)} secondary />
              </View>
            </View>
          </View>
        </Modal>
      ) : null}

      {editingTask ? (
        <Modal visible transparent animationType="fade" onRequestClose={() => setEditingTask(null)}>
          <View style={styles.modalScrim}>
            <View style={styles.modalCard}>
              <Text style={styles.modalTitle}>{editingTask.title}</Text>
              <Text style={styles.modalBody}>{editingTask.detail || "No extra details yet."}</Text>
              <Text style={styles.modalBody}>Due {formatDateTime(editingTask.dueAt)}</Text>
              <ActionButton icon="close" label="Close" onPress={() => setEditingTask(null)} secondary />
            </View>
          </View>
        </Modal>
      ) : null}

      {selectedSupplement && editSupplementForm ? (
        <Modal visible transparent animationType="fade" onRequestClose={closeSupplementEditor}>
          <View style={styles.modalScrim}>
            <View style={[styles.modalCard, styles.modalCardTall]}>
              <Text style={styles.modalTitle}>Edit Supplement</Text>
              <ScrollView showsVerticalScrollIndicator={false}>
                <Field label="Supplement name" value={editSupplementForm.name} onChangeText={(name) => setEditSupplementForm({ ...editSupplementForm, name })} />
                <View style={styles.twoCol}>
                  <Field label="Dose amount" value={editSupplementForm.doseAmount} onChangeText={(doseAmount) => setEditSupplementForm({ ...editSupplementForm, doseAmount })} keyboardType="number-pad" />
                  <Field label="Dose unit" value={editSupplementForm.doseUnit} onChangeText={(doseUnit) => setEditSupplementForm({ ...editSupplementForm, doseUnit })} />
                </View>
                <ChoicePicker
                  label="Status"
                  value={editSupplementForm.status}
                  options={supplementStatusOptions}
                  onChange={(status) => setEditSupplementForm({ ...editSupplementForm, status })}
                />
                <ChoicePicker
                  label="Frequency"
                  value={editSupplementForm.frequency}
                  options={supplementFrequencyOptions}
                  onChange={(frequency) => setEditSupplementForm({ ...editSupplementForm, frequency })}
                />
                {editSupplementForm.frequency === "specific_days" && (
                  <Field
                    label="Days of week (csv: mon,wed,fri)"
                    value={editSupplementForm.daysOfWeek}
                    onChangeText={(daysOfWeek) => setEditSupplementForm({ ...editSupplementForm, daysOfWeek })}
                  />
                )}
                <View style={styles.twoCol}>
                  <Field label="Time HH:MM" value={editSupplementForm.timeOfDay} onChangeText={(timeOfDay) => setEditSupplementForm({ ...editSupplementForm, timeOfDay })} />
                  <Field label="Food rule" value={editSupplementForm.foodRule} onChangeText={(foodRule) => setEditSupplementForm({ ...editSupplementForm, foodRule })} />
                </View>
                <View style={styles.twoCol}>
                  <Field label="Start date YYYY-MM-DD" value={editSupplementForm.startDate} onChangeText={(startDate) => setEditSupplementForm({ ...editSupplementForm, startDate })} />
                  <Field label="End/pause date YYYY-MM-DD" value={editSupplementForm.endDate} onChangeText={(endDate) => setEditSupplementForm({ ...editSupplementForm, endDate })} />
                </View>
                <Field label="Interaction spacing" value={editSupplementForm.interactionSpacing} onChangeText={(interactionSpacing) => setEditSupplementForm({ ...editSupplementForm, interactionSpacing })} />
                <Field label="Reason/goal" value={editSupplementForm.reasonGoal} onChangeText={(reasonGoal) => setEditSupplementForm({ ...editSupplementForm, reasonGoal })} />
                <Field label="Related biomarkers" value={editSupplementForm.relatedBiomarkers} onChangeText={(relatedBiomarkers) => setEditSupplementForm({ ...editSupplementForm, relatedBiomarkers })} />
                <Field label="Notes" value={editSupplementForm.notes} onChangeText={(notes) => setEditSupplementForm({ ...editSupplementForm, notes })} multiline />
              </ScrollView>
              <View style={styles.modalActions}>
                <ActionButton icon="content-save" label="Save" onPress={handleSaveSupplementEdits} />
                <ActionButton icon="close" label="Cancel" onPress={closeSupplementEditor} secondary />
              </View>
            </View>
          </View>
        </Modal>
      ) : null}

      {selectedPlantBatch && editPlantBatchForm ? (
        <Modal visible transparent animationType="fade" onRequestClose={closePlantEditor}>
          <View style={styles.modalScrim}>
            <View style={[styles.modalCard, styles.modalCardTall]}>
              <Text style={styles.modalTitle}>Edit Plant</Text>
              <ScrollView showsVerticalScrollIndicator={false}>
                <Text style={styles.label}>Plant profile</Text>
                <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.choiceRow}>
                  {templates.map((template) => (
                    <Pressable
                      key={template.id}
                      style={[styles.choice, editPlantBatchForm.templateId === template.id && styles.choiceActive]}
                      onPress={() => handleEditPlantTemplateChange(template.id)}
                    >
                      <Text
                        style={[
                          styles.choiceText,
                          editPlantBatchForm.templateId === template.id && styles.choiceTextActive
                        ]}
                      >
                        {template.name}
                      </Text>
                    </Pressable>
                  ))}
                </ScrollView>
                {editPlantTemplateForm ? (
                  <>
                    <Field
                      label="Profile name"
                      value={editPlantTemplateForm.name}
                      onChangeText={(name) => setEditPlantTemplateForm({ ...editPlantTemplateForm, name })}
                    />
                    <ChoicePicker
                      label="Plant type"
                      value={editPlantTemplateForm.plantType}
                      options={plantTypeOptions}
                      onChange={(plantType) => setEditPlantTemplateForm({ ...editPlantTemplateForm, plantType })}
                    />
                    <ChoicePicker
                      label="Planting method"
                      value={editPlantTemplateForm.plantingMethod}
                      options={plantingMethodOptions}
                      onChange={(plantingMethod) =>
                        setEditPlantTemplateForm({ ...editPlantTemplateForm, plantingMethod })
                      }
                    />
                    <ChoicePicker
                      label="Location type"
                      value={editPlantTemplateForm.locationType}
                      options={locationTypeOptions}
                      onChange={(locationType) => setEditPlantTemplateForm({ ...editPlantTemplateForm, locationType })}
                    />
                    <View style={styles.twoCol}>
                      <ChoicePicker
                        label="Sun requirement"
                        value={editPlantTemplateForm.sunRequirement}
                        options={sunRequirementOptions}
                        onChange={(sunRequirement) =>
                          setEditPlantTemplateForm({ ...editPlantTemplateForm, sunRequirement })
                        }
                      />
                      <ChoicePicker
                        label="Water sensitivity"
                        value={editPlantTemplateForm.waterSensitivity}
                        options={waterSensitivityOptions}
                        onChange={(waterSensitivity) =>
                          setEditPlantTemplateForm({ ...editPlantTemplateForm, waterSensitivity })
                        }
                      />
                    </View>
                    <View style={styles.twoCol}>
                      <Field
                        label="Establishment days"
                        keyboardType="number-pad"
                        value={editPlantTemplateForm.establishmentDays}
                        onChangeText={(establishmentDays) =>
                          setEditPlantTemplateForm({ ...editPlantTemplateForm, establishmentDays })
                        }
                      />
                      <Field
                        label="Water check frequency"
                        keyboardType="number-pad"
                        value={editPlantTemplateForm.wateringCheckFrequencyDays}
                        onChangeText={(wateringCheckFrequencyDays) =>
                          setEditPlantTemplateForm({ ...editPlantTemplateForm, wateringCheckFrequencyDays })
                        }
                      />
                    </View>
                    <View style={styles.twoCol}>
                      <Field
                        label="Water phase 1 ends day"
                        keyboardType="number-pad"
                        value={editPlantTemplateForm.wateringPhase1Days}
                        onChangeText={(wateringPhase1Days) =>
                          setEditPlantTemplateForm({ ...editPlantTemplateForm, wateringPhase1Days })
                        }
                      />
                      <Field
                        label="Water phase 1 interval"
                        keyboardType="number-pad"
                        value={editPlantTemplateForm.wateringPhase1IntervalDays}
                        onChangeText={(wateringPhase1IntervalDays) =>
                          setEditPlantTemplateForm({ ...editPlantTemplateForm, wateringPhase1IntervalDays })
                        }
                      />
                    </View>
                    <View style={styles.twoCol}>
                      <Field
                        label="Water phase 2 ends day"
                        keyboardType="number-pad"
                        value={editPlantTemplateForm.wateringPhase2Days}
                        onChangeText={(wateringPhase2Days) =>
                          setEditPlantTemplateForm({ ...editPlantTemplateForm, wateringPhase2Days })
                        }
                      />
                      <Field
                        label="Water phase 2 interval"
                        keyboardType="number-pad"
                        value={editPlantTemplateForm.wateringPhase2IntervalDays}
                        onChangeText={(wateringPhase2IntervalDays) =>
                          setEditPlantTemplateForm({ ...editPlantTemplateForm, wateringPhase2IntervalDays })
                        }
                      />
                    </View>
                    <View style={styles.twoCol}>
                      <Field
                        label="Water after establishment"
                        keyboardType="number-pad"
                        value={editPlantTemplateForm.wateringAfterEstablishmentIntervalDays}
                        onChangeText={(wateringAfterEstablishmentIntervalDays) =>
                          setEditPlantTemplateForm({
                            ...editPlantTemplateForm,
                            wateringAfterEstablishmentIntervalDays
                          })
                        }
                      />
                      <Field
                        label="Care interval days"
                        keyboardType="number-pad"
                        value={editPlantTemplateForm.careIntervalDays}
                        onChangeText={(careIntervalDays) =>
                          setEditPlantTemplateForm({ ...editPlantTemplateForm, careIntervalDays })
                        }
                      />
                    </View>
                    <Field
                      label="Soil moisture rule"
                      value={editPlantTemplateForm.soilMoistureRule}
                      onChangeText={(soilMoistureRule) =>
                        setEditPlantTemplateForm({ ...editPlantTemplateForm, soilMoistureRule })
                      }
                      multiline
                    />
                    <View style={styles.switchRow}>
                      <Text style={styles.switchLabel}>Edible</Text>
                      <Switch
                        value={editPlantTemplateForm.edible}
                        onValueChange={(edible) => setEditPlantTemplateForm({ ...editPlantTemplateForm, edible })}
                        trackColor={{ false: "#CFD7D1", true: "#9FD0B9" }}
                        thumbColor={editPlantTemplateForm.edible ? "#2E7D5B" : "#F8FAF7"}
                      />
                    </View>
                    <View style={styles.switchRow}>
                      <Text style={styles.switchLabel}>Harvestable</Text>
                      <Switch
                        value={editPlantTemplateForm.isHarvestable}
                        onValueChange={(isHarvestable) =>
                          setEditPlantTemplateForm({ ...editPlantTemplateForm, isHarvestable })
                        }
                        trackColor={{ false: "#CFD7D1", true: "#9FD0B9" }}
                        thumbColor={editPlantTemplateForm.isHarvestable ? "#2E7D5B" : "#F8FAF7"}
                      />
                    </View>
                    <View style={styles.twoCol}>
                      <Field
                        label="Germination min days"
                        keyboardType="number-pad"
                        value={editPlantTemplateForm.germinationDaysMin}
                        onChangeText={(germinationDaysMin) =>
                          setEditPlantTemplateForm({ ...editPlantTemplateForm, germinationDaysMin })
                        }
                      />
                      <Field
                        label="Germination max days"
                        keyboardType="number-pad"
                        value={editPlantTemplateForm.germinationDaysMax}
                        onChangeText={(germinationDaysMax) =>
                          setEditPlantTemplateForm({ ...editPlantTemplateForm, germinationDaysMax })
                        }
                      />
                    </View>
                    <View style={styles.switchRow}>
                      <Text style={styles.switchLabel}>Germination moisture critical</Text>
                      <Switch
                        value={editPlantTemplateForm.germinationMoistureCritical}
                        onValueChange={(germinationMoistureCritical) =>
                          setEditPlantTemplateForm({ ...editPlantTemplateForm, germinationMoistureCritical })
                        }
                        trackColor={{ false: "#CFD7D1", true: "#9FD0B9" }}
                        thumbColor={editPlantTemplateForm.germinationMoistureCritical ? "#2E7D5B" : "#F8FAF7"}
                      />
                    </View>
                    <View style={styles.twoCol}>
                      <Field
                        label="Harvest starts (days)"
                        keyboardType="default"
                        value={editPlantTemplateForm.harvestStartDays}
                        onChangeText={(harvestStartDays) =>
                          setEditPlantTemplateForm({ ...editPlantTemplateForm, harvestStartDays })
                        }
                      />
                      <Field
                        label="Harvest frequency days"
                        keyboardType="number-pad"
                        value={editPlantTemplateForm.harvestFrequencyDays}
                        onChangeText={(harvestFrequencyDays) =>
                          setEditPlantTemplateForm({ ...editPlantTemplateForm, harvestFrequencyDays })
                        }
                      />
                    </View>
                    <View style={styles.twoCol}>
                      <Field
                        label="Max harvest %"
                        keyboardType="number-pad"
                        value={editPlantTemplateForm.maxHarvestPercent}
                        onChangeText={(maxHarvestPercent) =>
                          setEditPlantTemplateForm({ ...editPlantTemplateForm, maxHarvestPercent })
                        }
                      />
                      <Field
                        label="Maintenance frequency"
                        keyboardType="number-pad"
                        value={editPlantTemplateForm.maintenanceFrequencyDays}
                        onChangeText={(maintenanceFrequencyDays) =>
                          setEditPlantTemplateForm({ ...editPlantTemplateForm, maintenanceFrequencyDays })
                        }
                      />
                    </View>
                    <Field
                      label="Maintenance task type"
                      value={editPlantTemplateForm.maintenanceTaskType}
                      onChangeText={(maintenanceTaskType) =>
                        setEditPlantTemplateForm({ ...editPlantTemplateForm, maintenanceTaskType })
                      }
                    />
                    <Field
                      label="Cut method notes"
                      value={editPlantTemplateForm.cutMethodNotes}
                      onChangeText={(cutMethodNotes) =>
                        setEditPlantTemplateForm({ ...editPlantTemplateForm, cutMethodNotes })
                      }
                      multiline
                    />
                    <View style={styles.twoCol}>
                      <Field
                        label="Seasonal task month (0-12)"
                        keyboardType="number-pad"
                        value={editPlantTemplateForm.seasonalTaskMonth}
                        onChangeText={(seasonalTaskMonth) =>
                          setEditPlantTemplateForm({ ...editPlantTemplateForm, seasonalTaskMonth })
                        }
                      />
                      <Field
                        label="Seasonal task type"
                        value={editPlantTemplateForm.seasonalTaskType}
                        onChangeText={(seasonalTaskType) =>
                          setEditPlantTemplateForm({ ...editPlantTemplateForm, seasonalTaskType })
                        }
                      />
                    </View>
                    <Field
                      label="Seasonal task notes"
                      value={editPlantTemplateForm.seasonalTaskNotes}
                      onChangeText={(seasonalTaskNotes) =>
                        setEditPlantTemplateForm({ ...editPlantTemplateForm, seasonalTaskNotes })
                      }
                      multiline
                    />
                    <Field
                      label="General notes"
                      value={editPlantTemplateForm.notes}
                      onChangeText={(notes) => setEditPlantTemplateForm({ ...editPlantTemplateForm, notes })}
                      multiline
                    />
                  </>
                ) : (
                  <Text style={styles.emptyText}>Profile not found for this plant.</Text>
                )}
                <Field
                  label="Plant name in your garden"
                  value={editPlantBatchForm.name}
                  onChangeText={(name) => setEditPlantBatchForm({ ...editPlantBatchForm, name })}
                />
                <Field
                  label="Planted/transplanted date YYYY-MM-DD"
                  value={editPlantBatchForm.startDate}
                  onChangeText={(startDate) => setEditPlantBatchForm({ ...editPlantBatchForm, startDate })}
                />
                <Field
                  label="Location"
                  value={editPlantBatchForm.location}
                  onChangeText={(location) => setEditPlantBatchForm({ ...editPlantBatchForm, location })}
                />
                <Field
                  label="Notes"
                  value={editPlantBatchForm.notes}
                  onChangeText={(notes) => setEditPlantBatchForm({ ...editPlantBatchForm, notes })}
                  multiline
                />
              </ScrollView>
              <View style={styles.modalActions}>
                <ActionButton icon="content-save" label="Save" onPress={handleSavePlantEdits} />
                <ActionButton icon="close" label="Cancel" onPress={closePlantEditor} secondary />
              </View>
            </View>
          </View>
        </Modal>
      ) : null}

      {deleteCandidateSupplement ? (
        <Modal visible transparent animationType="fade" onRequestClose={() => setDeleteCandidateSupplement(null)}>
          <View style={styles.modalScrim}>
            <View style={styles.modalCard}>
              <Text style={styles.modalTitle}>Delete supplement?</Text>
              <Text style={styles.modalBody}>
                Are you sure you want to delete "{deleteCandidateSupplement.name}"?
              </Text>
              <View style={styles.modalActions}>
                <ActionButton icon="delete-outline" label="Delete" onPress={() => {
                  handleDeleteSupplement(deleteCandidateSupplement).catch((error) =>
                    Alert.alert("Delete failed", String(error))
                  );
                }} />
                <ActionButton icon="close" label="Cancel" onPress={() => setDeleteCandidateSupplement(null)} secondary />
              </View>
            </View>
          </View>
        </Modal>
      ) : null}
    </SafeAreaView>
  );
}

function CalendarToggles({
  visibleCalendars,
  onChange
}: {
  visibleCalendars: Record<CalendarType, boolean>;
  onChange: (next: Record<CalendarType, boolean>) => void;
}) {
  return (
    <View style={styles.toggleBar}>
      {(Object.keys(calendarLabels) as CalendarType[]).map((calendarType) => (
        <View key={calendarType} style={styles.toggleItem}>
          <View style={[styles.dot, { backgroundColor: calendarType === "garden" ? "#2E7D5B" : "#4867A8" }]} />
          <Text style={styles.toggleText}>{calendarLabels[calendarType]}</Text>
          <Switch
            value={visibleCalendars[calendarType]}
            onValueChange={(value) => onChange({ ...visibleCalendars, [calendarType]: value })}
            trackColor={{ false: "#CFD7D1", true: "#9FD0B9" }}
            thumbColor={visibleCalendars[calendarType] ? "#2E7D5B" : "#F8FAF7"}
          />
        </View>
      ))}
    </View>
  );
}

function Stats({ tasks, batches, supplements }: { tasks: GeneratedTask[]; batches: number; supplements: number }) {
  const pending = tasks.filter((task) => task.status === "pending").length;
  return (
    <View style={styles.statsRow}>
      <Stat icon="checkbox-marked-circle-outline" label="Due" value={String(pending)} />
      <Stat icon="seed-outline" label="Batches" value={String(batches)} />
      <Stat icon="pill" label="Supps" value={String(supplements)} />
    </View>
  );
}

function Stat({ icon, label, value }: { icon: keyof typeof MaterialCommunityIcons.glyphMap; label: string; value: string }) {
  return (
    <View style={styles.stat}>
      <MaterialCommunityIcons name={icon} size={21} color="#315C4C" />
      <Text style={styles.statValue}>{value}</Text>
      <Text style={styles.statLabel}>{label}</Text>
    </View>
  );
}

function TimelineSection({
  title,
  tasks,
  weatherByDate,
  expanded,
  onToggle,
  onComplete,
  onSkip,
  onEdit
}: {
  title: string;
  tasks: GeneratedTask[];
  weatherByDate: Record<string, WeatherDay>;
  expanded: boolean;
  onToggle: () => void;
  onComplete: (task: GeneratedTask) => void;
  onSkip: (task: GeneratedTask) => void;
  onEdit: (task: GeneratedTask) => void;
}) {
  return (
    <View style={styles.timelineSection}>
      <Pressable style={styles.sectionHeader} onPress={onToggle}>
        <Text style={styles.sectionTitle}>{title}</Text>
        <View style={styles.sectionHeaderRight}>
          <Text style={styles.sectionCount}>{tasks.length}</Text>
          <MaterialCommunityIcons name={expanded ? "chevron-up" : "chevron-down"} size={20} color="#526159" />
        </View>
      </Pressable>
      {expanded ? (
        tasks.length === 0 ? (
          <Text style={styles.emptyText}>No tasks here.</Text>
        ) : (
          tasks.map((task) => (
            <TaskRow
              key={task.id}
              task={task}
              weatherByDate={weatherByDate}
              onEdit={onEdit}
              onComplete={onComplete}
              onSkip={onSkip}
            />
          ))
        )
      ) : null}
    </View>
  );
}

function TaskRow({
  task,
  weatherByDate,
  onEdit,
  onComplete,
  onSkip
}: {
  task: GeneratedTask;
  weatherByDate: Record<string, WeatherDay>;
  onEdit: (task: GeneratedTask) => void;
  onComplete: (task: GeneratedTask) => void;
  onSkip: (task: GeneratedTask) => void;
}) {
  const rainChance = rainChanceForTask(task, weatherByDate);
  const rainSuggested = rainChance !== null && rainChance >= RAIN_SKIP_THRESHOLD;
  const rainBadge = rainChance !== null ? `${Math.round(rainChance)}% rain` : "";

  return (
    <View style={styles.taskRow}>
      <View style={[styles.taskStripe, { backgroundColor: task.calendarType === "garden" ? "#2E7D5B" : "#4867A8" }]} />
      <Pressable style={styles.taskBody} onPress={() => onEdit(task)}>
        <Text style={styles.taskTime}>{formatDateTime(task.dueAt, true)}</Text>
        <Text style={styles.taskTitle} numberOfLines={2}>{task.title}</Text>
        <View style={styles.taskMetaRow}>
          <Text style={styles.taskMetaTag}>{task.calendarType === "supplements" ? "Supplement" : "Garden"}</Text>
          {rainBadge ? (
            <View style={[styles.rainBadge, rainSuggested && styles.rainBadgeStrong]}>
              <MaterialCommunityIcons
                name={rainSuggested ? "weather-pouring" : "weather-rainy"}
                size={11}
                color={rainSuggested ? "#8F5C22" : "#4F628A"}
              />
              <Text style={[styles.rainBadgeText, rainSuggested && styles.rainBadgeTextStrong]}>{rainBadge}</Text>
            </View>
          ) : null}
        </View>
        {rainSuggested ? <Text style={styles.rainHintText}>Rain likely. Skipping watering is recommended.</Text> : null}
      </Pressable>
      <View style={styles.taskActions}>
        <IconButton icon="check" label="Complete task" onPress={() => onComplete(task)} />
        <IconButton
          icon={rainSuggested ? "weather-rainy" : "skip-next"}
          label={rainSuggested ? "Skip for rain" : "Skip task"}
          onPress={() => onSkip(task)}
          muted
        />
      </View>
    </View>
  );
}

function Panel({ icon, title, children }: { icon: keyof typeof MaterialCommunityIcons.glyphMap; title: string; children: React.ReactNode }) {
  return (
    <View style={styles.panel}>
      <View style={styles.panelHeader}>
        <MaterialCommunityIcons name={icon} size={22} color="#315C4C" />
        <Text style={styles.panelTitle}>{title}</Text>
      </View>
      {children}
    </View>
  );
}

function Field({
  label,
  value,
  onChangeText,
  keyboardType,
  multiline
}: {
  label: string;
  value: string;
  onChangeText: (value: string) => void;
  keyboardType?: "default" | "number-pad";
  multiline?: boolean;
}) {
  return (
    <View style={styles.field}>
      <Text style={styles.label}>{label}</Text>
      <TextInput
        value={value}
        onChangeText={onChangeText}
        keyboardType={keyboardType}
        multiline={multiline}
        style={[styles.input, multiline && styles.multiline]}
        placeholderTextColor="#8A968E"
      />
    </View>
  );
}

function ChoicePicker<T extends string>({
  label,
  value,
  options,
  onChange
}: {
  label: string;
  value: T;
  options: Array<{ value: T; label: string }>;
  onChange: (value: T) => void;
}) {
  return (
    <View style={styles.choiceField}>
      <Text style={styles.label}>{label}</Text>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.choiceRow}>
        {options.map((option) => (
          <Pressable
            key={option.value}
            style={[styles.choice, value === option.value && styles.choiceActive]}
            onPress={() => onChange(option.value)}
          >
            <Text style={[styles.choiceText, value === option.value && styles.choiceTextActive]}>{option.label}</Text>
          </Pressable>
        ))}
      </ScrollView>
    </View>
  );
}

function NavButton({
  icon,
  label,
  active,
  onPress
}: {
  icon: keyof typeof MaterialCommunityIcons.glyphMap;
  label: string;
  active: boolean;
  onPress: () => void;
}) {
  return (
    <Pressable style={[styles.navButton, active && styles.navButtonActive]} onPress={onPress}>
      <MaterialCommunityIcons name={icon} size={20} color={active ? "#FFFFFF" : "#315C4C"} />
      <Text style={[styles.navText, active && styles.navTextActive]}>{label}</Text>
    </Pressable>
  );
}

function ActionButton({
  icon,
  label,
  onPress,
  secondary,
  disabled
}: {
  icon: keyof typeof MaterialCommunityIcons.glyphMap;
  label: string;
  onPress: () => void;
  secondary?: boolean;
  disabled?: boolean;
}) {
  return (
    <Pressable
      style={[styles.actionButton, secondary && styles.secondaryButton, disabled && styles.disabledButton]}
      onPress={onPress}
      disabled={disabled}
    >
      <MaterialCommunityIcons name={icon} size={20} color={secondary ? "#315C4C" : "#FFFFFF"} />
      <Text style={[styles.actionText, secondary && styles.secondaryText]}>{label}</Text>
    </Pressable>
  );
}

function IconButton({
  icon,
  label,
  onPress,
  muted
}: {
  icon: keyof typeof MaterialCommunityIcons.glyphMap;
  label: string;
  onPress: () => void;
  muted?: boolean;
}) {
  return (
    <Pressable accessibilityLabel={label} style={[styles.iconButton, muted && styles.iconButtonMuted]} onPress={onPress}>
      <MaterialCommunityIcons name={icon} size={20} color={muted ? "#6C756F" : "#FFFFFF"} />
    </Pressable>
  );
}

function hourOf(isoDate: string) {
  return new Date(isoDate).getHours();
}

function parsePositiveInt(value: string, fallback: number) {
  const parsed = Number.parseInt(value, 10);
  return Number.isFinite(parsed) && parsed >= 0 ? parsed : fallback;
}

function parseIntAllowNegative(value: string, fallback: number) {
  const parsed = Number.parseInt(value, 10);
  return Number.isFinite(parsed) ? parsed : fallback;
}

function parseSeasonalMonth(value: string) {
  const parsed = Number.parseInt(value, 10);
  if (!Number.isFinite(parsed)) {
    return 0;
  }
  if (parsed < 0) {
    return 0;
  }
  if (parsed > 12) {
    return 12;
  }
  return parsed;
}

function supplementDedupKey(input: Pick<Supplement, "name" | "dose" | "timeOfDay" | "frequency" | "startDate" | "status">) {
  return [
    input.name.trim().toLowerCase(),
    input.dose.trim().toLowerCase(),
    input.timeOfDay.trim(),
    input.frequency,
    input.startDate.trim(),
    input.status
  ].join("|");
}

function plantBatchDedupKey(name: string, templateId: string, startDate: string) {
  return [name.trim().toLowerCase(), templateId.trim(), startDate.trim()].join("|");
}

function buildDateStripKeys(dateKey: string, daysBefore: number, daysAfter: number) {
  const center = parseDateKey(dateKey);
  const keys: string[] = [];
  for (let day = -daysBefore; day <= daysAfter; day += 1) {
    const date = new Date(center);
    date.setDate(center.getDate() + day);
    keys.push(toDateKey(date));
  }
  return keys;
}

function startOfMonthKey(dateKey: string) {
  const date = parseDateKey(dateKey);
  return toDateKey(new Date(date.getFullYear(), date.getMonth(), 1));
}

function shiftMonth(monthKey: string, delta: number) {
  const monthStart = parseDateKey(monthKey);
  return toDateKey(new Date(monthStart.getFullYear(), monthStart.getMonth() + delta, 1));
}

function formatMonthLabel(monthKey: string) {
  return parseDateKey(monthKey).toLocaleDateString([], { month: "long", year: "numeric" });
}

function buildMonthGrid(monthKey: string) {
  const monthStart = parseDateKey(monthKey);
  const year = monthStart.getFullYear();
  const month = monthStart.getMonth();
  const firstWeekday = (monthStart.getDay() + 6) % 7;
  const totalDays = new Date(year, month + 1, 0).getDate();
  const cells: Array<string | null> = [];

  for (let i = 0; i < firstWeekday; i += 1) {
    cells.push(null);
  }
  for (let day = 1; day <= totalDays; day += 1) {
    cells.push(toDateKey(new Date(year, month, day)));
  }
  while (cells.length % 7 !== 0) {
    cells.push(null);
  }

  const rows: Array<Array<string | null>> = [];
  for (let index = 0; index < cells.length; index += 7) {
    rows.push(cells.slice(index, index + 7));
  }
  return rows;
}

function shortWeekday(dateKey: string) {
  return parseDateKey(dateKey).toLocaleDateString([], { weekday: "short" });
}

function dayOfMonth(dateKey: string) {
  return String(parseDateKey(dateKey).getDate()).padStart(2, "0");
}

function normalizeWeatherError(error: unknown) {
  const text = (error instanceof Error ? error.message : String(error)).toLowerCase();
  if (text.includes("location not found")) {
    return "Weather unavailable: location not found. Update the weather location and try again.";
  }
  if (text.includes("network request failed")) {
    return "Weather unavailable: network issue. Check connection and try again.";
  }
  if (text.includes("http 400") || text.includes("no daily weather")) {
    return "Weather unavailable for this date range yet. Try today or a nearby week.";
  }
  return "Weather unavailable right now. Pull to refresh or try again in a minute.";
}

function rainChanceForTask(task: GeneratedTask, weatherByDate: Record<string, WeatherDay>) {
  if (task.calendarType !== "garden" || task.taskType !== "water") {
    return null;
  }
  const dateKey = toDateKey(new Date(task.dueAt));
  const weather = weatherByDate[dateKey];
  if (!weather) {
    return null;
  }
  return weather.precipitationChanceMax;
}

function formatFullDateLabel(dateKey: string) {
  return parseDateKey(dateKey).toLocaleDateString([], {
    weekday: "long",
    month: "short",
    day: "numeric"
  });
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: "#F5F7F2"
  },
  loading: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "#F5F7F2"
  },
  loadingText: {
    marginTop: 12,
    color: "#315C4C",
    fontSize: 15
  },
  header: {
    paddingHorizontal: 18,
    paddingTop: Platform.OS === "android" ? (RNStatusBar.currentHeight ?? 0) + 8 : 8,
    paddingBottom: 12,
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center"
  },
  kicker: {
    color: "#607168",
    fontSize: 13,
    fontWeight: "700"
  },
  title: {
    color: "#17231D",
    fontSize: 34,
    fontWeight: "800"
  },
  dateBadge: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    backgroundColor: "#E2EFE7",
    paddingHorizontal: 10,
    paddingVertical: 8,
    borderRadius: 8
  },
  dateBadgeText: {
    color: "#2E5F4D",
    fontSize: 12,
    fontWeight: "800"
  },
  dayNav: {
    marginHorizontal: 18,
    marginBottom: 10,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between"
  },
  dayNavButton: {
    width: 36,
    height: 36,
    borderRadius: 8,
    backgroundColor: "#E2EFE7",
    borderWidth: 1,
    borderColor: "#D2E2D8",
    alignItems: "center",
    justifyContent: "center"
  },
  dayNavLabel: {
    color: "#17231D",
    fontSize: 16,
    fontWeight: "900"
  },
  weekStrip: {
    marginHorizontal: 18,
    marginBottom: 10,
    minHeight: 112,
    maxHeight: 112
  },
  weekStripContent: {
    flexDirection: "row",
    gap: 6,
    alignItems: "stretch"
  },
  weekDay: {
    width: 56,
    height: 104,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: "#DFE7E0",
    backgroundColor: "#FFFFFF",
    alignItems: "center",
    justifyContent: "center",
    paddingVertical: 6
  },
  weekDayActive: {
    borderColor: "#2E7D5B",
    backgroundColor: "#E2EFE7"
  },
  weekDayName: {
    color: "#607168",
    fontSize: 11,
    fontWeight: "800"
  },
  weekDayNameActive: {
    color: "#2E5F4D"
  },
  weekDayNumber: {
    marginTop: 2,
    color: "#17231D",
    fontSize: 16,
    fontWeight: "900"
  },
  weekDayNumberActive: {
    color: "#2E5F4D"
  },
  weekWeatherIcon: {
    marginTop: 4
  },
  weekTemp: {
    marginTop: 2,
    color: "#526159",
    fontSize: 11,
    fontWeight: "800"
  },
  weekTempActive: {
    color: "#2E5F4D"
  },
  weekCount: {
    marginTop: 4,
    color: "#607168",
    fontSize: 11,
    fontWeight: "800"
  },
  weekCountActive: {
    color: "#2E5F4D"
  },
  weatherBar: {
    marginHorizontal: 18,
    marginBottom: 8,
    minHeight: 40,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: "#D8E3DC",
    backgroundColor: "#FFFFFF",
    paddingHorizontal: 10,
    flexDirection: "row",
    alignItems: "center"
  },
  weatherBarLeft: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    gap: 6
  },
  weatherBarText: {
    color: "#2E5F4D",
    fontSize: 12,
    fontWeight: "800"
  },
  weatherBarRight: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8
  },
  weatherEditButton: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    paddingHorizontal: 8,
    minHeight: 28,
    borderRadius: 6,
    borderWidth: 1,
    borderColor: "#D8E3DC",
    backgroundColor: "#F4F8F6"
  },
  weatherEditText: {
    color: "#2E5F4D",
    fontSize: 12,
    fontWeight: "800"
  },
  weatherErrorText: {
    marginHorizontal: 18,
    marginBottom: 8,
    color: "#8F5C22",
    fontSize: 12
  },
  segmentedScroll: {
    marginHorizontal: 18,
    minHeight: 56
  },
  segmented: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: "#E8EEE9",
    padding: 4,
    borderRadius: 8,
    gap: 4,
    minHeight: 50,
    marginBottom: 0
  },
  navButton: {
    minWidth: 98,
    minHeight: 40,
    alignItems: "center",
    justifyContent: "center",
    flexDirection: "row",
    gap: 4,
    borderRadius: 7
  },
  navButtonActive: {
    backgroundColor: "#2E7D5B"
  },
  navText: {
    color: "#315C4C",
    fontSize: 11,
    fontWeight: "800"
  },
  navTextActive: {
    color: "#FFFFFF"
  },
  toggleBar: {
    margin: 18,
    marginBottom: 8,
    gap: 10
  },
  toggleItem: {
    minHeight: 44,
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: "#FFFFFF",
    borderRadius: 8,
    paddingHorizontal: 12,
    borderWidth: 1,
    borderColor: "#E1E8E2"
  },
  dot: {
    width: 10,
    height: 10,
    borderRadius: 5,
    marginRight: 8
  },
  toggleText: {
    flex: 1,
    color: "#17231D",
    fontWeight: "800"
  },
  content: {
    paddingHorizontal: 18,
    paddingBottom: 32
  },
  statsRow: {
    flexDirection: "row",
    gap: 10,
    marginBottom: 10
  },
  stat: {
    flex: 1,
    backgroundColor: "#FFFFFF",
    borderRadius: 8,
    padding: 12,
    borderWidth: 1,
    borderColor: "#E1E8E2"
  },
  statValue: {
    color: "#17231D",
    fontSize: 24,
    fontWeight: "900",
    marginTop: 8
  },
  statLabel: {
    color: "#607168",
    fontSize: 12,
    fontWeight: "700"
  },
  focusCard: {
    borderRadius: 8,
    borderWidth: 1,
    borderColor: "#DCE8E1",
    backgroundColor: "#FFFFFF",
    padding: 12,
    marginBottom: 14
  },
  focusHeader: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    marginBottom: 8
  },
  focusLabel: {
    color: "#2E5F4D",
    fontSize: 12,
    fontWeight: "800"
  },
  focusBody: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10
  },
  focusTextWrap: {
    flex: 1
  },
  focusTitle: {
    color: "#17231D",
    fontSize: 16,
    fontWeight: "900"
  },
  focusMeta: {
    color: "#607168",
    fontSize: 12,
    marginTop: 4
  },
  focusActions: {
    flexDirection: "row",
    gap: 8
  },
  timelineSection: {
    marginBottom: 12,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: "#E1E8E2",
    backgroundColor: "#FFFFFF",
    padding: 10
  },
  sectionHeader: {
    minHeight: 40,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between"
  },
  sectionHeaderRight: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8
  },
  sectionTitle: {
    color: "#17231D",
    fontSize: 17,
    fontWeight: "900"
  },
  sectionCount: {
    minWidth: 22,
    textAlign: "center",
    borderRadius: 11,
    backgroundColor: "#E8EEE9",
    color: "#2E5F4D",
    fontSize: 12,
    fontWeight: "900",
    paddingHorizontal: 6,
    paddingVertical: 2
  },
  taskRow: {
    flexDirection: "row",
    backgroundColor: "#FBFCFB",
    borderRadius: 8,
    borderWidth: 1,
    borderColor: "#DFE7E0",
    marginBottom: 10,
    overflow: "hidden"
  },
  taskStripe: {
    width: 5
  },
  taskBody: {
    flex: 1,
    padding: 12
  },
  taskTime: {
    color: "#607168",
    fontSize: 12,
    fontWeight: "800"
  },
  taskTitle: {
    color: "#17231D",
    fontSize: 15,
    fontWeight: "900",
    marginTop: 4
  },
  taskMetaTag: {
    color: "#526159",
    fontSize: 11,
    fontWeight: "800",
    marginTop: 6
  },
  taskMetaRow: {
    marginTop: 6,
    flexDirection: "row",
    alignItems: "center",
    gap: 8
  },
  rainBadge: {
    minHeight: 20,
    borderRadius: 10,
    paddingHorizontal: 8,
    backgroundColor: "#EEF3FA",
    borderWidth: 1,
    borderColor: "#D8E2F2",
    flexDirection: "row",
    alignItems: "center",
    gap: 4
  },
  rainBadgeStrong: {
    backgroundColor: "#FFF4E5",
    borderColor: "#F2DFBF"
  },
  rainBadgeText: {
    color: "#4F628A",
    fontSize: 11,
    fontWeight: "800"
  },
  rainBadgeTextStrong: {
    color: "#8F5C22"
  },
  rainHintText: {
    marginTop: 6,
    color: "#8F5C22",
    fontSize: 11,
    fontWeight: "700"
  },
  taskActions: {
    justifyContent: "center",
    paddingRight: 10,
    gap: 8
  },
  suppRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    borderBottomWidth: 1,
    borderBottomColor: "#EDF1EE",
    paddingVertical: 10
  },
  suppActions: {
    marginBottom: 8
  },
  suppMain: {
    flex: 1
  },
  suppTitle: {
    color: "#17231D",
    fontSize: 16,
    fontWeight: "900"
  },
  suppMeta: {
    color: "#697770",
    fontSize: 12,
    marginTop: 2
  },
  iconButton: {
    width: 36,
    height: 36,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: 8,
    backgroundColor: "#2E7D5B"
  },
  iconButtonMuted: {
    backgroundColor: "#E8EEE9"
  },
  formStack: {
    gap: 16
  },
  panel: {
    backgroundColor: "#FFFFFF",
    borderRadius: 8,
    padding: 14,
    borderWidth: 1,
    borderColor: "#DFE7E0",
    marginBottom: 16
  },
  panelHeader: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    marginBottom: 12
  },
  panelTitle: {
    color: "#17231D",
    fontSize: 18,
    fontWeight: "900"
  },
  field: {
    flex: 1,
    marginBottom: 12
  },
  choiceField: {
    flex: 1,
    marginBottom: 12
  },
  label: {
    color: "#526159",
    fontSize: 12,
    fontWeight: "800",
    marginBottom: 6
  },
  input: {
    minHeight: 44,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: "#D7E0D9",
    paddingHorizontal: 10,
    color: "#17231D",
    backgroundColor: "#F8FAF7",
    fontSize: 15
  },
  importTitle: {
    color: "#17231D",
    fontSize: 14,
    fontWeight: "900",
    marginTop: 12,
    marginBottom: 4
  },
  importHelp: {
    color: "#526159",
    fontSize: 12,
    marginBottom: 8
  },
  importBox: {
    minHeight: 140,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: "#D7E0D9",
    paddingHorizontal: 10,
    paddingVertical: 10,
    color: "#17231D",
    backgroundColor: "#F8FAF7",
    fontSize: 12,
    marginBottom: 10
  },
  multiline: {
    minHeight: 74,
    paddingTop: 10,
    textAlignVertical: "top"
  },
  twoCol: {
    flexDirection: "row",
    gap: 10
  },
  choiceRow: {
    gap: 8,
    paddingBottom: 10
  },
  choice: {
    borderRadius: 8,
    borderWidth: 1,
    borderColor: "#D7E0D9",
    paddingHorizontal: 12,
    paddingVertical: 8,
    backgroundColor: "#F8FAF7"
  },
  choiceActive: {
    borderColor: "#2E7D5B",
    backgroundColor: "#E2EFE7"
  },
  choiceText: {
    color: "#526159",
    fontWeight: "800"
  },
  choiceTextActive: {
    color: "#2E7D5B"
  },
  switchRow: {
    minHeight: 44,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: "#D7E0D9",
    backgroundColor: "#F8FAF7",
    paddingHorizontal: 10,
    marginBottom: 12,
    flexDirection: "row",
    alignItems: "center"
  },
  switchLabel: {
    flex: 1,
    color: "#526159",
    fontSize: 12,
    fontWeight: "800"
  },
  actionButton: {
    minHeight: 46,
    borderRadius: 8,
    backgroundColor: "#2E7D5B",
    alignItems: "center",
    justifyContent: "center",
    flexDirection: "row",
    gap: 8,
    paddingHorizontal: 14
  },
  secondaryButton: {
    backgroundColor: "#E8EEE9",
    borderWidth: 1,
    borderColor: "#D4DDD6"
  },
  disabledButton: {
    opacity: 0.6
  },
  actionText: {
    color: "#FFFFFF",
    fontSize: 15,
    fontWeight: "900"
  },
  secondaryText: {
    color: "#315C4C"
  },
  emptyText: {
    color: "#697770",
    fontSize: 14,
    lineHeight: 20
  },
  historyRow: {
    flexDirection: "row",
    gap: 10,
    borderBottomWidth: 1,
    borderBottomColor: "#EDF1EE",
    paddingVertical: 10
  },
  historyText: {
    flex: 1
  },
  historyTitle: {
    color: "#17231D",
    fontWeight: "900"
  },
  historyMeta: {
    color: "#697770",
    fontSize: 12,
    marginTop: 2
  },
  backupCopy: {
    color: "#526159",
    fontSize: 14,
    lineHeight: 20,
    marginBottom: 14
  },
  backupActions: {
    gap: 10
  },
  statusText: {
    marginTop: 12,
    color: "#526159",
    fontSize: 13
  },
  modalScrim: {
    flex: 1,
    backgroundColor: "rgba(23, 35, 29, 0.42)",
    alignItems: "center",
    justifyContent: "center",
    padding: 24
  },
  modalCard: {
    width: "100%",
    backgroundColor: "#FFFFFF",
    borderRadius: 8,
    padding: 18
  },
  modalCardTall: {
    maxHeight: "90%"
  },
  datePickerCard: {
    maxWidth: 420
  },
  datePickerHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: 10
  },
  datePickerMonthLabel: {
    color: "#1F3A2F",
    fontSize: 18,
    fontWeight: "900"
  },
  datePickerWeekHeader: {
    flexDirection: "row",
    marginBottom: 6
  },
  datePickerWeekdayText: {
    flex: 1,
    textAlign: "center",
    color: "#607168",
    fontSize: 12,
    fontWeight: "700"
  },
  datePickerWeekRow: {
    flexDirection: "row",
    marginBottom: 6
  },
  datePickerDayCell: {
    flex: 1,
    minHeight: 36,
    borderRadius: 7,
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 1,
    borderColor: "#E2EAE5"
  },
  datePickerDayCellEmpty: {
    borderWidth: 0,
    backgroundColor: "transparent"
  },
  datePickerDayCellToday: {
    borderColor: "#8BBBA2"
  },
  datePickerDayCellSelected: {
    backgroundColor: "#2E7D5B",
    borderColor: "#2E7D5B"
  },
  datePickerDayText: {
    color: "#1E2E27",
    fontSize: 13,
    fontWeight: "700"
  },
  datePickerDayTextSelected: {
    color: "#FFFFFF"
  },
  modalActions: {
    marginTop: 10,
    gap: 8
  },
  modalTitle: {
    color: "#17231D",
    fontSize: 20,
    fontWeight: "900",
    marginBottom: 8
  },
  modalBody: {
    color: "#526159",
    fontSize: 14,
    lineHeight: 20,
    marginBottom: 10
  }
});
