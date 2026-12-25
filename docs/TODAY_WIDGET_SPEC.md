# Karvaan Today Widget — Dynamic Island Live Activity Specification

## 1. Architecture & Shared Data Model
All four surfaces—**Dynamic Island**, **Lock-Screen Live Activity**, **In-App Today Card**, and **Home-Screen Widgets (iOS/Android)**—read from one canonical `LiveActivityContentState` evaluation (`src/utils/liveActivityEngine.ts` on web, `KarvaanTripAttributes.ContentState` on iOS, `AndroidLiveTripState` on Android).

- **APNs Payload Budget**: `< 4,096 bytes` enforced at serialization (`payloadBytes` verified in `liveActivityEngine.ts` and `apnsLiveActivityPush.ts`).
- **Top-Tag Accent Mapping**:
  - `Foodie`: `#DC2626` (Red)
  - `Nature`: `#16A34A` (Green)
  - `Culture`: `#2563EB` (Blue)
  - `Adventure`: `#EA580C` (Orange)
  - `Nightlife`: `#9333EA` (Purple)
- **Subtle Time-of-Day Theme**:
  - `morning` (`05:00–10:59` destination local): warm dawn tint
  - `day` (`11:00–18:59`): clean neutral surface
  - `night` (`19:00–04:59`): twilight indigo-charcoal surface

---

## 2. Motion Specification

| Interaction / Element | Curve / Timing | Details |
| :--- | :--- | :--- |
| **Island Compact <-> Expanded Morph** | Spring `response: 0.45, dampingFraction: 0.8` (`stiffness: 260, damping: 24, mass: 1`) | Smooth GPU layout morph with no overshoot bounce |
| **Continuous Island -> Today Card Hero Hand-Off** | Spring `0.45s, dampingFraction: 0.8` + `backdrop-filter: blur(0px -> 20px)` over `0.3s` | Preloaded data; destination cards slide down cleanly via layout animation |
| **Expanded Child Elements Stagger** | `40ms` (`0.04s`) per element | Header -> Stop Title -> Timeline Dots -> Tip -> Action Buttons |
| **Numbers & ETA / Countdown** | Tabular numerals (`tabular-nums` / `.monospacedDigit()`) + `.contentTransition(.numericText())` | Zero horizontal jitter as minutes/seconds change |
| **Active Stop Timeline Dot Pulse** | `1.2s` infinite ease-in-out pulse | **Disabled** in Low Power Mode and Reduced Motion |
| **Check-in Celebration** | `+1 Stamp` badge radial upward drift (`0.5s`, `scale 0.6 -> 1.45 -> 0`) | Followed immediately by existing `StampCheckInOverlay` |
| **Button Press Tactile Feedback** | `scale(0.96)` spring press (`>= 44px` / `44pt` touch targets) | Applied across Navigate, Check in, Skip, See alternatives, Dismiss |
| **Reduced Motion (`prefers-reduced-motion`)** | `0.2s` opacity cross-fade | Replaces all springs, hero slides, bursts, and dot pulsing |

---

## 3. State & Lifecycle Diagram (Including 8-Hour ActivityKit Restart Loop)

```
+---------------------------+
|      NO ACTIVE TRIP       |
|  (today < start or none)  |
+-------------+-------------+
              |
              |  Home Widget only: "Hampi in 12 days" / "Plan a trip"
              |  (NO Dynamic Island, NO Today Card)
              v
+-------------+-------------+       User sets trip dates spanning today
|   ACTIVE TRIP (PRE-AM)    | <-----------------------------------------+
|  today in [start..end]    |
|  before 08:00 local &     |
|  before 1st departure     |
+-------------+-------------+
              |
              |  Trigger: 08:00 local OR (1st stop - 30m) OR "Start my day"
              |  (APNs iOS 17.2+ push-to-start + local Activity.request fallback)
              v
+-------------+-------------+
|      ACTIVE TRIP DAY      |<-----------------------------+
|  Island: Compact/Expanded |                              |
|  Today Card pinned Home   |                              |
+--+----------+----------+--+                              |
   |          |          |                                 |
   |          |          +--- 7.5h elapsed (pre-8h limit) -+
   |          |               End current Activity & re-request
   |          |               fresh ActivityKit token seamlessly
   |          |
   |          +--- Stop closed / Disruption Alert
   |          |    -> Auto-expand Amber Alert ("See alternatives" -> Rescue)
   |          |
   |          +--- Distance <= 150m (Location On)
   |               -> Arrival State ("You're here. Check in?" -> Stamp Overlay)
   |
   |  All stops checked-in or skipped (or 0 stops -> Free Day)
   v
+--+------------------------+
|     END-OF-DAY STATE      |
|  "Day complete · X / Y"   |
|  2-minute countdown timer |
+-------------+-------------+
              |
              |  2 min elapsed OR local midnight
              v
+-------------+-------------+
|  TODAY ACTIVITY ENDED     |
|  Next trip day? Loop AM   |
|  Past endDate? After-Trip |
+-------------+-------------+
              |
              |  today > endDate (in destination local timezone)
              v
+-------------+-------------+
|        AFTER TRIP         |
|  End Live Activity        |
|  Remove Today Card        |
|  1-time Recap Notification|
+---------------------------+
```

