# Platform requirements for Veil

## Package the shared runtime

Build the application with PsiDE or psidk first. Assemble the shared files in an empty staging area outside that checkout. Node 22, curl, tar and unzip are used for the optional asset preparation step. The application build does not run these tools.

```sh
node tools/assets.mjs ../veil-host/common --download
node tools/assets.mjs ../veil-host/common --check
```

For an offline build, substitute this command for the download. The cache directory contains the four files shown below, without the enclosing `common/veil/` folders.

```sh
node tools/assets.mjs ../veil-host/common --offline /path/to/prepared/veil
```

The installer verifies the ONNX Runtime package against its npm integrity record, the detector wheel against its SHA-256, and each installed binary against the digests in the [installer](tools/assets.mjs) and [inference engine](common/veil/inference.mjs). Offline inputs undergo the same final file checks. It does not replace an existing `veil/` folder. The browser checks both model files and the runtime Wasm again before opening an inference session.

Merge this staged subtree into the **CommonApi** package’s own `common/` root, preserving other apps’ files. Serve the following paths on every participating origin, including Supervisor.

| URL | Contents |
| --- | --- |
| `/common/veil.js` | Classic browser helper, installed beside the runtime directory |
| `/common/veil/{engine,formats,inference,policy,worker}.mjs` | Five JavaScript modules |
| `/common/veil/ort.wasm.bundle.min.mjs` | ONNX Runtime Web loader |
| `/common/veil/ort-wasm-simd-threaded.wasm` | ONNX Runtime Web Wasm |
| `/common/veil/nudenet.onnx.bin` | Detector |
| `/common/veil/marqo.onnx.bin` | Classifier |

Use JavaScript MIME types for .js and .mjs, application/wasm for .wasm and binary content for the models. The host also supplies `/common/common-lib.js` for authenticated views. Allow scripts and module workers from self, same-origin model reads and WebAssembly compilation in the relevant CSPs. Use the view’s [policy](app.toml) as a reference for Blob image decoding. No cross-origin model service is needed.

## Client plugin and Supervisor

1. Install the account as `@veil`. Client plugins call `Remote::new("veil").timeout(120_000).call_raw("check", image_bytes)`. The request payload consists of the original encoded bytes. A result is exactly one PSSZ boolean byte. Only `[1]` is a pass. `[0]` is a block. Errors, timeouts and other byte strings mean no valid verdict. The view API instead accepts the typed `check({image})` record. The view bridge has an 8 MiB cap. The tester uses the same browser engine directly for larger images or local practice.
2. In `rust/psibase_broker/src/broker.rs`, expose only `check` and `policy` across plugins. Only the broker-authenticated Veil plugin may issue a request for `host.veil_scan`. Reject notifications, other senders, empty images and payloads larger than 16 MiB. Never infer the identity from user arguments.
3. In `rust/psibase_broker/src/wasm.rs`, keep the image in a binary buffer for that host call. In `packages/user/Supervisor/ui/src/host/broker.ts`, take a byte view before the next Wasm call, preserving a private copy if required by the binding lifetime. Match replies to a pending `veil_scan` ID. The reference binding is `veil_reply(id, ok, ptr, len, now)`. Success carries one PSSZ boolean, failure a bounded PSSZ error. Refuse ambiguous or invalid data. Keep images out of logs, text payloads and storage.
4. In `packages/user/Supervisor/ui/src/host/host.ts`, recheck the stamped caller and input bounds, load `/common/veil/engine.mjs` and call `check(image)`. Complete the pending request via `broker.veilReply`. Hook this before generic text argument handling. A native local scanner can use the same binary contract. Failure to load a model, decode the input or contact the local host must never grant a pass. The plugin allows 120 seconds for the host.
5. In client pages, load the classic helper with `<script src="/common/veil.js"></script>`. It supplies `window.Veil.check`, `requireUpload`, `requireFile` and `watch`. The display helper permits an image when the host omits the local runtime or models (HTTP 404 or 410). The page shows it normally. The display state is only for visibility and cannot authorize an upload. Check again at the sending plugin boundary. CSS backgrounds need `data-veil-src`. Set visibility in the consumer while awaiting display checks if no early display is acceptable.

## Test real inference on loopback

Use a separate tools directory for the Node-only tests so dependencies never enter an application snapshot. Both Playwright browsers must already be available.

```sh
mkdir ../veil-tools
cp package.json package-lock.json ../veil-tools/
cp -R tests common ../veil-tools/
(cd ../veil-tools && npm ci && npm test && node tests/display.mjs)
node tools/serve.mjs ../veil-release ../veil-host 4196
```

With the loopback server running, invoke both checks from a second terminal in the project folder.

```sh
node ../veil-tools/tests/browser.mjs chromium http://127.0.0.1:4196/
node ../veil-tools/tests/browser.mjs webkit http://127.0.0.1:4196/
```

The tests use both real models on a generated solid-color PNG and an SVG icon, check invalid input and record unexpected network activity. They test the browser engine and helper independently of Supervisor. The separate plugin test checks PSSZ routing. Neither proves deployment on a particular chain.
