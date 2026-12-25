import SwiftUI
#if canImport(MapLibre)
import MapLibre
#endif

// MARK: - MapLibre Native Static Map Snapshotter for Widgets & Live Activities
/// Generates and caches a lightweight static snapshot image (`UIImage`) using
/// MapLibre Native `MLNMapSnapshotter` because WidgetKit / ActivityKit extensions
/// cannot run live Metal/OpenGL interactive map views.
///
/// Style URL comes from Info.plist / config key `MAP_STYLE_URL` (e.g., MapTiler,
/// Protomaps, or self-hosted OpenMapTiles) so providers can be swapped with zero code edits.
public final class KarvaanMapSnapshotProvider {
    public static let shared = KarvaanMapSnapshotProvider()
    private let cacheDirectory: URL

    private init() {
        let base = FileManager.default.urls(for: .cachesDirectory, in: .userDomainMask)[0]
        cacheDirectory = base.appendingPathComponent("karvaan_map_snapshots", isDirectory: true)
        try? FileManager.default.createDirectory(at: cacheDirectory, withIntermediateDirectories: true)
    }

    public static func configuredStyleURL() -> URL? {
        if let raw = Bundle.main.object(forInfoDictionaryKey: "MAP_STYLE_URL") as? String,
           let url = URL(string: raw), !raw.isEmpty {
            return url
        }
        return nil
    }

    public func cachedSnapshotPath(for cacheKey: String) -> URL {
        let safeKey = cacheKey.replacingOccurrences(of: "[^a-zA-Z0-9_-]", with: "_", options: .regularExpression)
        return cacheDirectory.appendingPathComponent("\(safeKey).png")
    }

    public func loadCachedSnapshot(for cacheKey: String) -> UIImage? {
        let path = cachedSnapshotPath(for: cacheKey)
        guard let data = try? Data(contentsOf: path) else { return nil }
        return UIImage(data: data)
    }

    #if canImport(MapLibre)
    public func renderAndCacheSnapshot(
        cacheKey: String,
        latitude: Double,
        longitude: Double,
        size: CGSize = CGSize(width: 320, height: 150),
        zoomLevel: Double = 13.5,
        completion: @escaping (UIImage?) -> Void
    ) {
        if let cached = loadCachedSnapshot(for: cacheKey) {
            completion(cached)
            return
        }
        guard let styleURL = Self.configuredStyleURL() else {
            completion(nil)
            return
        }
        let camera = MLNMapCamera(
            lookingAtCenter: CLLocationCoordinate2D(latitude: latitude, longitude: longitude),
            altitude: 1400,
            pitch: 0,
            heading: 0
        )
        let options = MLNMapSnapshotOptions(styleURL: styleURL, camera: camera, size: size)
        options.zoomLevel = zoomLevel

        let snapshotter = MLNMapSnapshotter(options: options)
        snapshotter.start { [weak self] snapshot, _ in
            guard let image = snapshot?.image else {
                completion(nil)
                return
            }
            if let png = image.pngData(), let path = self?.cachedSnapshotPath(for: cacheKey) {
                try? png.write(to: path, options: .atomic)
            }
            completion(image)
        }
    }
    #endif
}

// MARK: - Continuous Island-to-Today-Card Hero Hand-off View
public struct TodayHeroHandoffView: View {
    @Environment(\.accessibilityReduceMotion) private var reduceMotion
    @Namespace private var heroNamespace

    @State private var isHandedOffToTodayCard = false
    @State private var blurRadius: CGFloat = 0
    @State private var showChildren = false

    public let destinationName: String
    public let stopTitle: String
    public let openingHours: String
    public let etaLabel: String
    public let accentColor: Color
    public let isLowPowerMode: Bool
    public let cachedSnapshotImage: UIImage?

    public init(
        destinationName: String,
        stopTitle: String,
        openingHours: String,
        etaLabel: String,
        accentColor: Color,
        isLowPowerMode: Bool,
        cachedSnapshotImage: UIImage? = nil
    ) {
        self.destinationName = destinationName
        self.stopTitle = stopTitle
        self.openingHours = openingHours
        self.etaLabel = etaLabel
        self.accentColor = accentColor
        self.isLowPowerMode = isLowPowerMode
        self.cachedSnapshotImage = cachedSnapshotImage
    }

