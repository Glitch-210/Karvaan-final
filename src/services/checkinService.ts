import { auth } from '../firebase';
import {
  type CheckInLocationInput,
  GPS_PRESENCE_DISCLAIMER,
  type ServerCheckInVerificationResult,
} from '../utils/checkinVerification';

export type GpsCaptureFailureStatus = 'denied' | 'unavailable' | 'timeout';

export type BrowserGpsCaptureResult =
  | { ok: true; location: CheckInLocationInput }
  | { ok: false; status: GpsCaptureFailureStatus; error: string };

export async function captureBrowserGpsPosition(
  options?: PositionOptions
): Promise<BrowserGpsCaptureResult> {
  if (typeof navigator === 'undefined' || !('geolocation' in navigator)) {
    return {
      ok: false,
      status: 'unavailable',
      error: 'Location services are unavailable in this browser. You can record a manual check-in instead.',
    };
  }

  return new Promise((resolve) => {
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        resolve({
          ok: true,
          location: {
            lat: pos.coords.latitude,
            lng: pos.coords.longitude,
            accuracy: pos.coords.accuracy,
            timestamp: pos.timestamp || Date.now(),
          },
        });
      },
      (err) => {
        if (err.code === 1) {
          resolve({
            ok: false,
            status: 'denied',
            error:
              'Location permission denied. Enable browser location access for GPS verification, or use Manual Check-in.',
          });
          return;
        }
        if (err.code === 3) {
          resolve({
            ok: false,
            status: 'timeout',
            error:
              'GPS fix timed out. Step outdoors or retry, or use Manual Check-in.',
          });
          return;
        }
        resolve({
          ok: false,
          status: 'unavailable',
          error:
            'Unable to obtain device location right now. You can use Manual Check-in instead.',
        });
      },
      {
        enableHighAccuracy: true,
        timeout: 10_000,
        maximumAge: 15_000,
        ...options,
      }
    );
  });
}

export interface ServerCheckInCallResponse {
  executed: boolean;
  httpStatus?: number;
  result: ServerCheckInVerificationResult;
}

export async function verifyStopCheckInWithServer(params: {
  itineraryId: string;
  dayNumber: number;
  stopId: string;
  location: CheckInLocationInput;
  requestId?: string;
}): Promise<ServerCheckInCallResponse> {
  const user = auth.currentUser;
  if (!user) {
    return {
      executed: false,
      httpStatus: 401,
      result: {
        ok: false,
        verified: false,
        code: 'AUTH_REQUIRED',
        status: 'rejected',
        thresholdMeters: 150,
        maxAccuracyMeters: 100,
        itineraryId: params.itineraryId,
        dayNumber: params.dayNumber,
        stopId: params.stopId,
        reason:
          'Sign in to run server-verified GPS check-ins. Guests can still record manual check-ins locally.',
        disclaimer: GPS_PRESENCE_DISCLAIMER,
      },
    };
  }

  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    return {
      executed: false,
      result: {
        ok: false,
        verified: false,
        code: 'STALE_LOCATION',
        status: 'rejected',
        thresholdMeters: 150,
        maxAccuracyMeters: 100,
        itineraryId: params.itineraryId,
        dayNumber: params.dayNumber,
        stopId: params.stopId,
        reason:
          'Offline mode: server GPS verification is unavailable. Record a manual check-in now and it will sync when back online.',
        disclaimer: GPS_PRESENCE_DISCLAIMER,
      },
    };
  }

  try {
    const idToken = await user.getIdToken();
    const requestId =
      params.requestId ||
      `chk-${params.itineraryId}-d${params.dayNumber}-${params.stopId}-${Date.now()}`;

    const response = await fetch('/api/checkins/verify', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${idToken}`,
      },
      signal: AbortSignal.timeout(9000),
      body: JSON.stringify({
        itineraryId: params.itineraryId,
        dayNumber: params.dayNumber,
        stopId: params.stopId,
        location: params.location,
        requestId,
      }),
    });

    const data = (await response
      .json()
      .catch(() => null)) as ServerCheckInVerificationResult | null;

    if (!data || typeof data !== 'object') {
      return {
        executed: true,
        httpStatus: response.status,
        result: {
          ok: false,
          verified: false,
          code: 'INVALID_COORDINATES',
          status: 'rejected',
          thresholdMeters: 150,
          maxAccuracyMeters: 100,
          reason: 'Unexpected response from check-in verification server.',
          disclaimer: GPS_PRESENCE_DISCLAIMER,
        },
      };
    }

    return {
      executed: true,
      httpStatus: response.status,
      result: data,
    };
  } catch {
    return {
      executed: false,
      result: {
        ok: false,
        verified: false,
        code: 'STALE_LOCATION',
        status: 'rejected',
        thresholdMeters: 150,
        maxAccuracyMeters: 100,
        itineraryId: params.itineraryId,
        dayNumber: params.dayNumber,
        stopId: params.stopId,
        reason:
          'Could not reach check-in verification service. You can retry GPS or record a manual check-in.',
        disclaimer: GPS_PRESENCE_DISCLAIMER,
      },
    };
  }
}
