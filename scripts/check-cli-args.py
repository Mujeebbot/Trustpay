#!/usr/bin/env python3
"""Runs the rehearsal script's commands through the real Stellar CLI against a local fake RPC.
Proves the CLI can parse every argument with the built contract's interface. It does NOT execute the contract.
Needs `stellar` on PATH (or STELLAR_BIN) and a built WASM. No network, no funds."""
import base64, hashlib, json, os, pathlib, shutil, struct, subprocess, sys, tempfile, threading
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

ROOT = pathlib.Path(__file__).resolve().parent.parent
WASM = ROOT / "contracts/escrow/target/wasm32v1-none/release/escrow.wasm"
TOKEN = "CDLZFC3SYJYDZT7K67VZ75HPJVIEUVNIXF47ZG2FB2RMQQVU2HHGCYSC"
CID = "CCR35U6JXWZHGC6G3VARL566KXWVRRJHGQCOVDPWT65X5DEXN7IZGQQF"
PASS = "Test SDF Network ; September 2015"
MARK = "Error(Contract, #4)"  # returned by the fake simulation
i32 = lambda n: struct.pack(">i", n)

def raw(strkey):
    return base64.b32decode(strkey)[1:33]

def entry(key):
    kind = struct.unpack(">i", key[:4])[0]
    if kind == 0:  # account
        return i32(0) + key[4:40] + struct.pack(">qqI", 10**11, 1, 0) + i32(0) + i32(0) + i32(0) + bytes([1, 0, 0, 0]) + i32(0) + i32(0)
    code = WASM.read_bytes()
    if kind == 6:  # contract instance: the native token is a built-in asset contract, anything else is escrow
        cid = key[8:40]
        executable = i32(1) if cid == raw(TOKEN) else i32(0) + hashlib.sha256(code).digest()
        return i32(6) + i32(0) + i32(1) + cid + i32(20) + i32(1) + i32(19) + executable + i32(0)
    return i32(7) + i32(0) + key[4:36] + struct.pack(">I", len(code)) + code + bytes(-len(code) % 4)

class Rpc(BaseHTTPRequestHandler):
    def log_message(self, *a): pass
    def do_POST(self):
        q = json.loads(self.rfile.read(int(self.headers["content-length"])))
        m, p = q["method"], q.get("params") or {}
        if m == "getNetwork":
            r = {"passphrase": PASS, "protocolVersion": 27}
        elif m == "getLedgerEntries":
            r = {"latestLedger": 100, "entries": [{"key": k, "xdr": base64.b64encode(entry(base64.b64decode(k))).decode(),
                 "lastModifiedLedgerSeq": 1, "liveUntilLedgerSeq": 10**6} for k in p["keys"]]}
        elif m == "simulateTransaction":
            with open(os.environ["TXLOG"], "a") as f: f.write(p["transaction"] + "\n")
            r = {"latestLedger": 100, "error": "HostError: " + MARK}
        else:
            r = {}
        body = json.dumps({"jsonrpc": "2.0", "id": q["id"], "result": r}).encode()
        self.send_response(200); self.send_header("content-type", "application/json")
        self.send_header("content-length", str(len(body))); self.end_headers(); self.wfile.write(body)

def shim(a):
    """Stands in for `stellar` inside the rehearsal script."""
    real = os.environ["REAL_STELLAR"]
    if a[:3] == ["contract", "id", "asset"]: print(TOKEN)
    elif a[:2] == ["keys", "generate"]: sys.exit(subprocess.run([real, "keys", "generate", a[2]]).returncode)
    elif a[0] == "keys": sys.exit(subprocess.run([real, *a]).returncode)
    elif a[:2] == ["contract", "deploy"]: print(CID)
    elif a[:2] == ["contract", "fetch"]: shutil.copy(WASM, a[a.index("--out-file") + 1])
    elif a[:2] == ["contract", "invoke"]:
        cut = a.index("--"); head, tail = a[:cut], a[cut:]
        n = head.index("--network"); head[n:n + 2] = ["--rpc-url", os.environ["RPC"], "--network-passphrase", PASS]
        out = subprocess.run([real, *head, *tail], capture_output=True, text=True)
        fn = tail[1]
        if MARK not in out.stdout + out.stderr:
            sys.exit(f"ARGUMENT CHECK FAILED for {fn}:\n{out.stderr}")
        print(f"parsed: {fn}", file=sys.stderr)
        print({"get_token": TOKEN, "create": '"1"', "balance": '"0"'}.get(fn, ""))
    else: sys.exit(f"unexpected command: {a}")

def main():
    real = os.environ.get("STELLAR_BIN") or shutil.which("stellar")
    if not real or not WASM.exists(): sys.exit("Need the Stellar CLI and a built WASM.")
    tmp = pathlib.Path(tempfile.mkdtemp())
    server = ThreadingHTTPServer(("127.0.0.1", 0), Rpc)
    threading.Thread(target=server.serve_forever, daemon=True).start()
    me = pathlib.Path(__file__).resolve()
    (tmp / "stellar").write_text(f'#!/bin/sh\nexec "{sys.executable}" "{me}" --shim "$@"\n')
    (tmp / "node").write_text("#!/bin/sh\necho 'skipped: settle.mjs' >&2\n")
    for f in ("stellar", "node"): (tmp / f).chmod(0o755)
    os.environ["TXLOG"] = str(tmp / "tx.log")
    env = dict(os.environ, PATH=f"{tmp}:{os.environ['PATH']}", REAL_STELLAR=real, RPC=f"http://127.0.0.1:{server.server_port}",
               STELLAR_CONFIG_HOME=str(tmp / "cfg"), XDG_CONFIG_HOME=str(tmp / "cfg"), XDG_DATA_HOME=str(tmp / "data"), STELLAR_NO_CACHE="true")
    # Same commands, but without expected-failure assertions or the deadline wait.
    text = (ROOT / "scripts/testnet-rehearsal.sh").read_text()
    lines = [l for l in text.splitlines() if not l.startswith("while ")]
    lines.insert(next(i for i, l in enumerate(lines) if l.startswith("fetched=")), 'rejects() { shift; inv "$@" >/dev/null; }')
    (tmp / "run.sh").write_text("\n".join(lines) + "\n")
    # Output is hidden unless the check fails: the script's OK/PASS lines are meaningless against a fake RPC.
    run = subprocess.run(["bash", str(tmp / "run.sh")], cwd=ROOT, env=env, capture_output=True, text=True)
    if run.returncode: sys.exit("Argument check FAILED:\n" + run.stderr[-3000:])

    # Decode `create` and confirm the backup resolver really is an address.
    def args_of(tx):
        d = subprocess.run([real, "xdr", "decode", "--type", "TransactionEnvelope", "--output", "json"], input=tx, capture_output=True, text=True, check=True)
        return json.loads(d.stdout)["tx"]["tx"]["operations"][0]["body"]["invoke_host_function"]["host_function"]["invoke_contract"]
    creates = [c for c in map(args_of, (tmp / "tx.log").read_text().split()) if c["function_name"] == "create"]
    backup = creates[0]["args"][3]
    if len(creates[0]["args"]) != 7 or not str(backup.get("address", "")).startswith("G"): sys.exit(f"Bad backup argument: {backup}")
    print(f"Argument parsing check passed, offline, nothing executed ({len((tmp / 'tx.log').read_text().split())} invocations parsed; backup encoded as an address)")

if __name__ == "__main__":
    shim(sys.argv[2:]) if sys.argv[1:2] == ["--shim"] else main()
