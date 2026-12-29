import { readFileSync as read } from "node:fs";
import { WASI } from "node:wasi";
import assert from "node:assert/strict";
// Use the real compiled plugin. Only the final host verdict is simulated.
const root = process.argv[2];
if (!root) throw Error("Provide a psidk output directory.");
// Minimal PSSZ fixtures for exercising compiled plugins against a synthetic host.
// A record's fixed-width fields are wrapped in fixed(), all others are bytes.
const fixed = (b) => ({ bytes: Buffer.from(b) });
function u64(n) {
  const b = Buffer.alloc(8);
  b.writeBigUInt64LE(BigInt(n));
  return b;
}
function u32(n) {
  const b = Buffer.alloc(4);
  b.writeUInt32LE(n);
  return b;
}
function record(...fields) {
  const parts = fields.map((x) => (x?.bytes ? x : Buffer.from(x)));
  const header = parts.reduce((n, x) => n + (x.bytes ? x.bytes.length : 4), 0);
  const body = [];
  let at = header;
  const offsets = parts.map((x) => {
    if (x.bytes) return x.bytes;
    const offset = u32(at);
    at += x.length;
    body.push(x);
    return offset;
  });
  return Buffer.concat([u32(header), ...offsets, ...body]);
}
function envelope({
  request = 0,
  reply = 0,
  from = "host",
  to = "",
  method,
  body,
  origin = "",
}) {
  const fields = [
    fixed(u64(1)),
    fixed(u64(request)),
    reply ? u64(reply) : "",
    from,
    to,
    method,
    body,
  ];
  if (origin)
    fields.push("", Buffer.concat([Buffer.of(1), Buffer.from(origin)]));
  return record(...fields);
}
const login = (app) =>
  envelope({ to: app, method: "login", body: record("alice", app, "c0ffee") });
const request = (app, method, body, from = app + "/view", origin = app) =>
  envelope({ request: 45, from, origin, method, body });
const check = (app, image) =>
  envelope({
    request: 43,
    from: app,
    to: "veil",
    origin: app,
    method: "check",
    body: image,
  });
const reply = (id, from, body, method = "ok") =>
  envelope({ reply: id, from, body, method });

function field(b, i) {
  const at = b.readUInt32LE(i) + 4;
  const end = b.readUInt32LE(0) > i ? b.readUInt32LE(i + 4) + 4 : b.length;
  return b.subarray(at, end);
}
async function make(name, root) {
  let instance;
  const out = [];
  function slice(p, n) {
    return Buffer.from(new Uint8Array(instance.exports.memory.buffer, p, n));
  }
  const wasi = new WASI({
    version: "preview1",
    args: [],
    env: {},
    preopens: {},
  });
  const imports = {
    ...wasi.getImportObject(),
    psi: {
      log: (p, n) => console.log("log", slice(p, n).toString()),
      send: (p, n) => out.push(slice(p, n)),
      now_ms: () => 1000n,
    },
  };
  instance = (
    await WebAssembly.instantiate(
      read(root + "/client/client-plugin.wasm"),
      imports,
    )
  ).instance;
  wasi.initialize(instance);
  function receive(msg) {
    const ptr = instance.exports.alloc(msg.length);
    new Uint8Array(instance.exports.memory.buffer, ptr, msg.length).set(msg);
    instance.exports.deliver(ptr, msg.length);
    return out.splice(0);
  }
  receive(login(name));
  return receive;
}
const describe = (m) =>
  m.map((b) => [field(b, 28).toString(), field(b, 32).toString()]);

const image = Buffer.of(0x89, 0x50, 0x4e, 0x47, 0, 0xff, 1, 0);
for (const [name, host, ok] of [
    ["block", [0], true],
    ["pass", [1], true],
    ["bad verdict", [2], false],
    ["trailing bytes", [1, 0], false],
    ["empty verdict", [], false],
]) {
    const veil = await make("veil", root);
    const call = veil(check("chat", image));
    assert.deepEqual(describe(call), [["host", "veil_scan"]]);
    assert.deepEqual(field(call[0], 36), image);
    const answer = veil(reply(call[0].readBigUInt64LE(12), "host", Buffer.from(host)));
    assert.deepEqual(describe(answer), [["chat", ok ? "ok" : "error"]]);
    if (ok) assert.deepEqual(field(answer[0], 36), Buffer.from(host));
    console.log(name, "passed");
}

const veil = await make("veil", root);
assert.deepEqual(describe(veil(check("forum", Buffer.alloc(0)))), [["forum", "error"]]);
// An empty argument record uses a one-byte PSSZ header.
const policy = veil(request("veil", "policy", Buffer.of(0)));
assert.deepEqual(describe(policy), [["veil/view", "ok"]]);
assert.deepEqual(field(policy[0], 36), u32(1));
const view = veil(request("veil", "check", record(image)));
assert.deepEqual(describe(view), [["host", "veil_scan"]]);
assert.deepEqual(field(view[0], 36), image);
const response = veil(reply(view[0].readBigUInt64LE(12), "host", Buffer.of(1)));
assert.deepEqual(describe(response), [["veil/view", "ok"]]);
assert.deepEqual(field(response[0], 36), Buffer.of(1));
console.log("empty image, policy and typed view request passed");
