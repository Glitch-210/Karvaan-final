import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { usePlaceResolver } from '../hooks/usePlaceResolver';
import { Destination } from '../types/karvaan';
import {
  derivePackingCues,
  DestinationWeatherData,
  fetchDestinationWeather,
} from '../utils/weatherService';

interface WeatherForecastWidgetProps {
  destination: Destination;
}

export const WeatherForecastWidget: React.FC<WeatherForecastWidgetProps> = ({
  destination,
}) => {
  const placeItems = useMemo(
    () => [
      {
        id: destination.id,
        query: `${destination.name}, ${destination.state}, India`,
      },
    ],
    [destination.id, destination.name, destination.state]
  );

  const { locations, isResolving } = usePlaceResolver(placeItems, true);
  const resolvedCoords = locations[destination.id];

  const [weather, setWeather] = useState<DestinationWeatherData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [selectedDayIdx, setSelectedDayIdx] = useState(0);
  const [refreshTick, setRefreshTick] = useState(0);

  const loadWeather = useCallback(
    (forceRefresh: boolean, signal?: AbortSignal) => {
      setLoading(true);
      setError(null);

      fetchDestinationWeather({
        destinationId: destination.id,
        destinationName: destination.name,
        lat: resolvedCoords?.lat,
        lng: resolvedCoords?.lng,
        forceRefresh,
        signal,
      })
        .then((data) => {
          if (signal?.aborted) return;
          setWeather(data);
          setSelectedDayIdx(0);
          setLoading(false);
        })
        .catch((err: unknown) => {
          if (signal?.aborted) return;
          setError(
            err instanceof Error
              ? err.message
              : 'Live weather forecast unavailable right now.'
          );
          setLoading(false);
        });
    },
    [
      destination.id,
      destination.name,
      resolvedCoords?.lat,
      resolvedCoords?.lng,
    ]
  );

  useEffect(() => {
    // Wait briefly if Places API is actively resolving coordinates on first mount
    if (isResolving && !resolvedCoords) return;

    const controller = new AbortController();
    loadWeather(refreshTick > 0, controller.signal);
    return () => controller.abort();
  }, [isResolving, resolvedCoords, loadWeather, refreshTick]);

  const packingCues = useMemo(
    () => (weather ? derivePackingCues(weather) : []),
    [weather]
  );

  const activeDay = weather?.daily[selectedDayIdx] ?? weather?.daily[0];

  return (
    <section
      aria-label={`Weather forecast for ${destination.name}`}
      className="bg-[#f9f2ef] rounded-2xl p-4 md:p-5 border border-[#e0c0b1]/35 space-y-4"
    >
      {/* Header */}
      <div className="flex items-center justify-between gap-2">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <span className="material-symbols-outlined text-[#ff7a1a] text-[20px]">
              partly_cloudy_day
            </span>
            <h2 className="font-display text-[17px] font-semibold text-[#1d1b19] truncate">
              Weather &amp; 5-Day Outlook
            </h2>
          </div>
          <p className="text-[12px] text-[#584236] mt-0.5 truncate">
            {destination.name}, {destination.state} · Live conditions for packing
          </p>
        </div>

        <button
          type="button"
          onClick={() => setRefreshTick((t) => t + 1)}
          disabled={loading}
          aria-label="Refresh weather forecast"
          className="min-w-[44px] min-h-[44px] rounded-full hover:bg-white/80 disabled:opacity-50 flex items-center justify-center text-[#584236] transition-colors shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#ff7a1a]"
        >
          <span
            className={`material-symbols-outlined text-[19px] ${
              loading ? 'animate-spin' : ''
            }`}
          >
            refresh
          </span>
        </button>
      </div>

      {/* Loading Skeleton */}
      {loading && !weather && (
        <div className="space-y-3" aria-busy="true">
          <div className="flex items-center justify-between py-2">
            <div className="h-9 w-36 rounded-lg bg-[#e7e1de]/70 animate-pulse" />
            <div className="h-5 w-28 rounded-lg bg-[#e7e1de]/70 animate-pulse" />
          </div>
          <div className="grid grid-cols-5 gap-2">
            {[0, 1, 2, 3, 4].map((slot) => (
              <div
                key={slot}
                className="h-24 rounded-xl bg-white/70 animate-pulse"
              />
            ))}
          </div>
        </div>
      )}

      {/* Offline / Fallback State */}
      {!loading && error && !weather && (
        <div className="pt-1 border-t border-[#e0c0b1]/30 space-y-2.5">
          <div className="flex items-center justify-between gap-3">
            <div>
              <p className="text-[14px] font-semibold text-[#1d1b19] tabular-nums">
                Typical climate: {destination.weather}
              </p>
              <p className="text-[12px] text-[#584236] mt-0.5">{error}</p>
            </div>
            <button
              type="button"
              onClick={() => setRefreshTick((t) => t + 1)}
              className="min-h-[40px] px-4 py-2 rounded-full bg-white text-[#9c4500] text-[12px] font-semibold border border-[#e0c0b1]/45 hover:bg-[#ffdbca]/40 shrink-0 cursor-pointer"
            >
              Retry
            </button>
          </div>
        </div>
      )}

      {/* Live Forecast Content */}
      {weather && (
        <>
          {/* Current Conditions */}
          <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-[#e0c0b1]/30">
            <div className="flex items-center gap-3">
              <div className="w-11 h-11 rounded-full bg-white flex items-center justify-center text-[#ff7a1a] shrink-0">
                <span className="material-symbols-outlined text-[24px]">
                  {weather.current.iconName}
                </span>
              </div>
              <div>
                <div className="flex items-baseline gap-2">
                  <span className="font-display text-[28px] leading-none font-bold text-[#1d1b19] tabular-nums">
                    {weather.current.temperatureC}°C
                  </span>
                  <span className="text-[14px] font-medium text-[#584236]">
                    {weather.current.conditionText}
                  </span>
                </div>
                <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[12px] text-[#584236] mt-1 tabular-nums">
                  <span>Feels {weather.current.feelsLikeC}°</span>
                  <span aria-hidden="true">·</span>
                  <span>Humidity {weather.current.humidityPercent}%</span>
                  <span aria-hidden="true">·</span>
                  <span>Wind {weather.current.windKmh} km/h</span>
                  {weather.current.uvIndex !== null && (
                    <>
                      <span aria-hidden="true">·</span>
                      <span>UV {weather.current.uvIndex}</span>
                    </>
                  )}
                </div>
              </div>
            </div>
          </div>

          {/* Interactive 5-Day Outlook Grid */}
          <div
            className="grid grid-cols-5 gap-1.5"
            role="tablist"
            aria-label="5-day weather forecast"
          >
            {weather.daily.map((day, idx) => {
              const isSelected = idx === selectedDayIdx;
              return (
                <button
                  key={day.dateIso}
                  type="button"
                  role="tab"
                  aria-selected={isSelected}
                  onClick={() => setSelectedDayIdx(idx)}
                  className={`min-h-[44px] rounded-xl px-1.5 py-2.5 flex flex-col items-center text-center transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#ff7a1a] ${
                    isSelected
                      ? 'bg-white shadow-sm text-[#1d1b19]'
                      : 'hover:bg-white/55 text-[#584236]'
                  }`}
                >
                  <span
                    className={`text-[12px] font-semibold leading-tight ${
                      isSelected ? 'text-[#9c4500]' : 'text-[#1d1b19]'
                    }`}
                  >
                    {day.dayShort}
                  </span>
                  <span className="text-[10px] text-[#8c7264] tabular-nums mt-0.5">
                    {day.dateLabel}
                  </span>
                  <span
                    className={`material-symbols-outlined text-[21px] my-1.5 ${
                      isSelected ? 'text-[#ff7a1a]' : 'text-[#9c4500]/80'
                    }`}
                  >
                    {day.iconName}
                  </span>
                  <div className="text-[12px] font-semibold tabular-nums leading-tight">
                    <span className="text-[#1d1b19]">{day.maxTempC}°</span>
                    <span className="text-[#8c7264] font-normal">
                      {' '}
                      / {day.minTempC}°
                    </span>
                  </div>
                  <span className="text-[10px] text-[#584236] tabular-nums mt-1">
                    {day.precipProbabilityPercent}% rain
                  </span>
                </button>
              );
            })}
          </div>

          {/* Selected Day Snapshot */}
          {activeDay && (
            <div className="flex flex-wrap items-center justify-between gap-2 text-[12px] text-[#584236] pt-2 border-t border-[#e0c0b1]/25 tabular-nums">
              <span>
                <strong className="text-[#1d1b19] font-semibold">
                  {activeDay.dayShort} ({activeDay.dateLabel}):
                </strong>{' '}
                {activeDay.conditionText}
                {activeDay.nightConditionText
                  ? ` · Night: ${activeDay.nightConditionText}`
                  : ''}
              </span>
              <span>
                Rain {activeDay.precipProbabilityPercent}%
                {activeDay.windMaxKmh !== null
                  ? ` · Wind ${activeDay.windMaxKmh} km/h`
                  : ''}
                {activeDay.uvIndexMax !== null
                  ? ` · Max UV ${activeDay.uvIndexMax}`
                  : ''}
              </span>
            </div>
          )}

          {/* Packing Guidance Derived from Forecast */}
          {packingCues.length > 0 && (
            <div className="pt-2.5 border-t border-[#e0c0b1]/30 space-y-1.5">
              <h3 className="text-[13px] font-semibold text-[#1d1b19]">
                Packing guidance from this outlook
              </h3>
              <ul className="space-y-1 text-[12px] text-[#584236] leading-relaxed">
                {packingCues.map((cue) => (
                  <li key={cue} className="flex items-start gap-2">
                    <span
                      aria-hidden="true"
                      className="text-[#ff7a1a] font-bold leading-5"
                    >
                      ·
                    </span>
                    <span>{cue}</span>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </>
      )}
    </section>
  );
};
