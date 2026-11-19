# The iPhone capture's core (task P4-16), linked into the app only when the capture flag is on at prebuild
# (plugins/with-ios-capture.cjs). The same sources as Package.swift; no capture API, so it builds with iOS 26.5.
Pod::Spec.new do |s|
  s.name         = 'BluffCaptureCore'
  s.version      = '0.1.0'
  s.summary      = 'Bluff capture core: 16 kHz PCM16 frames, the API session and the App Group handoff.'
  s.homepage     = 'https://bluff-site-3e5ed6.azurewebsites.net'
  s.license      = { :type => 'Proprietary' }
  s.author       = 'Lewis Cox'
  s.source       = { :path => '.' }
  s.platform     = :ios, '16.0'
  s.swift_version = '5.0'
  s.source_files = 'Sources/BluffCaptureCore/**/*.swift'
  s.frameworks   = 'CoreMedia', 'AudioToolbox'
end