    public var body: some View {
        ZStack(alignment: .top) {
            if isHandedOffToTodayCard {
                Color.black
                    .opacity(0.08)
                    .background(.ultraThinMaterial)
                    .blur(radius: blurRadius)
                    .ignoresSafeArea()
                    .transition(.opacity)
            }

            VStack(spacing: 16) {
                if !isHandedOffToTodayCard {
                    // Morph Source: Compact Island Pill
                    Button(action: triggerHeroHandoff) {
                        HStack(spacing: 10) {
                            Circle()
                                .fill(accentColor)
                                .frame(width: 9, height: 9)
                            Text(stopTitle)
                                .font(.caption.weight(.semibold))
                                .foregroundStyle(.white)
                            Text(etaLabel)
                                .font(.caption.weight(.bold))
                                .monospacedDigit()
                                .foregroundStyle(accentColor)
                        }
                        .padding(.horizontal, 16)
                        .frame(height: 40)
                        .background(Color.black, in: Capsule())
                        .matchedGeometryEffect(id: "karvaanTodayHero", in: heroNamespace)
                    }
                    .buttonStyle(KarvaanPressScaleButtonStyle())
                } else {
                    // Morph Target: Pinned In-App Today Card with MapLibre cached snapshot
                    VStack(alignment: .leading, spacing: 12) {
                        HStack {
                            Text("TODAY · \(destinationName.uppercased())")
                                .font(.caption.weight(.bold))
                                .foregroundStyle(accentColor)
                            Spacer()
                            Text(etaLabel)
                                .font(.subheadline.weight(.bold))
                                .monospacedDigit()
                        }

                        Text(stopTitle)
                            .font(.title3.weight(.bold))
                            .opacity(showChildren ? 1 : 0)
                            .animation(staggerAnimation(index: 0), value: showChildren)

                        Text(openingHours)
                            .font(.caption)
                            .foregroundStyle(.secondary)
                            .opacity(showChildren ? 1 : 0)
                            .animation(staggerAnimation(index: 1), value: showChildren)

                        if let mapImg = cachedSnapshotImage {
                            Image(uiImage: mapImg)
                                .resizable()
                                .scaledToFill()
                                .frame(height: 112)
                                .clipShape(RoundedRectangle(cornerRadius: 16, style: .continuous))
                                .overlay(alignment: .bottomTrailing) {
                                    Text("© OpenStreetMap contributors")
                                        .font(.system(size: 8))
                                        .padding(.horizontal, 6)
                                        .padding(.vertical, 2)
                                        .background(.ultraThinMaterial, in: Capsule())
                                        .padding(6)
                                }
                        }

                        HStack(spacing: 10) {
                            Label("Navigate", systemImage: "location.fill")
                                .frame(maxWidth: .infinity, minHeight: 44)
                                .background(Color.secondary.opacity(0.14), in: Capsule())
                            Label("Check in", systemImage: "checkmark")
                                .frame(maxWidth: .infinity, minHeight: 44)
                                .background(accentColor, in: Capsule())
                                .foregroundStyle(.white)
                        }
                        .font(.subheadline.weight(.semibold))
                        .opacity(showChildren ? 1 : 0)
                        .animation(staggerAnimation(index: 2), value: showChildren)
                    }
                    .padding(20)
                    .background(Color(.systemBackground), in: RoundedRectangle(cornerRadius: 24, style: .continuous))
                    .shadow(color: .black.opacity(0.1), radius: 20, y: 8)
                    .matchedGeometryEffect(id: "karvaanTodayHero", in: heroNamespace)
                    .padding(.horizontal, 16)
                }
            }
        }
    }

    private func triggerHeroHandoff() {
        if reduceMotion {
            withAnimation(.easeInOut(duration: 0.2)) {
                isHandedOffToTodayCard = true
                showChildren = true
            }
            return
        }
        withAnimation(.spring(response: 0.45, dampingFraction: 0.8)) {
            isHandedOffToTodayCard = true
        }
        withAnimation(.easeOut(duration: 0.3)) {
            blurRadius = 20
        }
        showChildren = true
    }

    private func staggerAnimation(index: Int) -> Animation {
        if reduceMotion {
            return .easeInOut(duration: 0.2)
        }
        return .spring(response: 0.45, dampingFraction: 0.8).delay(Double(index) * 0.04)
    }
}

public struct KarvaanPressScaleButtonStyle: ButtonStyle {
    public func makeBody(configuration: Configuration) -> some View {
        configuration.label
            .scaleEffect(configuration.isPressed ? 0.96 : 1.0)
            .animation(.spring(response: 0.25, dampingFraction: 0.8), value: configuration.isPressed)
    }
}
