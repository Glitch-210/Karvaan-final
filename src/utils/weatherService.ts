export interface CurrentWeatherMetrics {
  temperatureC: number;
  feelsLikeC: number;
  humidityPercent: number;
  windKmh: number;
  uvIndex: number | null;
  precipProbabilityPercent: number | null;
  conditionText: string;
  iconName: string;
  isDaytime: boolean;
}

export interface DailyForecastEntry {
  dateIso: string;
  dayShort: string;
  dateLabel: string;
  minTempC: number;
  maxTempC: number;
  conditionText: string;
  nightConditionText?: string;
  iconName: string;
  precipProbabilityPercent: number;
  uvIndexMax: number | null;
  windMaxKmh: number | null;
  humidityPercent: number | null;
}

export interface DestinationWeatherData {
  source: 'open-meteo';
  resolvedAt: number;
  current: CurrentWeatherMetrics;
  daily: DailyForecastEntry[];
}

// Session-only memory cache (never persisted to localStorage)
const weatherMemoryCache: Record<string, DestinationWeatherData> = {};

function mapWmoCodeToCondition(
  code: number,
  isDaytime = true
): { text: string; iconName: string } {
  if (code === 0) {
    return {
      text: isDaytime ? 'Clear & sunny' : 'Clear sky',
      iconName: isDaytime ? 'wb_sunny' : 'clear_night',
    };
  }
  if (code === 1 || code === 2) {
    return {
      text: 'Partly cloudy',
      iconName: isDaytime ? 'partly_cloudy_day' : 'nights_stay',
    };
  }
  if (code === 3) {
    return { text: 'Overcast', iconName: 'cloud' };
  }
  if (code === 45 || code === 48) {
    return { text: 'Misty & foggy', iconName: 'foggy' };
  }
  if (code >= 51 && code <= 57) {
    return { text: 'Light drizzle', iconName: 'rainy' };
  }
  if ((code >= 61 && code <= 67) || (code >= 80 && code <= 82)) {
    return { text: 'Rain showers', iconName: 'rainy' };
  }
  if (code >= 71 && code <= 77) {
    return { text: 'Snow showers', iconName: 'ac_unit' };
  }
  if (code >= 95) {
    return { text: 'Thunderstorms', iconName: 'thunderstorm' };
  }
  return {
    text: 'Mild conditions',
    iconName: isDaytime ? 'partly_cloudy_day' : 'nights_stay',
  };
}

function formatDayMeta(isoDate: string, idx: number): {
  dayShort: string;
  dateLabel: string;
} {
  const parts = isoDate.split('-').map(Number);
  if (parts.length !== 3 || parts.some(Number.isNaN)) {
    return {
      dayShort: idx === 0 ? 'Today' : `Day ${idx + 1}`,
      dateLabel: isoDate,
    };
  }
  const dt = new Date(Date.UTC(parts[0], parts[1] - 1, parts[2]));
  const dayShort =
    idx === 0
      ? 'Today'
      : dt.toLocaleDateString('en-IN', { weekday: 'short', timeZone: 'UTC' });
  const dateLabel = dt.toLocaleDateString('en-IN', {
    day: 'numeric',
    month: 'short',
    timeZone: 'UTC',
  });
  return { dayShort, dateLabel };
}

interface OpenMeteoForecastResponse {
  current?: {
    temperature_2m?: number;
    apparent_temperature?: number;
    relative_humidity_2m?: number;
    wind_speed_10m?: number;
    weather_code?: number;
    is_day?: number;
  };
  daily?: {
    time?: string[];
    weather_code?: number[];
    temperature_2m_max?: number[];
    temperature_2m_min?: number[];
    precipitation_probability_max?: number[];
    uv_index_max?: number[];
    wind_speed_10m_max?: number[];
  };
}

async function geocodeWithOpenMeteo(
  destinationName: string,
  signal?: AbortSignal
): Promise<{ lat: number; lng: number } | null> {
  const cleanedName = destinationName.replace(/\s+Valley$/i, '').trim();
  const url = new URL('https://geocoding-api.open-meteo.com/v1/search');
  url.searchParams.set('name', cleanedName);
  url.searchParams.set('count', '1');
  url.searchParams.set('countryCode', 'IN');

  const res = await fetch(url.toString(), { signal });
  if (!res.ok) return null;
  const data = (await res.json()) as {
    results?: { latitude?: number; longitude?: number }[];
  };
  const first = data.results?.[0];
  if (
    typeof first?.latitude === 'number' &&
    typeof first?.longitude === 'number'
  ) {
    return { lat: first.latitude, lng: first.longitude };
  }
  return null;
}

