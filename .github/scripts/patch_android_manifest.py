import pathlib

manifest = pathlib.Path("src-tauri/gen/android/app/src/main/AndroidManifest.xml")
if manifest.exists():
    txt = manifest.read_text(encoding="utf-8")
    perms = [
        '<uses-permission android:name="android.permission.READ_MEDIA_VIDEO" />',
        '<uses-permission android:name="android.permission.READ_MEDIA_AUDIO" />',
        '<uses-permission android:name="android.permission.READ_MEDIA_IMAGES" />',
        '<uses-permission android:name="android.permission.READ_EXTERNAL_STORAGE" android:maxSdkVersion="32" />',
        '<uses-permission android:name="android.permission.WAKE_LOCK" />',
    ]
    missing = "\n    ".join(x for x in perms if x not in txt)
    if missing:
        txt = txt.replace("<application", f"    {missing}\n    <application", 1)
    if "android:usesCleartextTraffic" not in txt:
        txt = txt.replace("<application", '<application android:usesCleartextTraffic="true"', 1)
    manifest.write_text(txt, encoding="utf-8")
    print("Patched AndroidManifest.xml with media permissions.")
