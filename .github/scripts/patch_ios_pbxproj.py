import pathlib
import re

apple_dir = pathlib.Path("src-tauri/gen/apple")
pbx_files = list(apple_dir.glob("*.xcodeproj/project.pbxproj"))
if not pbx_files:
    print("No project.pbxproj found under src-tauri/gen/apple")
    raise SystemExit(0)

for pbx in pbx_files:
    txt = pbx.read_text(encoding="utf-8")
    # Remove any DevelopmentTeam / DEVELOPMENT_TEAM lines that force Apple account signing
    txt = re.sub(r"^\s*DEVELOPMENT_TEAM\s*=.*?;\r?\n", "", txt, flags=re.MULTILINE)
    txt = re.sub(r"^\s*DevelopmentTeam\s*=.*?;\r?\n", "", txt, flags=re.MULTILINE)
    # Switch Automatic signing to Manual with CODE_SIGNING_ALLOWED = NO so CI can build without Apple Developer certs
    txt = txt.replace("CODE_SIGN_STYLE = Automatic;", "CODE_SIGN_STYLE = Manual;")
    txt = txt.replace(
        "buildSettings = {",
        "buildSettings = {\n\t\t\t\tCODE_SIGNING_ALLOWED = NO;\n\t\t\t\tCODE_SIGNING_REQUIRED = NO;\n\t\t\t\tCODE_SIGN_IDENTITY = \"\";\n\t\t\t\tINFOPLIST_KEY_CFBundleDisplayName = VMP;",
    )
    pbx.write_text(txt, encoding="utf-8")
    print(f"Patched {pbx} for unsigned CI iOS build with short display name VMP.")