async function fetchOpenMeteoWeather(
  lat: number,
  lng: number,
  signal?: AbortSignal
): Promise<DestinationWeatherData> {
  const url = new URL('https://api.open-meteo.com/v1/forecast');
  url.searchParams.set('latitude', String(lat));
  url.searchParams.set('longitude', String(lng));
  url.searchParams.set(
    'current',
    'temperature_2m,apparent_temperature,relative_humidity_2m,wind_speed_10m,weather_code,is_day'
  );
  url.searchParams.set(
    'daily',
    'weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max,uv_index_max,wind_speed_10m_max'
  );
  url.searchParams.set('forecast_days', '5');
  url.searchParams.set('timezone', 'auto');

  const res = await fetch(url.toString(), { signal });
  if (!res.ok) {
    throw new Error(`Forecast request failed (${res.status}).`);
  }
  const data = (await res.json()) as OpenMeteoForecastResponse;

  const isDaytime = data.current?.is_day !== 0;
  const currentCode = data.current?.weather_code ?? 0;
  const currentMapped = mapWmoCodeToCondition(currentCode, isDaytime);

  const times = Array.isArray(data.daily?.time) ? data.daily.time : [];
  if (times.length === 0) {
    throw new Error('No daily forecast entries returned.');
  }

  const daily: DailyForecastEntry[] = times.slice(0, 5).map((iso, idx) => {
    const code = data.daily?.weather_code?.[idx] ?? 0;
    const mapped = mapWmoCodeToCondition(code, true);
    const { dayShort, dateLabel } = formatDayMeta(iso, idx);
    return {
      dateIso: iso,
      dayShort,
      dateLabel,
      minTempC: Math.round(data.daily?.temperature_2m_min?.[idx] ?? 16),
      maxTempC: Math.round(data.daily?.temperature_2m_max?.[idx] ?? 26),
      conditionText: mapped.text,
      iconName: mapped.iconName,
      precipProbabilityPercent: Math.round(
        data.daily?.precipitation_probability_max?.[idx] ?? 0
      ),
      uvIndexMax:
        typeof data.daily?.uv_index_max?.[idx] === 'number'
          ? Math.round(data.daily.uv_index_max[idx])
          : null,
      windMaxKmh:
        typeof data.daily?.wind_speed_10m_max?.[idx] === 'number'
          ? Math.round(data.daily.wind_speed_10m_max[idx])
          : null,
      humidityPercent: null,
    };
  });

  const current: CurrentWeatherMetrics = {
    temperatureC: Math.round(data.current?.temperature_2m ?? daily[0].maxTempC),
    feelsLikeC: Math.round(
      data.current?.apparent_temperature ??
        data.current?.temperature_2m ??
        daily[0].maxTempC
    ),
    humidityPercent: Math.round(data.current?.relative_humidity_2m ?? 50),
    windKmh: Math.round(data.current?.wind_speed_10m ?? 10),
    uvIndex: daily[0]?.uvIndexMax ?? null,
    precipProbabilityPercent: daily[0]?.precipProbabilityPercent ?? null,
    conditionText: currentMapped.text,
    iconName: currentMapped.iconName,
    isDaytime,
  };

  return {
    source: 'open-meteo',
    resolvedAt: Date.now(),
    current,
    daily,
  };
}

export async function fetchDestinationWeather(params: {
  destinationId: string;
  destinationName: string;
  lat?: number;
  lng?: number;
  forceRefresh?: boolean;
  signal?: AbortSignal;
}): Promise<DestinationWeatherData> {
  const {
    destinationId,
    destinationName,
    lat,
    lng,
    forceRefresh = false,
    signal,
  } = params;

  const cached = weatherMemoryCache[destinationId];
  const TEN_MINUTES_MS = 10 * 60 * 1000;
  if (
    !forceRefresh &&
    cached &&
    Date.now() - cached.resolvedAt < TEN_MINUTES_MS
  ) {
    return cached;
  }

  let resolvedLat = lat;
  let resolvedLng = lng;

  if (typeof resolvedLat !== 'number' || typeof resolvedLng !== 'number') {
    const geocoded = await geocodeWithOpenMeteo(destinationName, signal);
    if (!geocoded) {
      throw new Error(`Could not locate coordinates for ${destinationName}.`);
    }
    resolvedLat = geocoded.lat;
    resolvedLng = geocoded.lng;
  }

  const result = await fetchOpenMeteoWeather(resolvedLat, resolvedLng, signal);
  weatherMemoryCache[destinationId] = result;
  return result;
}

export function derivePackingCues(weather: DestinationWeatherData): string[] {
  const cues: string[] = [];
  const mins = weather.daily.map((d) => d.minTempC);
  const maxs = weather.daily.map((d) => d.maxTempC);
  const minTemp = Math.min(...mins, weather.current.temperatureC);
  const maxTemp = Math.max(...maxs, weather.current.temperatureC);
  const maxRain = Math.max(
    ...weather.daily.map((d) => d.precipProbabilityPercent),
    weather.current.precipProbabilityPercent ?? 0
  );
  const maxUv = Math.max(
    ...weather.daily.map((d) => d.uvIndexMax ?? 0),
    weather.current.uvIndex ?? 0
  );
  const maxWind = Math.max(
    ...weather.daily.map((d) => d.windMaxKmh ?? 0),
    weather.current.windKmh
  );

  if (minTemp <= 8) {
    cues.push(
      `Thermal base layers & insulated jacket for cold nights (${minTemp}°C lows)`
    );
  } else if (minTemp <= 16) {
    cues.push(
      `Light fleece or wool layer for crisp mornings & evenings (${minTemp}°C lows)`
    );
  }

  if (maxTemp >= 30) {
    cues.push(
      `Breathable cottons, sun hat & refillable bottle (${maxTemp}°C highs)`
    );
  } else if (maxTemp >= 23 && minTemp > 14) {
    cues.push(
      `Airy daytime wear with a light overshirt for evening breezes`
    );
  }

  if (maxRain >= 40) {
    cues.push(
      `Packable rain jacket or umbrella & grip-sole shoes (${maxRain}% rain risk)`
    );
  } else if (maxRain >= 20) {
    cues.push(`Compact umbrella just in case of passing showers (${maxRain}%)`);
  }

  if (maxUv >= 6) {
    cues.push(`SPF 50 sunscreen & UV sunglasses for midday outdoors`);
  }

  if (maxWind >= 22) {
    cues.push(`Windproof outer shell for breezy viewpoints (${maxWind} km/h)`);
  }

  if (cues.length === 0) {
    cues.push(
      `Comfortable walking shoes, layered tees & light evening wrap (${minTemp}°–${maxTemp}°C)`
    );
  }

  return cues.slice(0, 3);
}
