import type { MaterialCommunityIcons } from "@expo/vector-icons";

export type WeatherDay = {
  dateKey: string;
  weatherCode: number;
  summary: string;
  icon: keyof typeof MaterialCommunityIcons.glyphMap;
  tempMaxF: number;
  tempMinF: number;
  precipitationChanceMax: number;
};

type GeocodeResponse = {
  results?: Array<{
    name?: string;
    admin1?: string;
    country?: string;
    latitude: number;
    longitude: number;
    timezone?: string;
  }>;
};

type ForecastResponse = {
  daily?: {
    time: string[];
    weather_code: number[];
    temperature_2m_max: number[];
    temperature_2m_min: number[];
    precipitation_probability_max?: number[];
  };
};

const MAX_PAST_DAYS = 92;
const MAX_FUTURE_DAYS = 16;

export async function fetchWeeklyWeather(locationQuery: string, startDateKey: string, endDateKey: string) {
  const resolvedLocation = await resolveLocation(locationQuery);
  const locationLabel = resolvedLocation.label;
  const clampedRange = clampToForecastWindow(startDateKey, endDateKey);
  if (!clampedRange) {
    return { locationLabel, days: [] as WeatherDay[] };
  }

  const query =
    `?latitude=${resolvedLocation.latitude}` +
    `&longitude=${resolvedLocation.longitude}` +
    `&start_date=${clampedRange.startDateKey}` +
    `&end_date=${clampedRange.endDateKey}` +
    `&daily=weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max` +
    `&temperature_unit=fahrenheit` +
    `&timezone=auto`;
  const forecastUrls = [
    `https://api.open-meteo.com/v1/forecast${query}`,
    // Fallback for past-date weeks where the standard forecast endpoint can fail.
    `https://historical-forecast-api.open-meteo.com/v1/forecast${query}`
  ];

  let daily: ForecastResponse["daily"];
  const errors: string[] = [];
  for (const url of forecastUrls) {
    try {
      const response = await fetch(url);
      if (!response.ok) {
        errors.push(`HTTP ${response.status}`);
        continue;
      }
      const body = (await response.json()) as ForecastResponse;
      if (!body.daily?.time?.length) {
        errors.push("No daily weather in response");
        continue;
      }
      daily = body.daily;
      break;
    } catch (error) {
      errors.push(error instanceof Error ? error.message : String(error));
    }
  }

  if (!daily?.time?.length) {
    const errorSuffix = errors.length > 0 ? ` (${errors.join(" | ")})` : "";
    throw new Error(`Weather fetch failed${errorSuffix}`);
  }

  const days: WeatherDay[] = daily.time.map((dateKey, index) => {
    const weatherCode = daily.weather_code[index] ?? 0;
    const tempMaxF = daily.temperature_2m_max[index] ?? 0;
    const tempMinF = daily.temperature_2m_min[index] ?? 0;
    const precipitationChanceMax = daily.precipitation_probability_max?.[index] ?? 0;
    const mapped = mapWeather(weatherCode);
    return {
      dateKey,
      weatherCode,
      summary: mapped.summary,
      icon: mapped.icon,
      tempMaxF,
      tempMinF,
      precipitationChanceMax
    };
  });

  return {
    locationLabel,
    days
  };
}

function clampToForecastWindow(startDateKey: string, endDateKey: string) {
  const today = new Date();
  const todayKey = toDateKey(new Date(today.getFullYear(), today.getMonth(), today.getDate()));
  const minKey = shiftDateKey(todayKey, -MAX_PAST_DAYS);
  const maxKey = shiftDateKey(todayKey, MAX_FUTURE_DAYS);
  const start = startDateKey < minKey ? minKey : startDateKey;
  const end = endDateKey > maxKey ? maxKey : endDateKey;
  if (start > end) {
    return null;
  }
  return { startDateKey: start, endDateKey: end };
}

