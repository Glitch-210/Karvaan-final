import ActivityKit
import AppIntents
import Foundation
import MapKit
import WidgetKit

// MARK: - Shared App Group Store
public final class KarvaanAppGroupStore: @unchecked Sendable {
    public static let shared = KarvaanAppGroupStore()
    private let suiteName = "group.com.karvaan.shared"
    private let defaults: UserDefaults

    private init() {
        self.defaults = UserDefaults(suiteName: suiteName) ?? .standard
    }

    public struct QueuedAction: Codable, Sendable {
        public let id: String
        public let kind: String // "checkin" | "skip" | "dismiss_alert"
        public let tripId: String
        public let dayNumber: Int
        public let stopId: String
        public let timestampISO: String
    }

    public func enqueueAction(_ action: QueuedAction) {
        var existing = loadQueuedActions()
        existing.append(action)
        if let data = try? JSONEncoder().encode(existing) {
            defaults.set(data, forKey: "karvaan_pending_intent_actions")
        }
    }

    public func loadQueuedActions() -> [QueuedAction] {
        guard let data = defaults.data(forKey: "karvaan_pending_intent_actions"),
              let list = try? JSONDecoder().decode([QueuedAction].self, from: data) else {
            return []
        }
        return list
    }

    public func clearQueuedActions() {
        defaults.removeObject(forKey: "karvaan_pending_intent_actions")
    }

    public func saveHomeWidgetEntry(_ entry: KarvaanHomeWidgetEntry) {
        struct Payload: Codable {
            let activeDestination: String?
            let nextStopTitle: String?
            let nextStopMeta: String?
            let upcomingCountdownTitle: String
            let upcomingSubtitle: String
            let progressFraction: Double
            let accentTag: String
        }
        let payload = Payload(
            activeDestination: entry.activeDestination,
            nextStopTitle: entry.nextStopTitle,
            nextStopMeta: entry.nextStopMeta,
            upcomingCountdownTitle: entry.upcomingCountdownTitle,
            upcomingSubtitle: entry.upcomingSubtitle,
            progressFraction: entry.progressFraction,
            accentTag: entry.accentHex.rawValue
        )
        if let data = try? JSONEncoder().encode(payload) {
            defaults.set(data, forKey: "karvaan_home_widget_snapshot")
        }
        WidgetCenter.shared.reloadTimelines(ofKind: "KarvaanHomeScreenWidget")
    }

    public func loadHomeWidgetEntry() -> KarvaanHomeWidgetEntry? {
        struct Payload: Codable {
            let activeDestination: String?
            let nextStopTitle: String?
            let nextStopMeta: String?
            let upcomingCountdownTitle: String
            let upcomingSubtitle: String
            let progressFraction: Double
            let accentTag: String
        }
        guard let data = defaults.data(forKey: "karvaan_home_widget_snapshot"),
              let p = try? JSONDecoder().decode(Payload.self, from: data) else {
            return nil
        }
        return KarvaanHomeWidgetEntry(
            date: Date(),
            activeDestination: p.activeDestination,
            nextStopTitle: p.nextStopTitle,
            nextStopMeta: p.nextStopMeta,
            upcomingCountdownTitle: p.upcomingCountdownTitle,
            upcomingSubtitle: p.upcomingSubtitle,
            progressFraction: p.progressFraction,
            accentHex: KarvaanTopTag(rawValue: p.accentTag) ?? .adventure
        )
    }
}

// MARK: - App Intents for Dynamic Island & Lock Screen Actions
@available(iOS 17.0, *)
public struct NavigateToStopIntent: LiveActivityIntent {
    public static var title: LocalizedStringResource = "Navigate to Stop"
    public static var openAppWhenRun: Bool = false

    @Parameter(title: "Place Name") public var placeName: String
    @Parameter(title: "Destination Name") public var destinationName: String
    @Parameter(title: "Latitude") public var lat: Double?
    @Parameter(title: "Longitude") public var lng: Double?

    public init() {}
    public init(placeName: String, destinationName: String, lat: Double?, lng: Double?) {
        self.placeName = placeName
        self.destinationName = destinationName
        self.lat = lat
        self.lng = lng
    }

    public func perform() async throws -> some IntentResult {
        if let lat, let lng {
            let placemark = MKPlacemark(coordinate: CLLocationCoordinate2D(latitude: lat, longitude: lng))
            let item = MKMapItem(placemark: placemark)
            item.name = placeName
            item.openInMaps(launchOptions: [MKLaunchOptionsDirectionsModeKey: MKLaunchOptionsDirectionsModeDriving])
        }
        return .result()
    }
}

@available(iOS 17.0, *)
public struct CheckInStopIntent: LiveActivityIntent {
    public static var title: LocalizedStringResource = "Check in at Stop"
    public static var openAppWhenRun: Bool = true // Opens Karvaan stamp check-in overlay

