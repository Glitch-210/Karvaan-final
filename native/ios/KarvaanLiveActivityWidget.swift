import ActivityKit
import AppIntents
import SwiftUI
import WidgetKit

// MARK: - Live Activity Widget (Dynamic Island + Lock Screen Fallback)
@available(iOS 16.2, *)
public struct KarvaanLiveActivityWidget: Widget {
    public init() {}

    public var body: some WidgetConfiguration {
        ActivityConfiguration(for: KarvaanTripAttributes.self) { context in
            // Lock-Screen Banner (also the primary fallback for non-Dynamic-Island iPhones)
            KarvaanLockScreenBannerView(
                attributes: context.attributes,
                state: context.state
            )
            .activityBackgroundTint(backgroundTint(for: context.state))
            .activitySystemActionForegroundColor(.white)
            .widgetURL(deepLinkURL(for: context))
        } dynamicIsland: { context in
            let accent = context.state.mode == .alert
                ? Color.amberAlert
                : context.state.topTag.accentColor

            return DynamicIsland {
                // EXPANDED LEADING
                DynamicIslandExpandedRegion(.leading) {
                    HStack(spacing: 6) {
                        Circle()
                            .fill(accent)
                            .frame(width: 9, height: 9)
                        Text("Day \(context.state.dayNumber)/\(context.state.totalDays)")
                            .font(.caption.weight(.semibold))
                            .monospacedDigit()
                            .foregroundStyle(.white.opacity(0.85))
                    }
                }

                // EXPANDED TRAILING
                DynamicIslandExpandedRegion(.trailing) {
                    HStack(spacing: 6) {
                        if context.state.isOffline {
                            Label("Offline", systemImage: "wifi.slash")
                                .font(.caption2.weight(.bold))
                                .foregroundStyle(.amber)
                        }
                        Text(context.state.weatherLabel)
                            .font(.caption.weight(.medium))
                            .monospacedDigit()
                            .foregroundStyle(.white.opacity(0.75))
                    }
                }

                // EXPANDED CENTER
                DynamicIslandExpandedRegion(.center) {
                    ExpandedCenterContent(
                        attributes: context.attributes,
                        state: context.state,
                        accent: accent
                    )
                }

                // EXPANDED BOTTOM (Actions >= 44pt tap targets + Timeline Dots + Tip)
                DynamicIslandExpandedRegion(.bottom) {
                    ExpandedBottomContent(
                        attributes: context.attributes,
                        state: context.state,
                        accent: accent
                    )
                }
            } compactLeading: {
                HStack(spacing: 5) {
                    Circle()
                        .fill(accent)
                        .frame(width: 8, height: 8)
                    Text(compactLeadingText(for: context))
                        .font(.caption2.weight(.semibold))
                        .lineLimit(1)
                }
                .accessibilityLabel(context.state.voiceOverSummary)
            } compactTrailing: {
                Text(compactTrailingText(for: context))
                    .font(.caption2.weight(.bold))
                    .monospacedDigit()
                    .foregroundStyle(accent)
                    .contentTransition(.numericText())
            } minimal: {
                ZStack {
                    Circle()
                        .strokeBorder(accent.opacity(0.45), lineWidth: 2)
                    Circle()
                        .fill(accent)
                        .frame(width: 10, height: 10)
                }
                .accessibilityLabel(context.state.voiceOverSummary)
            }
            .widgetURL(deepLinkURL(for: context))
            .keylineTint(accent)
        }
    }

    private func compactLeadingText(for context: ActivityViewContext<KarvaanTripAttributes>) -> String {
        switch context.state.mode {
        case .alert:
            return context.state.alert?.stopId.isEmpty == false ? "Closed" : "Alert"
        case .endOfDay:
            return "Day Done"
        case .freeDay:
            return context.attributes.destinationName
        case .arrival:
            return context.state.nextStop?.name ?? "Arrived"
        case .active:
            return context.state.nextStop?.name ?? context.attributes.destinationName
        }
    }

    private func compactTrailingText(for context: ActivityViewContext<KarvaanTripAttributes>) -> String {
        if context.state.isOffline { return "Offline" }
        switch context.state.mode {
        case .alert: return "Reroute"
        case .endOfDay: return "\(context.state.completedCount)/\(context.state.totalStopsCount)"
        case .freeDay: return "Free"
        case .arrival: return "Check in"
        case .active:
            if context.state.locationEnabled, let eta = context.state.nextStop?.etaMinutes {
                return "\(eta)m"
            }
            return context.state.nextStop?.time ?? "D\(context.state.dayNumber)"
        }
    }

