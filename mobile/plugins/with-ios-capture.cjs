// The iPhone capture flag (task P4-16), off unless prebuild runs with BLUFF_IOS_CAPTURE=on. Off, it changes
// nothing at all. On, it makes exactly two changes:
// - UIBackgroundModes gains "screen-capture", which ScreenCaptureKit on iOS 27 reportedly needs to keep
//   capturing while another app is in front (native/ios/ScreenCaptureKitDraft);
// - the Podfile links BluffCaptureCore (native/ios/BluffCaptureCore), the tested resampler, session and handoff.
// No usage description, entitlement, App Group or extension target is added: ScreenCaptureKit captures in the
// app's own process, and its system picker is the consent. test/ios-capture.test.ts checks the prebuild output.
const { withInfoPlist, withPodfile } = require('expo/config-plugins');

const POD_LINE = "  pod 'BluffCaptureCore', :path => '../native/ios/BluffCaptureCore'";
const isOn = (env = process.env) => env.BLUFF_IOS_CAPTURE === 'on';

function withIosCapture(config) {
  if (!isOn()) return config;
  config = withInfoPlist(config, (c) => {
    const modes = new Set(c.modResults.UIBackgroundModes || []);
    modes.add('screen-capture');
    c.modResults.UIBackgroundModes = [...modes];
    return c;
  });
  return withPodfile(config, (c) => {
    if (!c.modResults.contents.includes(POD_LINE)) {
      c.modResults.contents = c.modResults.contents.replace(/^(\s*use_expo_modules!.*)$/m, `$1\n${POD_LINE}`);
      if (!c.modResults.contents.includes(POD_LINE)) throw new Error('with-ios-capture: no use_expo_modules! line in the Podfile');
    }
    return c;
  });
}

module.exports = withIosCapture;
module.exports.isOn = isOn;
module.exports.POD_LINE = POD_LINE;