---

## 4. Overlapping Trips & Timezone Rules
- **Destination Local Time**: Every trip evaluates `startDate <= todayLocalDate <= endDate` using `Intl.DateTimeFormat` / `TimeZone(identifier:)` for the trip's `timezone` (e.g. `Asia/Kolkata`, `Asia/Tokyo`). Changing timezone mid-trip immediately recalculates day number, morning/night theme, and running-late detection.
- **Overlapping Trips**: All active trips for today are sorted by the smallest absolute delta between current local time and their next upcoming stop slot; the nearest upcoming stop wins the Dynamic Island and Today Card.

---

## 5. QA Checklist

- [ ] **Visibility Guard (Before Trip)**: With trip starting in +12 days (or no trips), confirm **zero** Dynamic Island pill and **zero** Today Card on Home; confirm Home-Screen Small/Medium widgets show `"<City> in 12 days"` or `"Plan a trip"`.
- [ ] **Visibility Guard (Active Trip)**: Set trip dates to include today -> confirm Today Card pins at top of `/destinations` and Dynamic Island renders cleanly once morning start / `"Start my day"` fires.
- [ ] **Visibility Guard (After Trip)**: Set trip end date to yesterday -> confirm Live Activity closes, Today Card is removed, and the one-time `"Trip complete, view your recap"` banner appears once and dismisses permanently.
- [ ] **Compact / Minimal / Expanded**: Toggle between Minimal dot, Compact pill, and Expanded control center; verify `40ms` staggered reveal, `tabular-nums`, and `>= 44px` touch targets.
- [ ] **Hero Island-to-Card Hand-off**: Tap `"Open Today Card"` from the expanded island -> verifies navigation to `/destinations`, `0.45s` spring highlight, `0 -> 20px` backdrop blur wash, and destination cards sliding down cleanly.
- [ ] **Alert & Reroute Deep-Link**: Simulate stop closed alert -> Island auto-expands with amber tint (`"See alternatives"` / `"Dismiss"`); tapping `"See alternatives"` deep-links straight into `/itineraries` rerouting for that stop.
- [ ] **Arrival <= 150m & Stamp Check-in**: Simulate `85m` arrival -> switches to `"You're here. Check in?"`; tapping `"Check in"` triggers `+1` burst and opens existing `StampCheckInOverlay` without altering stamp/passport/badge screens.
- [ ] **End-of-Day 2-Minute Auto-Close**: Check in or skip the final stop of the day -> verifies `"Day complete"` 2-minute live countdown and automatic Island dismissal at `0:00`.
- [ ] **Free Day**: Day with `0` stops renders `"Free day in <City>"` with `"Find nearby"` link.
- [ ] **Simultaneous Stops**: Multiple unvisited stops sharing the same time slot display `"+1 more"` badge.
- [ ] **Running Late**: Advancing local time > 20 mins past next stop slot surfaces `"Running late?"` quick reroute link.
- [ ] **Edge Cases**:
  - Location Permission Off -> ETA & distance hidden, arrival disabled, `"Manual check-in"` shown.
  - iOS Live Activities Off -> once-only gentle prompt on Today Card (`"Enable"` / `"Not now"`).
  - `"Show trip on Dynamic Island"` toggle in Profile Settings -> turns Island immediately off/on.
  - `"Hide for today"` -> hides Island & Today Card only for current destination local date.
  - Low Power Mode -> disables pulsing dot & reduces motion intensity.
  - Offline Mode -> displays `"Offline"` badge and queues check-in/skip mutations cleanly.
  - 8-Hour ActivityKit Limit -> tracks active window and renews cleanly before `480m`.
  - Reduced Motion -> replaces springs/pulses with `0.2s` opacity cross-fade.
  - Payload Budget -> serialized ActivityKit JSON verified strictly `< 4,096` bytes.
