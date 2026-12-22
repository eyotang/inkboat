(input) => {
  const [path, args] = JSON.parse(input)
  const stringify = JSON.stringify
  const output = ["", ""]
  let cut = false
  function stream(i) {
    return Object.freeze({
      write(value) {
        const text = String(value)
        const left = 65536 - output[i].length
        if (text.length > left) cut = true
        if (left > 0) output[i] += text.slice(0, left)
        return true
      }
    })
  }
  const stdout = stream(0), stderr = stream(1)
  const log = stream => (...words) => {
    stream.write(words.map(x => x && typeof x === "object" ? stringify(x) : String(x)).join(" ") + "\n")
  }
  delete globalThis.Atomics
  delete globalThis.SharedArrayBuffer
  globalThis.process = Object.freeze({ argv: ["js", path, ...args], stdout, stderr })
  globalThis.console = Object.freeze({ log: log(stdout), info: log(stdout), error: log(stderr), warn: log(stderr) })
  return () => stringify([output[0], output[1], cut])
}
