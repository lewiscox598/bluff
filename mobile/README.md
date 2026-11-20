# Bluff on the phone (tasks P4-12 and P4-14)

An Expo SDK 58 app in TypeScript: sign in with the Bluff account in the system browser, accept the phone's notice (draft), then listen by microphone, with each note as a card. There is no purchase screen and there are no buy links (docs/STORE_PAYMENT_RULES.md).

- `src/` holds the logic, tested in Node with no phone: audio framing and resampling (`pcm.ts`, the extension's resampler ported), sign-in with PKCE (`pkce.ts`, `credentials.ts`, `sign-in.ts`), the notice (`consent.ts`), the connection (`connection.ts`) and the cards (`cards.ts`).
- `App.tsx` holds the screens.

Tests, with no phone, account or network:

```
cd ~/Desktop/bluff/mobile
npm test
npm run typecheck
```

The tests compare the audio with the extension's, byte for byte. They also run the phone's connection against the real API code over a socket with no Origin, and build the Android and iOS bundles locally to scan them for secrets.

Before it can run on a phone:

1. Run `infra/mobile-redirect.sh` in Cloud Shell (see infra/README.md). It adds `bluff://auth` to the sign-in registration.
2. Set `BLUFF_PHONE=on` on the API.
3. Make a development build. Live microphone audio uses expo-audio's native stream, so it needs a development build, not Expo Go. That needs an Apple or Google developer account, so it waits until those accounts exist.

Manual check, by Lewis, once a build exists (the builder never starts it): on each phone, muted, in a quiet room, play a recorded radio clip nearby, then sign in, accept the notice and press Start listening. Check that cards appear and that Stop stops them.

## iPhone capture (task P4-16, behind a flag, off)

iPhone capture uses ScreenCaptureKit on iOS 27 (DECISIONS.md), which needs Xcode 27. This Mac has Xcode 26.5, so for now there is:

- `native/ios/BluffCaptureCore/`: a Swift package with the resampler (src/pcm.ts ported, byte for byte), the API session, the App Group handoff and their XCTests, including a memory budget.
- `native/ios/ScreenCaptureKitDraft/`: the capture itself, drafted from Apple's docs, never compiled.
- `plugins/with-ios-capture.cjs`: with `BLUFF_IOS_CAPTURE=on` at prebuild, adds the `screen-capture` background mode and links the core pod. Off, it changes nothing.

Tests:

```
cd ~/Desktop/bluff/mobile/native/ios/BluffCaptureCore
xcodebuild test -scheme BluffCaptureCore -destination 'platform=iOS Simulator,name=iPhone 17 Pro'
```

`npm test` checks the prebuild output with the flag off and on. Lewis's device steps are in docs/PHONE_DEVICE_CHECKLIST.md.

## Android playback capture (task P4-15, behind a flag, off)

- `native/android/capture-core/`: the resampler (src/pcm.ts in Java, byte for byte), AudioRecord's bytes to mono and the API session, with JUnit tests. Until the Android SDK is in, `npm test` runs them on JDK 17 with `offline-junit/`, a stand-in for JUnit. Afterwards, run `./gradlew :bluff-capture-core:test`.
- `native/android/capture-service/`: the mediaProjection foreground service and OkHttp socket. Not yet compiled.
- `plugins/with-android-capture.cjs`: with `BLUFF_ANDROID_CAPTURE=on` at prebuild, adds FOREGROUND_SERVICE_MEDIA_PROJECTION, the service and the two Gradle projects. Off, it changes nothing.

Play's foreground service rules and the YouTube risk are in docs/PHONE_DEVICE_CHECKLIST.md and the P4-15 commit.
