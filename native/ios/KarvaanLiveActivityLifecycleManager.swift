import ActivityKit
import Foundation
import UserNotifications

// MARK: - Live Activity Lifecycle, Push-to-Start, and 8-Hour Restart Manager
@available(iOS 16.2, *)
public final class KarvaanLiveActivityLifecycleManager: @unchecked Sendable {
    public static let shared = KarvaanLiveActivityLifecycleManager()

    private let maxActiveHoursBeforeRestart: TimeInterval = 7.5 * 3600 // Re-request before iOS 8h limit
    private var restartTimer: Timer?
    private var activeSessionStartedAt: Date?

    private init() {}

    // Call at app launch to observe iOS 17.2+ push-to-start token and register with Karvaan backend
    public func observePushToStartTokens(onToken: @escaping @Sendable (String) -> Void) {
        if #available(iOS 17.2, *) {
            Task {
                for await tokenData in Activity<KarvaanTripAttributes>.pushToStartTokenUpdates {
                    let hexToken = tokenData.map { String(format: "%02x", $0) }.joined()
                    onToken(hexToken)
                }
            }
        }
    }

    // Start Live Activity locally when morning trigger, first departure, or "Start my day" fires
    public func startOrRestartForToday(
        attributes: KarvaanTripAttributes,
        initialState: KarvaanTripAttributes.ContentState,
        userShowOnIslandEnabled: Bool,
        hiddenForToday: Bool,
        onPushToken: @escaping @Sendable (String) -> Void
    ) async {
        guard userShowOnIslandEnabled, !hiddenForToday else {
            await endAllActiveTrips(immediate: true)
            return
        }
        guard ActivityAuthorizationInfo().areActivitiesEnabled else {
            return
        }

        // End stale activities from other days/trips first
        await endActivitiesNotMatching(tripId: attributes.tripId)

        let staleDate = Date().addingTimeInterval(3600)
        let content = ActivityContent(state: initialState, staleDate: staleDate)

        do {
            let activity = try Activity<KarvaanTripAttributes>.request(
                attributes: attributes,
                content: content,
                pushType: .token
            )
            activeSessionStartedAt = Date()
            scheduleEightHourRenewal(attributes: attributes, state: initialState, onPushToken: onPushToken)

            Task {
                for await tokenData in activity.pushTokenUpdates {
                    let hexToken = tokenData.map { String(format: "%02x", $0) }.joined()
                    onPushToken(hexToken)
                }
            }
        } catch {
            // Fallback: ActivityKit denied or limit reached
        }
    }

    // Update running Live Activity (handles end-of-day 2-minute countdown auto-dismiss)
    public func updateRunningActivity(
        tripId: String,
        nextState: KarvaanTripAttributes.ContentState
    ) async {
        for activity in Activity<KarvaanTripAttributes>.activities where activity.attributes.tripId == tripId {
            var stateToApply = nextState
            if stateToApply.mode == .endOfDay && stateToApply.endOfDayAutoEndDate == nil {
                stateToApply.endOfDayAutoEndDate = Date().addingTimeInterval(120)
            }
            let content = ActivityContent(state: stateToApply, staleDate: Date().addingTimeInterval(3600))
            await activity.update(content)

            if stateToApply.mode == .endOfDay {
                let endDate = stateToApply.endOfDayAutoEndDate ?? Date().addingTimeInterval(120)
                await activity.end(content, dismissalPolicy: .after(endDate))
            }
        }
    }

    // Called at end of trip: ends Live Activity and fires one-time recap notification
    public func completeTripAndNotifyOnce(
        tripId: String,
        destinationName: String
    ) async {
        await endAllActiveTrips(immediate: true)

        let key = "karvaan_recap_notified_\(tripId)"
        guard !UserDefaults.standard.bool(forKey: key) else { return }
        UserDefaults.standard.set(true, forKey: key)

        let content = UNMutableNotificationContent()
        content.title = "\(destinationName) trip complete"
        content.body = "Trip complete, view your recap and passport stamps."
        content.sound = .default

        let request = UNNotificationRequest(
            identifier: "karvaan_trip_recap_\(tripId)",
            content: content,
            trigger: UNTimeIntervalNotificationTrigger(timeInterval: 2, repeats: false)
        )
        try? await UNUserNotificationCenter.current().add(request)
    }

    public func endAllActiveTrips(immediate: Bool) async {
        restartTimer?.invalidate()
        restartTimer = nil
        for activity in Activity<KarvaanTripAttributes>.activities {
            await activity.end(nil, dismissalPolicy: immediate ? .immediate : .default)
        }
    }

    private func endActivitiesNotMatching(tripId: String) async {
        for activity in Activity<KarvaanTripAttributes>.activities where activity.attributes.tripId != tripId {
            await activity.end(nil, dismissalPolicy: .immediate)
        }
    }

    private func scheduleEightHourRenewal(
        attributes: KarvaanTripAttributes,
        state: KarvaanTripAttributes.ContentState,
        onPushToken: @escaping @Sendable (String) -> Void
    ) {
        restartTimer?.invalidate()
        restartTimer = Timer.scheduledTimer(withTimeInterval: maxActiveHoursBeforeRestart, repeats: false) { [weak self] _ in
            guard let self else { return }
            Task {
                await self.endAllActiveTrips(immediate: true)
                await self.startOrRestartForToday(
                    attributes: attributes,
                    initialState: state,
                    userShowOnIslandEnabled: true,
                    hiddenForToday: false,
                    onPushToken: onPushToken
                )
            }
        }
    }
}