    private func backgroundTint(for state: KarvaanTripAttributes.ContentState) -> Color {
        if state.mode == .alert { return Color(red: 0.17, green: 0.11, blue: 0.03) }
        switch state.theme {
        case .morning: return Color(red: 0.12, green: 0.09, blue: 0.07)
        case .day: return Color(red: 0.08, green: 0.08, blue: 0.09)
        case .night: return Color(red: 0.06, green: 0.07, blue: 0.14)
        }
    }

    private func deepLinkURL(for context: ActivityViewContext<KarvaanTripAttributes>) -> URL {
        var components = URLComponents()
        components.scheme = "karvaan"
        components.host = "today"
        components.queryItems = [
            URLQueryItem(name: "tripId", value: context.attributes.tripId),
            URLQueryItem(name: "handoff", value: "island")
        ]
        return components.url ?? URL(string: "karvaan://today")!
    }
}

// MARK: - Expanded Subviews
@available(iOS 17.0, *)
private struct ExpandedCenterContent: View {
    let attributes: KarvaanTripAttributes
    let state: KarvaanTripAttributes.ContentState
    let accent: Color

    var body: some View {
        VStack(alignment: .leading, spacing: 4) {
            if state.mode == .alert, let alert = state.alert {
                Text(alert.message)
                    .font(.headline.weight(.bold))
                    .foregroundStyle(.white)
                    .lineLimit(2)
            } else if state.mode == .endOfDay {
                Text("Day complete · \(state.completedCount) of \(state.totalStopsCount) stops")
                    .font(.headline.weight(.bold))
                    .foregroundStyle(.white)
            } else if state.mode == .freeDay {
                Text("Free day in \(attributes.destinationName)")
                    .font(.headline.weight(.bold))
                    .foregroundStyle(.white)
            } else if let stop = state.nextStop {
                if state.mode == .arrival {
                    Text("You're here. Check in?")
                        .font(.caption.weight(.bold))
                        .foregroundStyle(accent)
                }
                HStack(spacing: 6) {
                    Text(stop.name)
                        .font(.headline.weight(.bold))
                        .foregroundStyle(.white)
                        .lineLimit(1)
                    if stop.simultaneousMoreCount > 0 {
                        Text("+\(stop.simultaneousMoreCount) more")
                            .font(.caption2.weight(.bold))
                            .padding(.horizontal, 6)
                            .padding(.vertical, 2)
                            .background(.white.opacity(0.14), in: Capsule())
                    }
                    Spacer()
                    if state.locationEnabled, let eta = stop.etaMinutes {
                        Text("\(eta) min")
                            .font(.subheadline.weight(.bold))
                            .monospacedDigit()
                            .contentTransition(.numericText())
                    }
                }
                Text("\(stop.time) · \(stop.openingHours)")
                    .font(.caption)
                    .monospacedDigit()
                    .foregroundStyle(.white.opacity(0.72))
                    .lineLimit(1)
            }
        }
    }
}

@available(iOS 17.0, *)
private struct ExpandedBottomContent: View {
    let attributes: KarvaanTripAttributes
    let state: KarvaanTripAttributes.ContentState
    let accent: Color

