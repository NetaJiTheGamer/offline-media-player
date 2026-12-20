use std::process::Command;
use std::time::{SystemTime, UNIX_EPOCH};

fn main() {
    println!("cargo:rerun-if-changed=Cargo.toml");
    println!("cargo:rerun-if-changed=tauri.conf.json");
    println!("cargo:rerun-if-changed=../.git/HEAD");
    println!("cargo:rerun-if-changed=../.git/packed-refs");
    if let Ok(head) = std::fs::read_to_string("../.git/HEAD") {
        if let Some(ref_path) = head.trim().strip_prefix("ref: ") {
            let full_ref = format!("../.git/{}", ref_path.trim());
            if std::path::Path::new(&full_ref).exists() {
                println!("cargo:rerun-if-changed={}", full_ref);
            }
        }
    }
    println!("cargo:rerun-if-env-changed=VMP_BUILD_ID");
    println!("cargo:rerun-if-env-changed=GITHUB_SHA");

    let build_epoch = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_secs())
        .unwrap_or(0);
    println!("cargo:rustc-env=VMP_BUILD_EPOCH={}", build_epoch);

    let env_id = std::env::var("VMP_BUILD_ID")
        .ok()
        .map(|s| s.trim().to_string())
        .filter(|s| !s.is_empty());

    let github_id = std::env::var("GITHUB_SHA")
        .ok()
        .map(|s| s.trim().chars().take(12).collect::<String>())
        .filter(|s| !s.is_empty());

    let git_id = Command::new("git")
        .args(["rev-parse", "--short=12", "HEAD"])
        .output()
        .ok()
        .filter(|o| o.status.success())
        .and_then(|o| String::from_utf8(o.stdout).ok())
        .map(|s| s.trim().to_string())
        .filter(|s| !s.is_empty());

    let build_id = env_id
        .or(github_id)
        .or(git_id)
        .unwrap_or_else(|| "local".to_string());
    println!("cargo:rustc-env=VMP_BUILD_ID={}", build_id);

    tauri_build::build()
}
