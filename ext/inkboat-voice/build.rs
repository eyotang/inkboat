fn main() {
    println!("cargo:rustc-check-cfg=cfg(inkboat_pw)");
    println!("cargo:rustc-check-cfg=cfg(inkboat_require_pw)");
    println!("cargo:rerun-if-env-changed=INKBOAT_REQUIRE_PIPEWIRE");
    let strict = std::env::var_os("INKBOAT_REQUIRE_PIPEWIRE").is_some();
    if strict && !cfg!(target_os = "linux")
        && std::env::var("CARGO_CFG_TARGET_OS").as_deref() == Ok("linux")
    {
        panic!("PipeWire SDK unavailable for this build host");
    }
    #[cfg(target_os = "linux")]
    {
        use std::process::Command;
        println!("cargo:rerun-if-changed=src/owned.c");
        println!("cargo:rerun-if-changed=src/observe.h");
        println!("cargo:rerun-if-changed=src/route.h");
        // Optional headers only. Resolve the client at runtime, so a binary
        // built on PipeWire still works on a non-PipeWire desktop.
        let flags = Command::new("pkg-config")
            .args(["--cflags", "libpipewire-0.3 >= 0.3.65"])
            .output()
            .ok()
            .filter(|r| r.status.success());
        if let Some(flags) = flags {
            let mut build = cc::Build::new();
            for flag in String::from_utf8_lossy(&flags.stdout).split_whitespace() {
                build.flag(flag);
            }
            if strict {
                // Link only. Never run a probe, connect to a service or add a
                // hard dependency to the application. Runtime must recheck.
                let libs = Command::new("pkg-config")
                    .args(["--libs", "libpipewire-0.3"])
                    .output()
                    .ok()
                    .filter(|r| r.status.success())
                    .expect("PipeWire SDK unavailable");
                let out = std::path::PathBuf::from(std::env::var_os("OUT_DIR").unwrap());
                let linked = build.get_compiler().to_command()
                    .args(["-DINKBOAT_CHECK_API", "src/owned.c", "-o"])
                    .arg(out.join("check-pw-api"))
                    .args(String::from_utf8_lossy(&libs.stdout).split_whitespace())
                    .status();
                assert!(linked.is_ok_and(|s| s.success()), "PipeWire API unavailable: output and observation symbols required");
                println!("cargo:rustc-cfg=inkboat_require_pw");
            }
            build
                .file("src/owned.c")
                .flag("-std=gnu11")
                .compile("inkboat_owned");
            println!("cargo:rustc-cfg=inkboat_pw");
        } else if strict {
            panic!("PipeWire headers unavailable");
        } else {
            println!("cargo:warning=No PipeWire headers, retaining automatic output");
        }
    }
    #[cfg(windows)]
    {
        println!("cargo:rerun-if-changed=src/memory.cpp");
        cc::Build::new()
            .cpp(true)
            .file("src/memory.cpp")
            .flag("/std:c++20")
            .flag("/EHsc")
            .compile("inkboat_memory");
        println!("cargo:rustc-link-lib=windowsapp");
    }
    #[cfg(target_os = "macos")]
    {
        println!("cargo:rerun-if-changed=src/input.m");
        println!("cargo:rerun-if-changed=src/memory.m");
        cc::Build::new()
            .file("src/input.m")
            .file("src/memory.m")
            .flag("-fobjc-arc")
            .flag("-fobjc-arc-exceptions")
            .flag("-fblocks")
            .compile("inkboat_input");
        for framework in ["AudioToolbox", "AVFoundation", "Foundation"] {
            println!("cargo:rustc-link-lib=framework={framework}");
        }
    }
}
