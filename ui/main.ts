type Phase = (message: string) => void;
interface Plugin {
    call(method: "check", args: { image: Uint8Array }): Promise<boolean>;
}
interface Engine {
    check(file: File, options: { onPhase: Phase }): Promise<boolean>;
}
let plugin: Plugin | undefined;

// CommonApi serves these modules under the caller's own origin.
const bridge = "/common/common-lib.js";
const runtime = "/common/veil/engine.mjs";
const local = ["localhost", "127.0.0.1", "[::1]"].includes(location.hostname);
async function check(file: File, onPhase: Phase): Promise<boolean> {
    if (file.size > 16 * 1024 * 1024) throw Error("Maximum image size is 16 MiB.");
    // The common-lib view bridge accepts at most 8 MiB per call.
    if (file.size > 8 * 1024 * 1024 || local) {
        const engine: Engine = await import(runtime);
        return engine.check(file, { onPhase });
    }
    onPhase("Checking both models");
    const { clientPlugin }: { clientPlugin(): Plugin } = await import(bridge);
    plugin ??= clientPlugin();
    const verdict = await plugin.call("check", { image: new Uint8Array(await file.arrayBuffer()) });
    if (typeof verdict !== "boolean") throw Error("No local verdict. Please try again.");
    return verdict;
}

function element(id: string): HTMLElement {
    const el = document.getElementById(id);
    if (!el) throw Error("Missing element " + id);
    return el;
}
let generation = 0;
let queue = Promise.resolve();
function add(files: FileList) {
    for (const file of files) {
        const row = document.createElement("li"), info = document.createElement("div");
        const name = document.createElement("span"), note = document.createElement("small");
        const verdict = document.createElement("strong");
        name.textContent = file.name || "Pasted image";
        note.textContent = (file.size / 1048576).toFixed(2) + " MiB";
        verdict.textContent = "Queued";
        info.append(name, note);
        row.append(info, verdict);
        element("list").prepend(row);
        element("results").hidden = false;
        const version = generation;
        queue = queue.then(async () => {
            if (version !== generation) return;
            const phase: Phase = text => { note.textContent = text; };
            verdict.textContent = "Checking";
            phase("Reading image");
            try {
                const pass = await check(file, phase);
                phase(pass ? "Both checks passed" : "Blocked by the image policy");
                verdict.textContent = verdict.dataset.result = pass ? "PASS" : "FAIL";
            } catch (error) {
                phase(error instanceof RangeError ? "Invalid image file." :
                    error instanceof Error ? error.message : "No local verdict. Please try again.");
                verdict.textContent = verdict.dataset.result = "ERROR";
            }
        });
    }
}
const files = element("files") as HTMLInputElement;
element("choose").onclick = () => files.click();
files.onchange = () => { if (files.files) add(files.files); files.value = ""; };
element("clear").onclick = () => {
    generation++;
    element("list").replaceChildren();
    element("results").hidden = true;
};
document.addEventListener("paste", e => { if (e.clipboardData?.files.length) add(e.clipboardData.files); });
for (const type of ["dragover", "drop", "dragleave"] as const) {
    document.addEventListener(type, e => {
        e.preventDefault();
        element("drop").classList.toggle("over", type === "dragover");
        if (type === "drop" && e.dataTransfer) add(e.dataTransfer.files);
    });
}
