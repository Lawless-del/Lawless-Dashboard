// electron-builder afterPack hook.
// Mac: there's no paid Apple Developer certificate, so the app isn't signed with one. Apple Silicon Macs still refuse
// to run an app with no signature at all ("is damaged"), so give it an ad-hoc signature (codesign "-") before the
// .dmg and .zip are made. Gatekeeper still warns the first time (see README), but the app runs.
const { execFileSync } = require('child_process');
const path = require('path');

exports.default = async function afterPack(context) {
  if (context.electronPlatformName !== 'darwin') return;
  const app = path.join(context.appOutDir, `${context.packager.appInfo.productFilename}.app`);
  execFileSync('codesign', ['--force', '--deep', '--sign', '-', app], { stdio: 'inherit' });
  execFileSync('codesign', ['--verify', '--deep', '--strict', app], { stdio: 'inherit' });
};
