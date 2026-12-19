"""Run an unchanged signed package, isolated from the actual home and all outbound IP traffic."""
from pathlib import Path
setup=Path(__file__).with_name("package-cold.py").read_text().split("for phase in (")[0]
exec(compile(setup,"isolated-package","exec"))
main.write_bytes(raw("江雾散尽，渡口来信。"))
copy.write_bytes(main.read_bytes())
(lib/"storage.json").write_text(json.dumps({"library.v1":"@file","library.v1.backup":"@file"}))
p=sp.Popen(["sandbox-exec","-f",guard,target/"Contents/MacOS/InkBoat"],env=env,cwd=base,start_new_session=True)
print("ISOLATED",target,p.pid,flush=True)
try:
    p.wait(timeout=600)
finally:
    if p.poll() is None:p.terminate();p.wait(timeout=6)
    verify()
