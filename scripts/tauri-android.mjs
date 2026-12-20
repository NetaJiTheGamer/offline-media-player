import { spawn } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const args = process.argv.slice(2);
if (args.length === 0) {
  console.error("Usage: node scripts/tauri-android.mjs <dev|build> [flags...]");
  process.exit(1);
}

const cwd = process.cwd();

function syncAndroidAssets() {
  const genAndroidDir = path.join(cwd, "src-tauri", "gen", "android");
  if (!fs.existsSync(genAndroidDir)) return;

  // 1. Sync VMP Viper app icons into generated Android res/
  const iconsSrc = path.join(cwd, "src-tauri", "icons", "android");
  const resDst = path.join(genAndroidDir, "app", "src", "main", "res");
  if (fs.existsSync(iconsSrc) && fs.existsSync(resDst)) {
    fs.cpSync(iconsSrc, resDst, { recursive: true, force: true });
  }

  // 2. Ensure short Android launcher name = VMP
  const stringsXml = path.join(resDst, "values", "strings.xml");
  if (fs.existsSync(stringsXml)) {
    fs.writeFileSync(
      stringsXml,
      `<resources>\n    <string name="app_name">VMP</string>\n    <string name="main_activity_title">VMP</string>\n</resources>\n`,
      "utf8"
    );
  }

  // 3. Ensure AndroidManifest.xml declares runtime media permissions & legacy external storage
  const manifestPath = path.join(genAndroidDir, "app", "src", "main", "AndroidManifest.xml");
  if (fs.existsSync(manifestPath)) {
    let txt = fs.readFileSync(manifestPath, "utf8");
    const perms = [
      '<uses-permission android:name="android.permission.READ_MEDIA_VIDEO" />',
      '<uses-permission android:name="android.permission.READ_MEDIA_AUDIO" />',
      '<uses-permission android:name="android.permission.READ_MEDIA_IMAGES" />',
      '<uses-permission android:name="android.permission.READ_EXTERNAL_STORAGE" android:maxSdkVersion="32" />',
      '<uses-permission android:name="android.permission.WAKE_LOCK" />',
    ];
    const missing = perms.filter((p) => !txt.includes(p)).join("\n    ");
    if (missing) {
      txt = txt.replace("<application", `    ${missing}\n    <application`);
    }
    if (!txt.includes("android:usesCleartextTraffic")) {
      txt = txt.replace("<application", '<application android:usesCleartextTraffic="true"');
    }
    if (!txt.includes("android:requestLegacyExternalStorage")) {
      txt = txt.replace("<application", '<application android:requestLegacyExternalStorage="true"');
    }
    fs.writeFileSync(manifestPath, txt, "utf8");
  }

  // 4. Keep MainActivity.kt synced with runtime permission + MediaStore scanner
  const tplMain = path.join(cwd, "src-tauri", "android-templates", "MainActivity.kt");
  const dstMain = path.join(
    genAndroidDir,
    "app",
    "src",
    "main",
    "java",
    "com",
    "vmp",
    "mediaplayer",
    "MainActivity.kt"
  );
  if (fs.existsSync(tplMain) && fs.existsSync(path.dirname(dstMain))) {
    fs.copyFileSync(tplMain, dstMain);
  }
}

syncAndroidAssets();

const env = { ...process.env };
const unsafeCmdChars = /[\s\[\]\(\)&^%!;]/;

if (process.platform === "win32") {
  const currentTarget = env.CARGO_TARGET_DIR;
  if (!currentTarget && unsafeCmdChars.test(cwd)) {
    const driveRoot = path.parse(cwd).root || "C:\\";
    const candidate = path.join(driveRoot, "vmp_android_target");
    env.CARGO_TARGET_DIR = unsafeCmdChars.test(candidate)
      ? path.join(os.tmpdir(), "vmp_android_target")
      : candidate;
    console.log(`[vmp-android] Using bracket/space-safe CARGO_TARGET_DIR=${env.CARGO_TARGET_DIR}`);
  }

  const tlsFlags = "-Djava.net.preferIPv4Stack=true -Dhttps.protocols=TLSv1.2 -Djdk.tls.client.protocols=TLSv1.2";
  const existingOpts = env.GRADLE_OPTS || "";
  if (!existingOpts.includes("preferIPv4Stack")) {
    env.GRADLE_OPTS = `${existingOpts} ${tlsFlags}`.trim();
  }
}

const child = spawn("npx", ["tauri", "android", ...args], {
  stdio: "inherit",
  env,
  shell: process.platform === "win32",
});

child.on("exit", (code, signal) => {
  if (signal) {
    process.kill(process.pid, signal);
  } else {
    process.exit(code ?? 1);
  }
});
