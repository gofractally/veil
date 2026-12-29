# Third-party components

The optional runtime setup obtains two ONNX files. The repository contains the setup code and notices only. The additional `.bin` extension is for the Psibase package installer. [Setup](../tools/assets.mjs) pins the exact downloads. [Inference](../common/veil/inference.mjs) checks the model and WebAssembly hashes before creating either session.

| Component | Provenance | Included notice |
| --- | --- | --- |
| NudeNet 320n | [NudeNet](https://github.com/notAI-tech/NudeNet) · `nudenet/320n.onnx` in [PyPI 3.4.2](https://pypi.org/project/nudenet/3.4.2/) | [AGPL v3 text supplied by the distribution](NudeNet-LICENSE.txt) |
| Marqo NSFW 384 | [Original model](https://huggingface.co/Marqo/nsfw-image-detection-384) · [ICIJ ONNX export at 4f63fac](https://huggingface.co/ICIJ/nsfw-image-detection-384-onnx/tree/4f63fac119fb24a9d98393e57549b1427530ca52) | [Apache 2.0](Apache-2.0.txt) |
| ONNX Runtime Web 1.23.2 | [Microsoft source](https://github.com/microsoft/onnxruntime/tree/v1.23.2) | [MIT](ONNXRuntime-LICENSE) · [Third-party notices](ONNXRuntime-ThirdPartyNotices.txt) |
| Psibase | [Platform base](https://github.com/gofractally/psibase/commit/c5d328851e9a617d3a70ddd4302b2c1e926b5b66) | [MIT](Psibase-LICENSE.txt) |

The optional Node policy tests use [Sharp](https://sharp.pixelplumbing.com/) to generate still image fixtures. The [lock file](../package-lock.json) records the package versions and integrity hashes. Review the relevant terms before distributing the prepared runtime, including the NudeNet distribution’s AGPL notice.
