import ActivityKit
import Foundation
import SwiftUI

// MARK: - Top-Tag Color Tokens
public enum KarvaanTopTag: String, Codable, Hashable, Sendable {
    case foodie = "Foodie"
    case nature = "Nature"
    case culture = "Culture"
    case adventure = "Adventure"
    case nightlife = "Nightlife"

    public var accentColor: Color {
        switch self {
        case .foodie: return Color(red: 0.863, green: 0.149, blue: 0.149)      // #DC2626
        case .nature: return Color(red: 0.086, green: 0.639, blue: 0.290)      // #16A34A
        case .culture: return Color(red: 0.145, green: 0.388, blue: 0.922)     // #2563EB
        case .adventure: return Color(red: 0.918, green: 0.345, blue: 0.047)   // #EA580C
        case .nightlife: return Color(red: 0.576, green: 0.200, blue: 0.918)   // #9333EA
        }
    }
}

public enum KarvaanIslandMode: String, Codable, Hashable, Sendable {
    case active
    case arrival
    case alert
    case endOfDay = "end_of_day"
    case freeDay = "free_day"
}

public enum KarvaanDayTheme: String, Codable, Hashable, Sendable {
    case morning
    case day
    case night
}

public enum KarvaanTimelineDotState: String, Codable, Hashable, Sendable {
    case done = "d"
    case next = "n"
    case upcoming = "u"
    case skipped = "s"
}

// MARK: - ActivityAttributes & ContentState (< 4KB APNs Budget)
public struct KarvaanTripAttributes: ActivityAttributes {
    public struct ContentState: Codable, Hashable, Sendable {
        public struct StopSnapshot: Codable, Hashable, Sendable {
            public var id: String
            public var name: String
            public var time: String
            public var openingHours: String
            public var distanceMeters: Int?
            public var etaMinutes: Int?
            public var simultaneousMoreCount: Int
            public var lat: Double?
            public var lng: Double?
        }

        public struct AlertSnapshot: Codable, Hashable, Sendable {
            public var type: String       // "closed" | "weather" | "delay"
            public var stopId: String
            public var message: String
        }

        public var dayNumber: Int
        public var totalDays: Int
        public var mode: KarvaanIslandMode
        public var theme: KarvaanDayTheme
        public var topTag: KarvaanTopTag
        public var nextStop: StopSnapshot?
        public var dots: [KarvaanTimelineDotState]
        public var completedCount: Int
        public var totalStopsCount: Int
        public var weatherLabel: String
        public var tribeTip: String
        public var runningLate: Bool
        public var alert: AlertSnapshot?
        public var isOffline: Bool
        public var lowPowerMode: Bool
        public var locationEnabled: Bool
        public var endOfDayAutoEndDate: Date?

        public var voiceOverSummary: String {
            if mode == .alert, let alert {
                return "Alert for \(destinationSafeName): \(alert.message). Actions: See alternatives or Dismiss."
            }
            if mode == .arrival, let stop = nextStop {
                return "Arrived at \(stop.name). Check in now to collect your Karvaan passport stamp."
            }
            if mode == .endOfDay {
                return "Day \(dayNumber) complete. \(completedCount) of \(totalStopsCount) stops visited."
            }
            if mode == .freeDay {
                return "Free day. No fixed itinerary stops scheduled today."
            }
            if let stop = nextStop {
                let etaPart = (locationEnabled && stop.etaMinutes != nil) ? ", \(stop.etaMinutes!) minutes away" : ""
                return "Next stop: \(stop.name) at \(stop.time)\(etaPart). \(stop.openingHours). \(completedCount) of \(totalStopsCount) stops done."
            }
            return "Active trip Day \(dayNumber) of \(totalDays)."
        }

        private var destinationSafeName: String {
            "Day \(dayNumber)"
        }
    }

    // Static per-trip attributes set when Activity starts
    public var tripId: String
    public var tripTitle: String
    public var destinationId: String
    public var destinationName: String
    public var destinationTimeZoneId: String
    public var startDateISO: String
    public var endDateISO: String
}