    @Parameter(title: "Trip ID") public var tripId: String
    @Parameter(title: "Day Number") public var dayNumber: Int
    @Parameter(title: "Stop ID") public var stopId: String
    @Parameter(title: "Stop Name") public var stopName: String

    public init() {}
    public init(tripId: String, dayNumber: Int, stopId: String, stopName: String) {
        self.tripId = tripId
        self.dayNumber = dayNumber
        self.stopId = stopId
        self.stopName = stopName
    }

    public func perform() async throws -> some IntentResult {
        KarvaanAppGroupStore.shared.enqueueAction(
            .init(
                id: UUID().uuidString,
                kind: "checkin",
                tripId: tripId,
                dayNumber: dayNumber,
                stopId: stopId,
                timestampISO: ISO8601DateFormatter().string(from: Date())
            )
        )
        return .result()
    }
}

@available(iOS 17.0, *)
public struct SkipStopIntent: LiveActivityIntent {
    public static var title: LocalizedStringResource = "Skip Stop"
    public static var openAppWhenRun: Bool = false

    @Parameter(title: "Trip ID") public var tripId: String
    @Parameter(title: "Day Number") public var dayNumber: Int
    @Parameter(title: "Stop ID") public var stopId: String

    public init() {}
    public init(tripId: String, dayNumber: Int, stopId: String) {
        self.tripId = tripId
        self.dayNumber = dayNumber
        self.stopId = stopId
    }

    public func perform() async throws -> some IntentResult {
        KarvaanAppGroupStore.shared.enqueueAction(
            .init(
                id: UUID().uuidString,
                kind: "skip",
                tripId: tripId,
                dayNumber: dayNumber,
                stopId: stopId,
                timestampISO: ISO8601DateFormatter().string(from: Date())
            )
        )

        // Optimistically update running Live Activity state immediately (even offline)
        for activity in Activity<KarvaanTripAttributes>.activities where activity.attributes.tripId == tripId {
            var nextState = activity.content.state
            if let idx = nextState.dots.firstIndex(of: .next) {
                nextState.dots[idx] = .skipped
                if let upcomingIdx = nextState.dots.firstIndex(of: .upcoming) {
                    nextState.dots[upcomingIdx] = .next
                } else {
                    nextState.mode = .endOfDay
                    nextState.endOfDayAutoEndDate = Date().addingTimeInterval(120)
                }
            }
            await activity.update(ActivityContent(state: nextState, staleDate: Date().addingTimeInterval(1800)))
        }
        return .result()
    }
}

@available(iOS 17.0, *)
public struct SeeAlternativesIntent: LiveActivityIntent {
    public static var title: LocalizedStringResource = "See Alternatives"
    public static var openAppWhenRun: Bool = true // Deep-links into Karvaan rerouting flow

    @Parameter(title: "Trip ID") public var tripId: String
    @Parameter(title: "Stop ID") public var stopId: String

    public init() {}
    public init(tripId: String, stopId: String) {
        self.tripId = tripId
        self.stopId = stopId
    }

    public func perform() async throws -> some IntentResult {
        KarvaanAppGroupStore.shared.enqueueAction(
            .init(
                id: UUID().uuidString,
                kind: "reroute",
                tripId: tripId,
                dayNumber: 1,
                stopId: stopId,
                timestampISO: ISO8601DateFormatter().string(from: Date())
            )
        )
        return .result()
    }
}

@available(iOS 17.0, *)
public struct DismissAlertIntent: LiveActivityIntent {
    public static var title: LocalizedStringResource = "Dismiss Alert"
    public static var openAppWhenRun: Bool = false

    @Parameter(title: "Trip ID") public var tripId: String

    public init() {}
    public init(tripId: String) {
        self.tripId = tripId
    }

    public func perform() async throws -> some IntentResult {
        for activity in Activity<KarvaanTripAttributes>.activities where activity.attributes.tripId == tripId {
            var nextState = activity.content.state
            nextState.alert = nil
            nextState.mode = nextState.nextStop == nil ? .freeDay : .active
            await activity.update(ActivityContent(state: nextState, staleDate: Date().addingTimeInterval(1800)))
        }
        return .result()
    }
}

@available(iOS 17.0, *)
public struct FindNearbyIntent: LiveActivityIntent {
    public static var title: LocalizedStringResource = "Find Nearby Spots"
    public static var openAppWhenRun: Bool = true

    @Parameter(title: "Destination ID") public var destinationId: String

    public init() {}
    public init(destinationId: String) {
        self.destinationId = destinationId
    }

    public func perform() async throws -> some IntentResult {
        return .result()
    }
}
