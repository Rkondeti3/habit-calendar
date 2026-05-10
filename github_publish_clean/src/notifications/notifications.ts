import * as Notifications from "expo-notifications";
import { Platform } from "react-native";

import { getPendingUpcomingTasks, setTaskNotificationId } from "../data/repository";
import type { GeneratedTask } from "../types/models";

export const NOTIFICATION_CATEGORY_TASK = "task-actions";
export const NOTIFICATION_ACTION_COMPLETE = "task-complete";
export const NOTIFICATION_ACTION_DELAY = "task-delay-30m";

Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldPlaySound: false,
    shouldSetBadge: false,
    shouldShowBanner: true,
    shouldShowList: true
  })
});

export async function scheduleUpcomingNotifications(todayTasks?: GeneratedTask[]) {
  const permission = await ensureNotificationPermission();
  if (!permission) {
    return;
  }

  await Notifications.cancelAllScheduledNotificationsAsync();

  const upcoming = await getPendingUpcomingTasks(40);
  const candidates = mergeTasks(todayTasks ?? [], upcoming)
    .filter((task) => task.status === "pending" && new Date(task.dueAt).getTime() > Date.now())
    .slice(0, 40);

  for (const task of candidates) {
    try {
      const notificationId = await Notifications.scheduleNotificationAsync({
        content: {
          title: task.calendarType === "garden" ? "Garden task" : "Supplement reminder",
          body: task.title,
          categoryIdentifier: NOTIFICATION_CATEGORY_TASK,
          data: { taskId: task.id, calendarType: task.calendarType }
        },
        trigger: {
          type: Notifications.SchedulableTriggerInputTypes.DATE,
          date: new Date(task.dueAt),
          ...(Platform.OS === "android" ? { channelId: "habit-reminders" } : {})
        }
      });
      await setTaskNotificationId(task.id, notificationId);
    } catch (error) {
      console.warn("Failed to schedule notification for task", task.id, error);
    }
  }
}

async function ensureNotificationPermission() {
  if (Platform.OS === "android") {
    await Notifications.setNotificationChannelAsync("habit-reminders", {
      name: "Habit reminders",
      importance: Notifications.AndroidImportance.DEFAULT
    });
    await Notifications.setNotificationCategoryAsync(NOTIFICATION_CATEGORY_TASK, [
      {
        identifier: NOTIFICATION_ACTION_COMPLETE,
        buttonTitle: "Accept",
        options: { opensAppToForeground: false }
      },
      {
        identifier: NOTIFICATION_ACTION_DELAY,
        buttonTitle: "Delay 30m",
        options: { opensAppToForeground: false }
      }
    ]);
  }

  const current = await Notifications.getPermissionsAsync();
  if (current.granted) {
    return true;
  }
  const requested = await Notifications.requestPermissionsAsync();
  return requested.granted;
}

function mergeTasks(first: GeneratedTask[], second: GeneratedTask[]) {
  const byId = new Map<string, GeneratedTask>();
  for (const task of [...first, ...second]) {
    byId.set(task.id, task);
  }
  return Array.from(byId.values()).sort((a, b) => a.dueAt.localeCompare(b.dueAt));
}
