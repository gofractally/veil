# Veil

Veil checks still images on the reader’s or sender’s device. Chat, Forum, Teams and Wiki use it through a client plugin and a shared browser helper. The service has no public actions. It stores neither images nor verdicts.

## Build and test

Open this folder in PsiDE, select **Build**, then **Tests → Run all**. The command line uses the same project and suite.

```sh
psidk deps check .
psidk build . --release --out ../veil-release
psidk verify ../veil-release
psidk test .
node tests/plugin.mjs ../veil-release
```

The project uses the locked units profile. The declared tests check the actual decision logic, image formats, tensor transformations, dimensions and malformed inputs. The additional Node 22 test runs the compiled Wasm plugin and supplies synthetic local host replies for pass, block and error conditions. These checks do not require model downloads, credentials or a chain.

## Integrate with psinet

The account folder by itself cannot run inference. Add the [shared runtime and host bindings](HOST.md) to the matching platform build. The browser loads the runtime from the caller’s own origin. No external inference provider is involved. A missing runtime or invalid verdict must stop an upload.

The shared browser code under `common/` is served verbatim by CommonApi. The account UI under `ui/` is compiled from TypeScript. The plugin under `rust/veil-client-plugin` and service under `rust/veil` are built by PsiSDK. Third-party binaries stay outside the repository and application bundle. Review the [model notices](notices/README.md) before distributing any prepared runtime.

## Policy and limits

- Policy 1 requires both the detector and classifier to pass. A restricted detection class scoring at least 0.45 or a Marqo score of at least 0.80 blocks the image. [Decision code](common/veil/policy.mjs) defines the class map, scaling and color planes.
- The engine accepts still JPEG, PNG, GIF and WebP up to 16 MiB, 24 million pixels and 16,384 pixels per side. A narrow subset of static SVG icons up to 512 KiB is rasterized locally. The [format checks](common/veil/formats.mjs) reject unsupported containers and animation.
- Checks can make mistakes. They are local client safeguards. Modified clients, concealed payloads, video and arbitrary canvas output are outside this policy. The shared display helper checks asynchronously, so content can be visible briefly unless the consuming page hides it pending a result.
- The display helper shows a readable, supported image normally when the host returns 404 or 410 for the runtime or a model. Display permission never substitutes for a scan before upload. A negative verdict, unreadable content, a timeout, or an integrity error keeps the image hidden. Reload to detect newly installed models.
- Upload checks always run afresh. Display results use a bounded in-memory cache keyed by content. A user who chooses to send an approved image is subject to the destination app’s storage and privacy rules.