    var body: some View {
        VStack(alignment: .leading, spacing: 8) {
            // Mini-timeline dots
            if !state.dots.isEmpty && state.mode != .alert {
                HStack(spacing: 6) {
                    ForEach(Array(state.dots.enumerated()), id: \.offset) { _, dot in
                        TimelineDotView(dotState: dot, accent: accent)
                    }
                    Spacer()
                    if state.runningLate, let stop = state.nextStop {
                        Link(destination: URL(string: "karvaan://reroute?tripId=\(attributes.tripId)&stopId=\(stop.id)")!) {
                            Text("Running late?")
                                .font(.caption2.weight(.bold))
                                .foregroundStyle(.amber)
                        }
                    }
                }
            }

            // Tribe Tip (one concise tip)
            if state.mode != .alert && state.mode != .endOfDay {
                Text(state.tribeTip)
                    .font(.caption2)
                    .foregroundStyle(.white.opacity(0.78))
                    .lineLimit(2)
            }

            // Action Row (>= 44pt height via button frame)
            if state.mode == .alert, let alert = state.alert {
                HStack(spacing: 8) {
                    Button(intent: SeeAlternativesIntent(tripId: attributes.tripId, stopId: alert.stopId)) {
                        Label("See alternatives", systemImage: "arrow.triangle.2.circlepath")
                            .font(.caption.weight(.bold))
                            .frame(maxWidth: .infinity, minHeight: 44)
                            .background(Color.amberAlert, in: Capsule())
                            .foregroundStyle(.black)
                    }
                    .buttonStyle(.plain)

                    Button(intent: DismissAlertIntent(tripId: attributes.tripId)) {
                        Text("Dismiss")
                            .font(.caption.weight(.semibold))
                            .frame(minWidth: 84, minHeight: 44)
                            .background(.white.opacity(0.14), in: Capsule())
                            .foregroundStyle(.white)
                    }
                    .buttonStyle(.plain)
                }
            } else if state.mode == .freeDay {
                Button(intent: FindNearbyIntent(destinationId: attributes.destinationId)) {
                    Label("Find nearby", systemImage: "safari")
                        .font(.caption.weight(.bold))
                        .frame(maxWidth: .infinity, minHeight: 44)
                        .background(accent, in: Capsule())
                        .foregroundStyle(.white)
                }
                .buttonStyle(.plain)
            } else if state.mode == .endOfDay {
                if let endDate = state.endOfDayAutoEndDate {
                    HStack {
                        Text("Closing automatically in")
                            .font(.caption2)
                            .foregroundStyle(.white.opacity(0.7))
                        Text(timerInterval: Date()...endDate, countsDown: true)
                            .font(.caption2.weight(.bold))
                            .monospacedDigit()
                    }
                }
            } else if let stop = state.nextStop {
                HStack(spacing: 8) {
                    Button(intent: NavigateToStopIntent(
                        placeName: stop.name,
                        destinationName: attributes.destinationName,
                        lat: stop.lat,
                        lng: stop.lng
                    )) {
                        Label("Navigate", systemImage: "location.fill")
                            .font(.caption.weight(.semibold))
                            .frame(maxWidth: .infinity, minHeight: 44)
                            .background(.white.opacity(0.14), in: Capsule())
                            .foregroundStyle(.white)
                    }
                    .buttonStyle(.plain)

                    Button(intent: CheckInStopIntent(
                        tripId: attributes.tripId,
                        dayNumber: state.dayNumber,
                        stopId: stop.id,
                        stopName: stop.name
                    )) {
                        Label("Check in", systemImage: "checkmark")
                            .font(.caption.weight(.bold))
                            .frame(maxWidth: .infinity, minHeight: 44)
                            .background(accent, in: Capsule())
                            .foregroundStyle(.white)
                    }
                    .buttonStyle(.plain)

                    Button(intent: SkipStopIntent(
                        tripId: attributes.tripId,
                        dayNumber: state.dayNumber,
                        stopId: stop.id
                    )) {
                        Label("Skip", systemImage: "forward.fill")
                            .font(.caption.weight(.semibold))
                            .frame(minWidth: 72, minHeight: 44)
                            .background(.white.opacity(0.10), in: Capsule())
                            .foregroundStyle(.white.opacity(0.85))
                    }
                    .buttonStyle(.plain)
                }
            }
        }
    }
}

private struct TimelineDotView: View {
    let dotState: KarvaanTimelineDotState
    let accent: Color

    var body: some View {
        switch dotState {
        case .done:
            Circle().fill(accent).frame(width: 8, height: 8)
        case .next:
            Circle()
                .fill(accent)
                .overlay(Circle().stroke(.white, lineWidth: 1.5))
                .frame(width: 10, height: 10)
        case .upcoming:
            Circle()
                .stroke(.white.opacity(0.45), lineWidth: 1.5)
                .frame(width: 8, height: 8)
        case .skipped:
            Circle()
                .stroke(style: StrokeStyle(lineWidth: 1.5, dash: [2, 2]))
                .foregroundStyle(.white.opacity(0.5))
                .frame(width: 8, height: 8)
        }
    }
}

// MARK: - Lock-Screen Live Activity Banner (Also Non-DI iPhone Fallback)
@available(iOS 17.0, *)
private struct KarvaanLockScreenBannerView: View {
    let attributes: KarvaanTripAttributes
    let state: KarvaanTripAttributes.ContentState

    var body: some View {
        let accent = state.mode == .alert ? Color.amberAlert : state.topTag.accentColor
        VStack(alignment: .leading, spacing: 10) {
            HStack {
                HStack(spacing: 6) {
                    Circle().fill(accent).frame(width: 8, height: 8)
                    Text("Karvaan · Day \(state.dayNumber)/\(state.totalDays) · \(attributes.destinationName)")
                        .font(.caption.weight(.semibold))
                        .foregroundStyle(.white.opacity(0.8))
                }
                Spacer()
                Text(state.weatherLabel)
                    .font(.caption)
                    .monospacedDigit()
                    .foregroundStyle(.white.opacity(0.75))
            }

            ExpandedCenterContent(attributes: attributes, state: state, accent: accent)
            ExpandedBottomContent(attributes: attributes, state: state, accent: accent)
        }
        .padding(16)
        .accessibilityElement(children: .contain)
        .accessibilityLabel(state.voiceOverSummary)
    }
}

