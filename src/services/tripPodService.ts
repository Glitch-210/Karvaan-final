import { auth } from '../firebase';
import type {
  FirestoreTribe,
  PodSuggestion,
  PodSuggestionKind,
  SavedItinerary,
  TripPodInvitation,
  TripPodRole,
} from '../types/karvaan';

async function getRequiredIdToken(): Promise<string> {
  const user = auth.currentUser;
  if (!user) {
    throw new Error('Please sign in to collaborate in Trip Pods.');
  }
  return user.getIdToken();
}

export interface CreatePodInviteResponse {
  ok: true;
  inviteCode: string;
  invitation: TripPodInvitation;
}

export async function createPodInvitation(params: {
  podId: string;
  role: Exclude<TripPodRole, 'owner'>;
  invitedEmail?: string;
  expiresInHours?: number;
}): Promise<CreatePodInviteResponse> {
  const token = await getRequiredIdToken();
  const res = await fetch(
    `/api/pods/${encodeURIComponent(params.podId)}/invitations`,
    {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({
        role: params.role,
        invitedEmail: params.invitedEmail?.trim() || undefined,
        expiresInHours: params.expiresInHours,
      }),
    }
  );
  const data = (await res.json().catch(() => ({}))) as {
    ok?: boolean;
    error?: string;
    inviteCode?: string;
    invitation?: TripPodInvitation;
  };
  if (!res.ok || !data.ok || !data.inviteCode || !data.invitation) {
    throw new Error(data.error || 'Could not create Trip Pod invitation.');
  }
  return {
    ok: true,
    inviteCode: data.inviteCode,
    invitation: data.invitation,
  };
}

export async function revokePodInvitation(
  podId: string,
  inviteId: string
): Promise<void> {
  const token = await getRequiredIdToken();
  const res = await fetch(
    `/api/pods/${encodeURIComponent(podId)}/invitations/${encodeURIComponent(inviteId)}/revoke`,
    {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({}),
    }
  );
  const data = (await res.json().catch(() => ({}))) as {
    ok?: boolean;
    error?: string;
  };
  if (!res.ok || !data.ok) {
    throw new Error(data.error || 'Could not revoke invitation.');
  }
}

export interface AcceptPodInviteResponse {
  ok: true;
  podId: string;
  role: Exclude<TripPodRole, 'owner'>;
  pod?: FirestoreTribe;
}

export async function acceptPodInvitation(
  inviteCode: string
): Promise<AcceptPodInviteResponse> {
  const token = await getRequiredIdToken();
  const res = await fetch('/api/pods/invitations/accept', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify({ inviteCode: inviteCode.trim() }),
  });
  const data = (await res.json().catch(() => ({}))) as {
    ok?: boolean;
    error?: string;
    podId?: string;
    role?: Exclude<TripPodRole, 'owner'>;
    pod?: FirestoreTribe;
  };
  if (!res.ok || !data.ok || !data.podId || !data.role) {
    throw new Error(data.error || 'Could not accept Trip Pod invitation.');
  }
  return {
    ok: true,
    podId: data.podId,
    role: data.role,
    pod: data.pod,
  };
}

export async function createPodSuggestion(
  podId: string,
  payload: {
    kind: PodSuggestionKind;
    targetDayNumber: number;
    toDayNumber?: number;
    targetStopId?: string;
    orderedStopIds?: string[];
    placeId?: string;
    proposedTime?: string;
    explanation: string;
  }
): Promise<PodSuggestion> {
  const token = await getRequiredIdToken();
  const res = await fetch(
    `/api/pods/${encodeURIComponent(podId)}/suggestions`,
    {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify(payload),
    }
  );
  const data = (await res.json().catch(() => ({}))) as {
    ok?: boolean;
    error?: string;
    suggestion?: PodSuggestion;
  };
  if (!res.ok || !data.ok || !data.suggestion) {
    throw new Error(data.error || 'Could not submit suggestion.');
  }
  return data.suggestion;
}

export async function decidePodSuggestion(
  podId: string,
  suggestionId: string,
  action: 'approve' | 'reject' | 'apply',
  options?: {
    decisionNote?: string;
    expectedItineraryUpdatedAtMillis?: number;
  }
): Promise<{
  status: 'approved' | 'rejected' | 'applied';
  itinerary?: SavedItinerary;
}> {
  const token = await getRequiredIdToken();
  const res = await fetch(
    `/api/pods/${encodeURIComponent(podId)}/suggestions/${encodeURIComponent(suggestionId)}/decision`,
    {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({
        action,
        decisionNote: options?.decisionNote?.trim() || undefined,
        expectedItineraryUpdatedAtMillis: options?.expectedItineraryUpdatedAtMillis,
      }),
    }
  );
  const data = (await res.json().catch(() => ({}))) as {
    ok?: boolean;
    error?: string;
    status?: 'approved' | 'rejected' | 'applied';
    itinerary?: SavedItinerary;
  };
  if (!res.ok || !data.ok || !data.status) {
    throw new Error(data.error || `Could not ${action} suggestion.`);
  }
  return {
    status: data.status,
    itinerary: data.itinerary,
  };
}

export async function validatePodItinerary(
  podId: string,
  itinerary: SavedItinerary
): Promise<{ valid: boolean; itinerary?: SavedItinerary; error?: string }> {
  const token = await getRequiredIdToken();
  const res = await fetch(
    `/api/pods/${encodeURIComponent(podId)}/validate-itinerary`,
    {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({ itinerary }),
    }
  );
  const data = (await res.json().catch(() => ({}))) as {
    valid?: boolean;
    itinerary?: SavedItinerary;
    error?: string;
  };
  return {
    valid: Boolean(res.ok && data.valid),
    itinerary: data.itinerary,
    error: data.error,
  };
}

