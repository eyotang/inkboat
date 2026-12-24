use std::{env, path::PathBuf, process::Command};
fn main() {
    println!("cargo:rerun-if-changed=helper");
    let dest = PathBuf::from(env::var_os("OUT_DIR").unwrap()).join("installer.bin");
    let mut go = Command::new("go");
    go.current_dir("helper").env("CGO_ENABLED", "0").args([
        "build",
        "-trimpath",
        "-buildvcs=false",
    ]);
    assert!(
        go.arg("-o")
            .arg(dest)
            .arg(".")
            .status()
            .expect("Go 1.24+ is required")
            .success()
    );
}