// MARK: - Home-Screen Backup Widgets (Small & Medium, Neutral Countdown Before Trip)
public struct KarvaanHomeWidgetEntry: TimelineEntry {
    public let date: Date
    public let activeDestination: String?
    public let nextStopTitle: String?
    public let nextStopMeta: String?
    public let upcomingCountdownTitle: String // e.g. "Bali in 12 days" or "Plan a trip"
    public let upcomingSubtitle: String
    public let progressFraction: Double
    public let accentHex: KarvaanTopTag
}

public struct KarvaanHomeWidgetProvider: TimelineProvider {
    public init() {}

    public func placeholder(in context: Context) -> KarvaanHomeWidgetEntry {
        KarvaanHomeWidgetEntry(
            date: Date(),
            activeDestination: nil,
            nextStopTitle: nil,
            nextStopMeta: nil,
            upcomingCountdownTitle: "Hampi in 12 days",
            upcomingSubtitle: "5-day Balanced route ready",
            progressFraction: 0,
            accentHex: .adventure
        )
    }

    public func getSnapshot(in context: Context, completion: @escaping (KarvaanHomeWidgetEntry) -> Void) {
        completion(loadFromSharedContainer() ?? placeholder(in: context))
    }

    public func getTimeline(in context: Context, completion: @escaping (Timeline<KarvaanHomeWidgetEntry>) -> Void) {
        let entry = loadFromSharedContainer() ?? placeholder(in: context)
        let nextRefresh = Calendar.current.date(byAdding: .minute, value: 30, to: Date()) ?? Date().addingTimeInterval(1800)
        completion(Timeline(entries: [entry], policy: .after(nextRefresh)))
    }

    private func loadFromSharedContainer() -> KarvaanHomeWidgetEntry? {
        KarvaanAppGroupStore.shared.loadHomeWidgetEntry()
    }
}

public struct KarvaanHomeScreenWidget: Widget {
    public let kind = "KarvaanHomeScreenWidget"
    public init() {}

    public var body: some WidgetConfiguration {
        StaticConfiguration(kind: kind, provider: KarvaanHomeWidgetProvider()) { entry in
            KarvaanHomeWidgetView(entry: entry)
                .containerBackground(.fill.tertiary, for: .widget)
        }
        .configurationDisplayName("Karvaan Today & Countdown")
        .description("Shows your next itinerary stop during a trip, or a calm trip countdown beforehand.")
        .supportedFamilies([.systemSmall, .systemMedium])
    }
}

private struct KarvaanHomeWidgetView: View {
    @Environment(\.widgetFamily) private var family
    let entry: KarvaanHomeWidgetEntry

    var body: some View {
        VStack(alignment: .leading, spacing: 8) {
            HStack {
                Circle()
                    .fill(entry.accentHex.accentColor)
                    .frame(width: 10, height: 10)
                Text(entry.activeDestination ?? "Karvaan")
                    .font(.caption.weight(.bold))
                    .foregroundStyle(.secondary)
                Spacer()
            }

            Spacer()

            if let stopTitle = entry.nextStopTitle {
                Text(stopTitle)
                    .font(family == .systemSmall ? .subheadline.bold() : .headline.bold())
                    .lineLimit(2)
                if let meta = entry.nextStopMeta {
                    Text(meta)
                        .font(.caption)
                        .foregroundStyle(.secondary)
                        .lineLimit(1)
                }
                if family == .systemMedium {
                    ProgressView(value: entry.progressFraction)
                        .tint(entry.accentHex.accentColor)
                }
            } else {
                Text(entry.upcomingCountdownTitle)
                    .font(family == .systemSmall ? .headline.bold() : .title3.bold())
                    .lineLimit(2)
                Text(entry.upcomingSubtitle)
                    .font(.caption)
                    .foregroundStyle(.secondary)
                    .lineLimit(2)
            }
        }
        .padding(14)
    }
}

private extension Color {
    static let amberAlert = Color(red: 0.961, green: 0.620, blue: 0.043) // #F59E0B
    static let amber = Color(red: 0.988, green: 0.827, blue: 0.302)
}