function shiftDateKey(dateKey: string, days: number) {
  const date = parseDateKey(dateKey);
  date.setDate(date.getDate() + days);
  return toDateKey(date);
}

function parseDateKey(dateKey: string) {
  return new Date(`${dateKey}T00:00:00`);
}

function toDateKey(date: Date) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

async function resolveLocation(locationQuery: string) {
  const normalized = locationQuery.trim().replace(/\s+/g, " ");
  if (!normalized) {
    throw new Error("Location not found");
  }

  const latLonMatch = normalized.match(
    /^\s*(-?\d+(?:\.\d+)?)\s*,\s*(-?\d+(?:\.\d+)?)\s*$/
  );
  if (latLonMatch) {
    const latitude = Number.parseFloat(latLonMatch[1] ?? "");
    const longitude = Number.parseFloat(latLonMatch[2] ?? "");
    if (Number.isFinite(latitude) && Number.isFinite(longitude)) {
      return {
        latitude,
        longitude,
        label: `${latitude.toFixed(4)}, ${longitude.toFixed(4)}`
      };
    }
  }

  const candidates = Array.from(
    new Set(
      [
        normalized,
        normalized.replace(/,\s*/g, " "),
        normalized.toLowerCase().includes("usa") ? "" : `${normalized}, USA`,
        normalized.toLowerCase().includes("new jersey") || normalized.toLowerCase().includes("nj")
          ? ""
          : `${normalized}, New Jersey, USA`
      ].filter(Boolean)
    )
  );

  for (const candidate of candidates) {
    const geocodeUrl =
      `https://geocoding-api.open-meteo.com/v1/search` +
      `?name=${encodeURIComponent(candidate)}` +
      `&count=3&language=en&format=json`;
    const geocodeResponse = await fetch(geocodeUrl);
    if (!geocodeResponse.ok) {
      continue;
    }
    const geocode = (await geocodeResponse.json()) as GeocodeResponse;
    const top = geocode.results?.[0];
    if (!top) {
      continue;
    }
    const labelParts = [top.name, top.admin1, top.country].filter(Boolean);
    return {
      latitude: top.latitude,
      longitude: top.longitude,
      label: labelParts.join(", ") || candidate
    };
  }

  // Home-location fallback for this project's default.
  if (normalized.toLowerCase().includes("scotch plains")) {
    return {
      latitude: 40.6554,
      longitude: -74.3899,
      label: "Scotch Plains, New Jersey, United States"
    };
  }

  throw new Error("Location not found");
}

function mapWeather(code: number): { summary: string; icon: keyof typeof MaterialCommunityIcons.glyphMap } {
  if (code === 0) {
    return { summary: "Clear", icon: "weather-sunny" };
  }
  if (code === 1 || code === 2) {
    return { summary: "Partly cloudy", icon: "weather-partly-cloudy" };
  }
  if (code === 3) {
    return { summary: "Overcast", icon: "weather-cloudy" };
  }
  if (code === 45 || code === 48) {
    return { summary: "Fog", icon: "weather-fog" };
  }
  if ([51, 53, 55, 56, 57].includes(code)) {
    return { summary: "Drizzle", icon: "weather-rainy" };
  }
  if ([61, 63].includes(code)) {
    return { summary: "Rain", icon: "weather-rainy" };
  }
  if ([65, 80, 81, 82].includes(code)) {
    return { summary: "Heavy rain", icon: "weather-pouring" };
  }
  if ([66, 67, 96, 99].includes(code)) {
    return { summary: "Wintry mix", icon: "weather-hail" };
  }
  if ([71, 73, 75, 77, 85, 86].includes(code)) {
    return { summary: "Snow", icon: "weather-snowy" };
  }
  if (code === 95) {
    return { summary: "Thunderstorm", icon: "weather-lightning-rainy" };
  }
  return { summary: "Weather", icon: "weather-partly-cloudy" };
}
