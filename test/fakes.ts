// A fake paperboatd and session runtime (paperboat/docs/control.md, runtime.md), for sessions.test.ts and the
// browser tests that run a cell.
import net from "node:net";

const frame = (m: object) => { const b = Buffer.from(JSON.stringify(m)); const h = Buffer.alloc(4); h.writeUInt32LE(b.length); return Buffer.concat([h, b]); };
const isChdir = (code: string) => code.includes("PAPERBOAT_PROJECT");

/** A session runtime. `fail` fails, `hang` never answers, `die` ends the process, `slow` answers after 300 ms,
 *  `figure` is a JulixPlot figure (whose SVG it prints when asked), anything else prints itself. `evals` gets every cell's code as it arrives,
 *  `dirs` the folder of each change of folder. */
export function fakeRuntime(sock: string, evals: string[], dirs: string[] = []) {
  return net.createServer((c) => {
    c.write(frame({ type: "hello", protocol: "paperboat-runtime/0", mode: "session", runtime: { name: "python", version: "3.12.16" }, ops: ["eval"] }));
    let buf = Buffer.alloc(0);
    c.on("data", (d) => {
      buf = Buffer.concat([buf, d]);
      while (buf.length >= 4 && buf.length >= 4 + buf.readUInt32LE(0)) {
        const m = JSON.parse(buf.subarray(4, 4 + buf.readUInt32LE(0)).toString());
        buf = buf.subarray(4 + buf.readUInt32LE(0));
        const code = String(m.args?.code ?? "");
        if (m.op === "eval" && !isChdir(code)) evals.push(code);
        if (m.op === "eval" && isChdir(code)) dirs.push(JSON.parse(/"PAPERBOAT_PROJECT"\], ("(?:[^"\\]|\\.)*")\)/.exec(code)![1]));
        if (code === "fail") c.write(frame({ id: m.id, ok: false, error: { type: "ValueError", message: "no" } }));
        else if (code === "hang") { /* busy */ }
        else if (code === "die") c.destroy();
        else if (code === "figure") c.write(frame({ id: m.id, ok: true, result: { data: { "text/plain": "Figure(600×450)", "application/vnd.paperboat.figure+json": '{"scene":{}}' } } }));
        else if (code.includes('MIME"image/svg+xml"')) { c.write(frame({ type: "stream", id: m.id, name: "stdout", text: "<svg/>" })); c.write(frame({ id: m.id, ok: true, result: { data: null } })); }
        else if (code === "slow") setTimeout(() => c.write(frame({ id: m.id, ok: true, result: { data: null } })), 300);
        else { c.write(frame({ type: "stream", id: m.id, name: "stdout", text: `${code}\n` })); c.write(frame({ id: m.id, ok: true, result: { data: null } })); }
      }
    });
  }).listen(sock);
}

/** paperboatd: session leases on the fake runtime; exec leases end on the first `ps` with `execLog` as their
 *  log (the nth exec lease the nth of a list, its last for the rest); `volumes` answers `volumes`. Every request lands in `calls`. */
export function fakeDaemon(sock: string, ipc: string, o: { calls: { op: string; args: any }[]; volumes?: object[]; execLog?: string | string[]; execError?: string }) {
  const leases = new Map<string, any>();
  let n = 0, execs = 0;
  return net.createServer((c) => {
    let buf = "";
    c.setEncoding("utf8");
    c.on("data", (d: string) => {
      buf += d;
      for (let i; (i = buf.indexOf("\n")) >= 0;) {
        const m = JSON.parse(buf.slice(0, i));
        buf = buf.slice(i + 1);
        o.calls.push({ op: m.op, args: m.args });
        let result: unknown = {};
        if (m.op === "acquire") {
          const id = `l-${++n}`, runtime = m.args.runtime === "julia" ? "julia@1.11.9" : "python@3.12";
          const logs = [o.execLog ?? "  Installed Example ─ v0.5.5\nMALACHITE-DONE\n"].flat(), log = m.args.mode === "exec" ? logs[Math.min(execs++, logs.length - 1)] : "Segmentation fault\n";
          leases.set(id, { id, runtime, mode: m.args.mode, owner: m.args.owner, backend: "podman", state: "running", ipc, project: m.args.project, log });
          result = leases.get(id);
        } else if (m.op === "ps") {
          result = [...leases.values()];
          for (const l of leases.values()) if (l.mode === "exec") Object.assign(l, o.execError ? { state: "failed", error: o.execError } : { state: "exited" });
        } else if (m.op === "logs") result = { text: leases.get(m.args.lease)?.log ?? "" };
        else if (m.op === "runtimes.list") result = { runtimes: [{ name: "julia", version: "1.11.9", modes: ["session", "exec"] }, { name: "python", version: "3.12", modes: ["session"] }] };
        else if (m.op === "volumes") result = o.volumes ?? [];
        else if (m.op === "release") leases.delete(m.args.lease);
        c.write(JSON.stringify({ id: m.id, ok: true, result }) + "\n");
      }
    });
  }).listen(sock);
}
