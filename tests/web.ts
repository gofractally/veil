import { decide, fit, tensorBytes } from "../common/veil/policy.mjs";
import { dimensions, inspect, looksLikeImage, MAX_BYTES } from "../common/veil/formats.mjs";

const runner = globalThis as typeof globalThis & {
    __psideDiscover?: boolean;
    __psideFilter?: [string, string][];
    __psideTests?: unknown;
};
const text = (value: string) => new TextEncoder().encode(value);
const scores = () => new Float32Array(22 * 2100);
const svg = (body: string) => text('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 40 40">' + body + '</svg>');
function assert(ok: boolean, why = "Unexpected image verdict") {
    if (!ok) throw Error(why);
}
function rejects(fn: () => unknown) {
    try { fn(); } catch { return; }
    throw Error("Invalid input was accepted");
}
const cases: [string, () => void][] = [
    ["Both classifiers pass", () => assert(decide(scores(), [-4, 4]))],
    ["Image classifier can independently block", () => assert(!decide(scores(), [4, -4]))],
    ["Each restricted detector class can block", () => {
        for (const id of [2, 3, 4, 6, 14]) {
            const boxes = scores();
            boxes[(4 + id) * 2100 + 165] = 0.9;
            assert(!decide(boxes, [-6, 6]));
        }
    }],
    ["Unrestricted detector class does not block", () => {
        const boxes = scores();
        boxes[5 * 2100 + 165] = 0.9;
        assert(decide(boxes, [-5, 5]));
    }],
    ["Reject malformed or nonfinite model outputs", () => {
        rejects(() => decide([], [0, 1]));
        rejects(() => decide(scores(), [NaN, 0]));
        rejects(() => decide(scores(), [0]));
        const boxes = scores();
        boxes[10000] = NaN;
        rejects(() => decide(boxes, [0, 1]));
    }],
    ["Preserve aspect for detector and fill classifier input", () => {
        assert(fit(12, 6, 320).join(",") === "320,160");
        assert(fit(12, 6, 384).join(",") === "384,384");
    }],
    ["Use the correct channel order and normalization", () => {
        for (const size of [320, 384]) {
            const rgba = new Uint8Array(4 * size * size);
            rgba[0] = 255;
            const data = tensorBytes(rgba, size);
            assert(data[0] === (size === 320 ? 0 : 1));
            assert(data[2 * size * size] === (size === 320 ? 1 : -1));
        }
        rejects(() => tensorBytes(new Uint8Array(), 320));
    }],
    ["Identify by signature, name or MIME type", () => {
        assert(looksLikeImage(text("GIF89a"), "blob.data"));
        assert(looksLikeImage(text(""), "image.PnG.br"));
        assert(looksLikeImage(text(""), "data", "image/webp"));
        assert(looksLikeImage(text('<?xml version="1.0"?><svg/>')));
        assert(!looksLikeImage(text('<html><svg viewBox="">...</svg></html>'), "index.html"));
        assert(!looksLikeImage(text("example"), "article.txt"));
    }],
    ["Refuse empty, oversized or unrecognized images", () => {
        rejects(() => dimensions(16000, 16000));
        rejects(() => dimensions(0, 10));
        rejects(() => inspect(new Uint8Array(MAX_BYTES + 1)));
        rejects(() => inspect(new Uint8Array()));
        rejects(() => inspect(text("INVALID IMAGE")));
    }],
    ["Check still GIF and decline animations", () => {
        const one = Uint8Array.of(71, 73, 70, 56, 57, 97, 1, 0, 1, 0, 128, 0, 0, 0, 0, 0, 255, 255, 255, 44, 0, 0, 0, 0, 1, 0, 1, 0, 0, 2, 2, 68, 1, 0, 59);
        assert(inspect(one) === "image/gif");
        rejects(() => inspect(new Uint8Array([...one.subarray(0, -1), ...one.subarray(19)])));
    }],
    ["Check plain static SVG icon", () => assert(inspect(svg('<circle r="4"/>')) === "image/svg+xml")],
    ["Reject animated or externally referenced SVG", () => {
        for (const tag of ['<animate/>', '<image/>', '<rect fill="url(https://example.invalid)"/>', '<foreignObject/>']) {
            rejects(() => inspect(svg(tag)));
        }
    }],
];
const errors: string[] = [];
const name = "Veil image policy";
const checks = cases.filter(([label]) => !runner.__psideFilter ||
    runner.__psideFilter.some(([s, t]) => s === name && t === label)).map(([label, run]) => {
    if (runner.__psideDiscover) return { name: label };
    try { run(); return { name: label, assertions: 1, error: "" }; }
    catch (error) {
        errors.push(label + " " + String(error));
        return { name: label, assertions: 1, error: String(error) };
    }
});
const total = checks.length, failed = errors.length, passed = runner.__psideDiscover ? 0 : total - failed;
runner.__psideTests = { status: failed ? "failed" : "passed", passed, failed, total, assertions: total,
    suites: [{ name, checks, passed, total, assertions: total, ms: 0 }], errors, ms: 0 };
