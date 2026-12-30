import React, { useCallback, useMemo, useState } from 'react';
import { resolveKnownIndianPlace } from '../../data/indiaPlacesCoords';
import { useAutocompleteSuggestions } from '../../hooks/useAutocompleteSuggestions';
import { GeocodingSuggestion } from '../../services/geocodingService';
import { PlaceAttribution, TravelMapMarker } from '../../types/karvaan';
import { TravelMap } from './TravelMap';

export interface SelectedIndiaPlace {
  title: string;
  formattedAddress?: string;
  lat: number;
  lng: number;
  placeId: string;
  previewPhotoUri?: string;
  photoAttribution?: PlaceAttribution;
}

interface IndiaPlaceAutocompleteInputProps {
  value: string;
  onChangeText: (text: string) => void;
  onSelectPlace: (place: SelectedIndiaPlace) => void;
  selectedPlace: SelectedIndiaPlace | null;
  destinationHint: string;
  isOffline: boolean;
}

export const IndiaPlaceAutocompleteInput: React.FC<
  IndiaPlaceAutocompleteInputProps
> = ({
  value,
  onChangeText,
  onSelectPlace,
  selectedPlace,
  destinationHint,
  isOffline,
}) => {
  const [dropdownOpen, setDropdownOpen] = useState(false);

  const destinationBias = useMemo(
    () => resolveKnownIndianPlace(destinationHint, destinationHint),
    [destinationHint]
  );

  const { suggestions, isLoading, error, retry, reset } =
    useAutocompleteSuggestions(
      value,
      {
        biasLat: destinationBias.lat,
        biasLng: destinationBias.lng,
        limit: 6,
      },
      dropdownOpen
    );

  const handlePickSuggestion = useCallback(
    (suggestion: GeocodingSuggestion) => {
      const chosen: SelectedIndiaPlace = {
        title: suggestion.title,
        formattedAddress: suggestion.formattedAddress,
        lat: suggestion.lat,
        lng: suggestion.lng,
        placeId: suggestion.id,
        photoAttribution:
          suggestion.source === 'photon'
            ? {
                displayName: 'OpenStreetMap via Photon',
                uri: 'https://www.openstreetmap.org/copyright',
              }
            : undefined,
      };
      onSelectPlace(chosen);
      onChangeText(chosen.title);
      setDropdownOpen(false);
      reset();
    },
    [onSelectPlace, onChangeText, reset]
  );

  const previewMarkers: TravelMapMarker[] = useMemo(() => {
    if (!selectedPlace) return [];
    return [
      {
        id: selectedPlace.placeId,
        lat: selectedPlace.lat,
        lng: selectedPlace.lng,
        category: 'Culture',
        state: 'upcoming',
        label: '1',
        title: selectedPlace.title,
        selected: true,
      },
    ];
  }, [selectedPlace]);

  return (
    <div className="space-y-3">
      <div className="relative">
        <div className="relative">
          <span className="material-symbols-outlined text-[16px] text-[#9c4500] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none">
            search
          </span>
          <input
            type="text"
            required
            value={value}
            onFocus={() => setDropdownOpen(true)}
            onChange={(e) => {
              onChangeText(e.target.value);
              setDropdownOpen(true);
            }}
            placeholder={`Search in ${destinationHint} or anywhere in India (min 3 chars)`}
            className="w-full min-h-[44px] min-[900px]:min-h-[34px] pl-9 pr-3 rounded-xl bg-[#f9f2ef] text-[13px] leading-[1.45] text-[#1d1b19] placeholder:text-[#584236] border border-[#e0c0b1]/45 focus:outline-none focus:ring-2 focus:ring-[#ff7a1a]"
          />
        </div>

        {dropdownOpen &&
          value.trim().length >= 3 &&
          (isLoading || suggestions.length > 0 || error) && (
            <div className="absolute left-0 right-0 mt-2 z-30 bg-white rounded-2xl shadow-lg border border-[#e0c0b1]/50 overflow-hidden max-h-64 overflow-y-auto">
              {isLoading && (
                <div className="px-3 py-2 text-[12px] leading-[1.4] text-[#584236]">
                  Searching OpenStreetMap places...
                </div>
              )}

              {error && (
                <div className="px-3 py-2 text-[12px] leading-[1.4] text-[#93000a] flex items-center justify-between gap-3">
                  <span>Could not fetch suggestions.</span>
                  <button
                    type="button"
                    onClick={retry}
                    className="min-h-[44px] min-[900px]:min-h-0 min-[900px]:h-[30px] px-3 text-[13px] leading-[1.45] font-semibold underline cursor-pointer shrink-0"
                  >
                    Retry
                  </button>
                </div>
              )}

              {!isLoading &&
                suggestions.map((suggestion) => (
                  <button
                    key={suggestion.id}
                    type="button"
                    onClick={() => handlePickSuggestion(suggestion)}
                    className="w-full min-h-[44px] min-[900px]:min-h-[36px] text-left px-3 py-2 hover:bg-[#fef8f4] border-b last:border-b-0 border-[#e0c0b1]/25 flex items-start justify-between gap-3 cursor-pointer"
                  >
                    <div className="flex items-start gap-2 min-w-0">
                      <span className="material-symbols-outlined text-[16px] text-[#9c4500] mt-0.5 shrink-0">
                        location_on
                      </span>
                      <div className="min-w-0">
                        <p className="text-[13px] leading-[1.45] font-semibold text-[#1d1b19] break-words">
                          {suggestion.title}
                        </p>
                        <p className="text-[12px] leading-[1.4] text-[#584236] break-words">
                          {suggestion.subtitle}
                        </p>
                      </div>
                    </div>
                    <span className="text-[12px] leading-[1.4] font-semibold text-[#773300] shrink-0">
                      Pin
                    </span>
                  </button>
                ))}
            </div>
          )}
      </div>

      {selectedPlace && (
        <div className="space-y-3">
          <TravelMap
            id="place-search-pin-preview"
            mode="interactive"
            center={{ lat: selectedPlace.lat, lng: selectedPlace.lng }}
            zoom={14}
            markers={previewMarkers}
            isOffline={isOffline}
            heightClassName="h-[140px]"
          />

          <div className="flex items-start justify-between gap-3 p-3 rounded-2xl bg-[#f9f2ef]">
            <div className="min-w-0 flex-1 space-y-1">
              <p className="text-[14px] leading-[1.35] font-bold text-[#1d1b19] break-words">
                {selectedPlace.title}
              </p>
              {selectedPlace.formattedAddress && (
                <p className="text-[12px] leading-[1.4] text-[#584236] break-words">
                  {selectedPlace.formattedAddress}
                </p>
              )}
              <p className="text-[12px] leading-[1.4] text-[#584236] tabular-nums">
                {selectedPlace.lat.toFixed(4)}, {selectedPlace.lng.toFixed(4)}
              </p>
            </div>
            <span className="px-3 py-1 rounded-full bg-[#DCFCE7] text-[#15803D] text-[12px] leading-[1.4] font-bold shrink-0">
              Pinned
            </span>
          </div>
        </div>
      )}
    </div>
  );
};
