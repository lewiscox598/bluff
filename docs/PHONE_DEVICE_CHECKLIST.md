# Phone capture: device checklist for Lewis (tasks P4-15 and P4-16)

This is for Lewis, on his own phones. Every step is a copyable block. Nothing here is on by default: both captures are behind flags that are off in the normal build.

## iPhone (P4-16)

### Where it stands (19 November 2026)

- iPhone capture uses ScreenCaptureKit, which needs **iOS 27 on the phone and Xcode 27 on the Mac** (DECISIONS.md, P4-16).
- This Mac has Xcode 26.5, so tonight's build is the part that does not depend on Apple's capture API. It covers:
  - conversion to the API's 16 kHz audio;
  - 100 ms frames;
  - the connection;
  - clearing;
  - the memory budget.
- All of that is tested on the iPhone 17 Pro simulator. The capture itself is drafted (`mobile/native/ios/ScreenCaptureKitDraft/`) but has never compiled. So **iPhone capture cannot be tried on the phone until Xcode 27 is installed** and the builder has compiled the draft.

### Step 1: check your iPhone's iOS version

On the iPhone, open **Settings, General, About** and read **iOS Version**.

- 27.0 or later: ScreenCaptureKit is available. Go on to step 2.
- 26.x: update the phone first (**Settings, General, Software Update**), or iPhone capture can't run on it.

Tell bluff-d3 the version number.

### Step 2: sizes and a disk plan for Xcode 27

Sizes, from Apple's App Store listing (read 19 November 2026) and this Mac:

| Item | Size | Notes |
|---|---|---|
| Xcode 27.2 from the Mac App Store | 3.12 GB download | **Needs macOS 26.6 or later. This Mac is on macOS 26.5**, so macOS updates first. |
| Xcode 26.5 as installed now | 4.8 GB | Replaced by 27.2 in an App Store update. |
| iOS 27 simulator runtime | not published by Apple; the installed iOS 26.5 runtime is 7.9 GB, so expect about 8 GB | **Not needed for testing on the phone.** Skip it. |
| macOS 26.6 update | Apple shows the size in Software Update | Do this first. |

Apple publishes no figure for the extra temporary space an App Store update of Xcode needs. Updates download the new version, then unpack it while the old one is still installed. Developer forum reports put the need at two or more times the download, and Xcode unpacks to several times its download size. Plan for about **20 GB free before you start**.

The Mac has about 12 GB free tonight. To make room:

1. Remove the iOS 26.5 simulator runtime. This frees 7.9 GB; the builder can reinstall it later if needed. Run in Terminal:

   ```
   xcrun simctl runtime list
   ```

   Then delete it, copying the ID that list shows for "iOS 26.5" (tonight it was `0A8F75FE-A69E-4803-9372-7383CDD12AC9`):

   ```
   xcrun simctl runtime delete 0A8F75FE-A69E-4803-9372-7383CDD12AC9
   ```

2. Check the free space:

   ```
   df -h ~
   ```

3. Update macOS: open **System Settings, General, Software Update**, and install macOS 26.6 or later.

4. Open the **App Store**, search for **Xcode** and press **Update**. Leave the Mac on mains power.

5. When it finishes, open Xcode once and accept what it asks to install. When it offers simulator runtimes, choose **iOS only** or skip them.

6. Tell bluff-d3 "Xcode 27 is in". The builder then compiles the ScreenCaptureKit capture and makes the test build.

### Step 3: build onto your iPhone with your free Apple ID (after step 2 and the builder's build)

The builder will give the exact folder. These are the steps:

1. Plug the iPhone into the Mac with a cable. Unlock it and tap **Trust**.
2. On the iPhone, turn on **Settings, Privacy & Security, Developer Mode**, then restart it when asked.
3. In Xcode, open the workspace the builder names, for example:

   ```
   open ~/Desktop/bluff/mobile/ios/Bluff.xcworkspace
   ```

4. In Xcode, open **Settings, Accounts**, press **+** and add your Apple ID.
5. Select the **Bluff** target, then **Signing & Capabilities**. Set **Team** to your name ("Personal Team").
   - If Xcode says the bundle identifier is taken, change `com.lewiscox.bluff` to something only you would use, such as `com.lewiscox.bluff.test`.
   - Background modes, including Screen Capture, should be allowed on a free team. Apple does not say so in writing. **If Xcode refuses a capability on a Personal Team, note its exact words for bluff-d3.**
6. At the top of Xcode, choose your iPhone, then press **Run** (the triangle).
7. The first time, the iPhone refuses to open the app. Open **Settings, General, VPN & Device Management**, tap your Apple ID and tap **Trust**.
8. Free-team builds stop opening after 7 days. Run it again from Xcode to renew.

### Step 4: the capture checks (once the build has capture in it)

Do these with the phone **on silent and the volume down**. Use a video you don't mind Bluff hearing. Sign in and accept the notice first.

| # | Check | What should happen |
|---|---|---|
| 1 | Press **Start capture** in Bluff and choose to share the screen in Apple's picker. | The system's recording indicator shows, and Bluff says it is listening. |
| 2 | Open **YouTube**, play a talk or debate for 2 minutes, then go back to Bluff. | Notes appear for any weak steps. **If YouTube's sound is not captured (no notes, or the status says no audio), write that down: it is the main thing this checks.** |
| 3 | During capture, have someone **call you**. Answer, talk briefly, hang up. | Capture stops or pauses, and the call's audio is not captured. Note which. Bluff must not keep capturing the call. |
| 4 | During capture, **lock the screen** for 30 seconds, then unlock. | Note whether capture stopped. It probably does. |
| 5 | Capture for **15 minutes** with the screen on. Note the battery percentage before and after. | Expect a few percent. Note the figures. |
| 6 | **End the capture**, once from the system's indicator or Control Centre and once with Bluff's **Stop**. | Both stop it. The indicator goes away, and Bluff says it stopped. |
| 7 | After ending, open Bluff again. | No leftover "listening" state. Notes from that session can be seen, then are gone after the next start. |

Send bluff-d3 the results, one line per check number.

## Android (P4-15)

Added with task P4-15, below.
