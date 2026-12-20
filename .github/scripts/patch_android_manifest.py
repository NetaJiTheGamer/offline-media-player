import pathlib
import shutil

root = pathlib.Path(".")
manifest = root / "src-tauri/gen/android/app/src/main/AndroidManifest.xml"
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
    if "android:requestLegacyExternalStorage" not in txt:
        txt = txt.replace("<application", '<application android:requestLegacyExternalStorage="true"', 1)
    manifest.write_text(txt, encoding="utf-8")
    print("Patched AndroidManifest.xml with media permissions.")

strings_xml = root / "src-tauri/gen/android/app/src/main/res/values/strings.xml"
if strings_xml.exists():
    strings_xml.write_text(
        "<resources>\n"
        "    <string name=\"app_name\">VMP</string>\n"
        "    <string name=\"main_activity_title\">VMP</string>\n"
        "</resources>\n",
        encoding="utf-8",
    )
    print("Set short Android app_name = VMP in strings.xml.")

icons_src = root / "src-tauri/icons/android"
res_dst = root / "src-tauri/gen/android/app/src/main/res"
if icons_src.exists() and res_dst.exists():
    shutil.copytree(icons_src, res_dst, dirs_exist_ok=True)
    print("Synced VMP Android icons into res/mipmap-*.")

tpl_main = root / "src-tauri/android-templates/MainActivity.kt"
dst_main = root / "src-tauri/gen/android/app/src/main/java/com/vmp/mediaplayer/MainActivity.kt"
if tpl_main.exists() and dst_main.parent.exists():
    shutil.copy2(tpl_main, dst_main)
    print("Copied VMP MainActivity.kt (runtime media permissions + MediaStore sync).")
