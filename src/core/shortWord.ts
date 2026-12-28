// Local fallback for short, plain Word 97–2003 documents. Follow the CFB
// allocation and DOC piece tables. Never search arbitrary bytes for text.
function requireDoc(ok: unknown): asserts ok {
  if (!ok) throw Error("DOC");
}
function numbers(bytes: Uint8Array) {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  return {
    word: (p: number) => view.getUint16(p, true),
    long: (p: number) => view.getUint32(p, true),
  };
}
const end = 0xfffffffe,
  free = 0xffffffff;
const utf16 = new TextDecoder("utf-16le", { fatal: true, ignoreBOM: true });

// MS-CFB sections 2.2–2.6. This small-file reader accepts the header DIFAT
// only. Do not follow embedded documents or unreferenced directory entries.
function compound(file: Uint8Array) {
  requireDoc(file.length <= 2 * 1024 * 1024);
  const h = numbers(file);
  requireDoc(
    h.long(0) === 0xe011cfd0 &&
      h.long(4) === 0xe11ab1a1 &&
      h.word(28) === 0xfffe,
  );
  requireDoc(
    (h.word(26) === 3 && h.word(30) === 9) ||
      (h.word(26) === 4 && h.word(30) === 12),
  );
  const block = 1 << h.word(30),
    count = file.length / block - 1;
  requireDoc(
    Number.isInteger(count) &&
      count > 0 &&
      h.word(32) === 6 &&
      h.long(56) === 4096,
  );
  const used = new Set<number>();
  function sector(id: number) {
    requireDoc(id < count && !used.has(id));
    used.add(id);
    return file.subarray((id + 1) * block, (id + 2) * block);
  }
  const n = h.long(44);
  requireDoc(n > 0 && n <= 109 && n <= count && !h.long(72));
  const fat = new Uint8Array(n * block);
  for (let i = 0; i < n; i++) fat.set(sector(h.long(76 + i * 4)), i * block);
  const next = numbers(fat).long;
  // textutil marks its single FAT sector ENDOFCHAIN instead of FATSECT.
  // It stays reserved in used, so no stream can read it as content.
  for (const id of used)
    requireDoc(
      next(id * 4) === 0xfffffffd || (n === 1 && next(id * 4) === end),
    );

  function chain(id: number, size?: number) {
    const chunks: Uint8Array[] = [];
    while (id !== end) {
      chunks.push(sector(id));
      id = next(id * 4);
    }
    if (size !== undefined)
      requireDoc(Math.ceil(size / block) === chunks.length);
    const out = new Uint8Array(chunks.length * block);
    chunks.forEach((s, i) => out.set(s, i * block));
    return out.subarray(0, size);
  }
  const directory = chain(h.long(48)),
    d = numbers(directory);
  requireDoc(directory[66] === 5);
  const children = [d.long(76)],
    seen = new Set<number>(),
    entries = new Map<string, number>();
  while (children.length) {
    const id = children.pop()!;
    if (id === free) continue;
    requireDoc(id > 0 && id < directory.length / 128 && !seen.has(id));
    seen.add(id);
    const at = id * 128,
      length = d.word(at + 64);
    children.push(d.long(at + 68), d.long(at + 72));
    if (directory[at + 66] !== 2) continue;
    requireDoc(
      length >= 4 &&
        length <= 64 &&
        length % 2 === 0 &&
        d.word(at + length - 2) === 0,
    );
    const name = utf16.decode(directory.subarray(at, at + length - 2));
    requireDoc(!entries.has(name));
    entries.set(name, at);
  }
  let mini: Uint8Array | undefined,
    miniNext: ReturnType<typeof numbers> | undefined;
  const occupied = new Set<number>();
  return (name: string) => {
    const at = entries.get(name);
    requireDoc(at !== undefined && d.long(at + 124) === 0);
    const size = d.long(at + 120);
    let id = d.long(at + 116);
    requireDoc(size > 0 && size <= file.length);
    if (size >= 4096) return chain(id, size);
    if (!mini || !miniNext) {
      requireDoc(h.long(64) > 0 && h.long(64) <= count && d.long(124) === 0);
      miniNext = numbers(chain(h.long(60), h.long(64) * block));
      mini = chain(d.long(116), d.long(120));
    }
    const out = new Uint8Array(size);
    for (let i = 0; i < size; i += 64) {
      requireDoc(!occupied.has(id) && id * 64 + 64 <= mini.length);
      occupied.add(id);
      out.set(mini.subarray(id * 64, id * 64 + Math.min(64, size - i)), i);
      id = miniNext.long(id * 4);
    }
    requireDoc(id === end);
    return out;
  };
}

// MS-DOC 2.4.1. Limit the result to ccpText, excluding the other stories.
// Reject encrypted, obfuscated, malformed or unsupported input as a whole.
export function shortWord(bytes: Uint8Array) {
  const stream = compound(bytes),
    doc = stream("WordDocument"),
    f = numbers(doc);
  const flags = f.word(10);
  requireDoc(f.word(0) === 0xa5ec && f.word(2) >= 0xc1 && !(flags & 0x8100));
  requireDoc(f.word(32) === 14 && f.word(62) === 22 && f.word(152) >= 34);
  const start = f.long(24),
    last = f.long(28),
    chars = f.long(76);
  requireDoc(
    start >= 426 && last <= doc.length && chars > 0 && chars <= last - start,
  );
  const table = stream(flags & 0x200 ? "1Table" : "0Table");
  const offset = f.long(418),
    size = f.long(422);
  requireDoc(size >= 21 && offset + size <= table.length);
  const clx = table.subarray(offset, offset + size),
    c = numbers(clx);
  let pos = 0;
  while (clx[pos] === 1) pos += 3 + c.word(pos + 1);
  requireDoc(clx[pos] === 2);
  const length = c.long(pos + 1);
  pos += 5;
  const pieces = (length - 4) / 12;
  requireDoc(
    length + pos === size &&
      Number.isInteger(pieces) &&
      pieces >= 1 &&
      c.long(pos) === 0,
  );
  const out: string[] = [];
  let cp = 0;
  for (let i = 0; i < pieces && cp < chars; i++) {
    const limit = Math.min(c.long(pos + (i + 1) * 4), chars);
    const fc = c.long(pos + 4 * (pieces + 1) + 8 * i + 2);
    const compressed = !!(fc & 0x40000000),
      at = (fc & 0x3fffffff) / (compressed ? 2 : 1);
    const to = at + (limit - cp) * (compressed ? 1 : 2);
    requireDoc(
      limit > cp &&
        fc < 0x80000000 &&
        Number.isInteger(at) &&
        at >= start &&
        to <= last,
    );
    const section = doc.subarray(at, to);
    if (compressed) {
      // Do not guess a code page for ambiguous legacy characters.
      requireDoc(section.every((b) => b < 128));
      out.push(new TextDecoder().decode(section));
    } else out.push(utf16.decode(section));
    cp = limit;
  }
  const text = out.join("");
  requireDoc(
    cp === chars &&
      text.endsWith("\r") &&
      !/[\x00-\x08\x0e-\x1f\ufffd]/u.test(text),
  );
  return text.replace(/[\r\v\f]/g, "\n");
}
