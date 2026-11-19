// swift-tools-version: 6.0
// The iPhone capture's core (task P4-16): conversion to the API's 16 kHz PCM16, 100 ms frames, the socket
// session and the App Group handoff. It has no capture API in it, so it builds with the installed iOS 26.5 SDK;
// the ScreenCaptureKit adapter (../ScreenCaptureKitDraft) needs the iOS 27 SDK. Tests, on the simulator:
//   xcodebuild test -scheme BluffCaptureCore -destination 'platform=iOS Simulator,name=iPhone 17 Pro'
import PackageDescription

let package = Package(
    name: "BluffCaptureCore",
    platforms: [.iOS(.v16), .macOS(.v13)],
    products: [.library(name: "BluffCaptureCore", targets: ["BluffCaptureCore"])],
    targets: [
        .target(name: "BluffCaptureCore", swiftSettings: [.swiftLanguageMode(.v5)]),
        .testTarget(name: "BluffCaptureCoreTests", dependencies: ["BluffCaptureCore"], resources: [.copy("Fixtures")],
                    swiftSettings: [.swiftLanguageMode(.v5)]),
    ]
)
