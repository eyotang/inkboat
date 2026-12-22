// A separate in-memory JS context per approved invocation. No NSH globals,
// host callbacks, file loader, node runtime or injected application data.
use rquickjs::{Context, Function, Module, Runtime};
use std::{
    collections::BTreeMap,
    sync::{
        Arc, Mutex,
        atomic::{AtomicBool, Ordering},
    },
    time::{Duration, Instant},
};

static ACTIVE: Mutex<BTreeMap<String, Arc<AtomicBool>>> = Mutex::new(BTreeMap::new());
const FAILED: &str = "脚本执行失败。仅支持独立 JavaScript 计算，不能访问文件、网络或 Node 模块。";
const CANCELLED: &str = "已停止脚本";
const TIMEOUT: &str = "脚本计算超时";
const CAP: usize = 65536;

pub fn interrupt(ticket: &str) {
    if let Ok(current) = ACTIVE.lock()
        && let Some(stop) = current.get(ticket)
    {
        stop.store(true, Ordering::Relaxed);
    }
}

pub fn run(ticket: String, source: String, input: String) -> Result<String, String> {
    if ticket.is_empty()
        || ticket.len() > 64
        || source.len() > 2 * 1024 * 1024
        || source.contains('\0')
        || input.len() > 800000
    {
        return Err(FAILED.into());
    }
    let (path, args): (String, Vec<String>) = serde_json::from_str(&input).map_err(|_| FAILED)?;
    if path.len() > 800
        || !path.starts_with("scripts/")
        || path[8..].contains(['/', '\\', '\0'])
        || args.len() > 32
        || args.iter().any(|a| a.len() > 4096 || a.contains('\0'))
    {
        return Err(FAILED.into());
    }
    let flag = Arc::new(AtomicBool::new(false));
    {
        let mut active = ACTIVE.lock().map_err(|_| FAILED)?;
        if active.len() >= 4 || active.contains_key(&ticket) {
            return Err("脚本任务正在执行".into());
        }
        active.insert(ticket.clone(), flag.clone());
    }
    let result = compute(source, input, flag, Duration::from_secs(3));
    ACTIVE.lock().map_err(|_| FAILED)?.remove(&ticket);
    result
}

fn compute(
    source: String,
    input: String,
    flag: Arc<AtomicBool>,
    timeout: Duration,
) -> Result<String, String> {
    let deadline = Instant::now() + timeout;
    let runtime = Runtime::new().map_err(|_| FAILED)?;
    runtime.set_memory_limit(24 * 1024 * 1024);
    runtime.set_max_stack_size(384 * 1024);
    let stop = flag.clone();
    runtime.set_interrupt_handler(Some(Box::new(move || {
        stop.load(Ordering::Relaxed) || Instant::now() >= deadline
    })));
    let context = Context::full(&runtime).map_err(|_| FAILED)?;
    let result = context.with(|ctx| -> rquickjs::Result<String> {
        let init: Function = ctx.eval(include_str!("script-env.js"))?;
        let read: Function = init.call((input,))?;
        let script = Module::evaluate(ctx.clone(), "skill.js", source)?;
        while !flag.load(Ordering::Relaxed)
            && Instant::now() < deadline
            && ctx.execute_pending_job()
        {}
        script.result::<()>().ok_or(rquickjs::Error::WouldBlock)??;
        read.call(())
    });
    if flag.load(Ordering::Relaxed) {
        return Err(CANCELLED.into());
    }
    if Instant::now() >= deadline {
        return Err(TIMEOUT.into());
    }
    let text = result.map_err(|_| FAILED)?;
    let [mut out, mut err, cut]: [serde_json::Value; 3] =
        serde_json::from_str(&text).map_err(|_| FAILED)?;
    let mut truncated = cut.as_bool().ok_or(FAILED)?;
    for value in [&mut out, &mut err] {
        let s = value.as_str().ok_or(FAILED)?;
        if s.len() > CAP {
            *value = serde_json::Value::String(s[..s.floor_char_boundary(CAP)].into());
            truncated = true;
        }
    }
    Ok(
        serde_json::json!({"stdout":out,"stderr":err,"exitCode":0,"truncated":truncated})
            .to_string(),
    )
}

#[cfg(test)]
mod tests {
    use super::*;
    const INPUT: &str = r#"["scripts/字数.js",["春江","花月"]]"#;
    #[test]
    fn pure_calculation() {
        let text = run("1".into(), r#"
            await Promise.resolve();
            console.log(process.argv.slice(2).join(''));
            process.stderr.write('完成');
            console.log(typeof fetch, typeof require, typeof process.env, typeof Storage, typeof Atomics);
        "#.into(), INPUT.into()).unwrap();
        let value: serde_json::Value = serde_json::from_str(&text).unwrap();
        assert_eq!(
            value["stdout"],
            "春江花月\nundefined undefined undefined undefined undefined\n"
        );
        assert_eq!(value["stderr"], "完成");
        assert_eq!(value["truncated"], false);
    }
    #[test]
    fn isolated_and_bounded() {
        assert!(run("2".into(), "import 'node:fs'".into(), INPUT.into()).is_err());
        run("2".into(), "globalThis.memo = 1".into(), INPUT.into()).unwrap();
        assert!(run("2".into(), "console.log(memo)".into(), INPUT.into()).is_err());
        let text = run(
            "2".into(),
            "console.log('云'.repeat(70000))".into(),
            INPUT.into(),
        )
        .unwrap();
        let value: serde_json::Value = serde_json::from_str(&text).unwrap();
        assert_eq!(value["truncated"], true);
        assert_eq!(value["stdout"].as_str().unwrap().len(), 65535);
    }
    #[test]
    fn time_and_cancellation() {
        let cancelled = Arc::new(AtomicBool::new(false));
        let result = compute(
            "for(;;){}".into(),
            INPUT.into(),
            cancelled.clone(),
            Duration::from_millis(50),
        );
        assert_eq!(result.unwrap_err(), TIMEOUT);
        cancelled.store(true, Ordering::Relaxed);
        assert_eq!(
            compute("1".into(), INPUT.into(), cancelled, Duration::from_secs(1)).unwrap_err(),
            CANCELLED
        );
    }
}
