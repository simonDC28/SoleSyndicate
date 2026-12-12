"""Build the Task 7.1 table, performance-summary.csv and the Task 7.2 graphs
from the k6 --summary-export files. Only real k6 values are used; anything
missing is written as "Not Monitored" / "Not Available".

Usage (from tests/performance):
    python generate-report.py results                      # final run
    python generate-report.py results/run1-preliminary     # preliminary run
    python generate-report.py results/retest-after --before results/retest-before --phase stress   # Task 9.3
Requires: pip install matplotlib
"""
import argparse
import csv
import json
from pathlib import Path

import matplotlib

matplotlib.use("Agg")
import matplotlib.pyplot as plt  # noqa: E402

HERE = Path(__file__).resolve().parent
PHASES = [("baseline", "Baseline"), ("load", "Expected load"), ("stress", "Stress")]
NA = "Not Monitored"


def read_json(path):
    raw = path.read_bytes()
    for enc in ("utf-8-sig", "utf-16"):
        try:
            return json.loads(raw.decode(enc))
        except (UnicodeDecodeError, json.JSONDecodeError):
            continue
    raise ValueError(f"Cannot read {path}")


def duration_seconds(results_txt):
    """Actual duration from the k6 console line 'default ✓ [ 100% ] N VUs  1m0s'."""
    if not results_txt.exists():
        return "Not Available"
    for line in reversed(results_txt.read_text(encoding="utf-8", errors="ignore").splitlines()):
        if "[ 100% ]" in line and "VUs" in line:
            return line.split("VUs")[-1].strip()
    return "Not Available"


def resources(run_dir, phase):
    f = run_dir / f"resources-{phase}.csv"
    if not f.exists():
        return NA, NA
    rows = list(csv.DictReader(f.open(encoding="utf-8-sig")))
    if not rows:
        return NA, NA
    cpu = [float(r["cpu_percent"].replace(",", "")) for r in rows]
    mem = [float(r["available_memory_mb"].replace(",", "")) for r in rows]
    return (f"avg {sum(cpu)/len(cpu):.1f}%, peak {max(cpu):.1f}% (whole PC)",
            f"min available {min(mem):,.0f} MB (whole PC)")


def load_phase(run_dir, phase):
    f = run_dir / "json" / f"{phase}-summary.json"
    if not f.exists():
        return None
    m = read_json(f)["metrics"]
    d, reqs, failed, checks = m["http_req_duration"], m["http_reqs"], m["http_req_failed"], m["checks"]
    total = reqs["count"]
    failed_n = failed.get("passes", 0)  # in k6 summaries "passes" of http_req_failed = failed requests
    th = {}
    for metric in ("http_req_duration", "http_req_failed", "checks"):
        for name, failed_flag in m[metric].get("thresholds", {}).items():
            th[f"{metric} {name}"] = "FAIL" if failed_flag else "PASS"
    cpu, mem = resources(run_dir, phase)
    rows = m.get("listings_rows_returned", {})
    return {
        "Virtual users": m["vus_max"]["max"],
        "Actual test duration": duration_seconds(run_dir / f"{phase}-results.txt"),
        "Total HTTP requests": total,
        "Successful requests": total - failed_n,
        "Failed requests": failed_n,
        "Average response time (ms)": round(d["avg"], 2),
        "Minimum response time (ms)": round(d["min"], 2),
        "Maximum response time (ms)": round(d["max"], 2),
        "p50 response time (ms)": round(d.get("p(50)", d["med"]), 2),
        "p95 response time (ms)": round(d["p(95)"], 2),
        "p99 response time (ms)": round(d["p(99)"], 2),
        "Throughput (requests/sec)": round(reqs["rate"], 3),
        "HTTP error rate (%)": round(failed["value"] * 100, 2),
        "Business correctness checks (%)": round(checks["value"] * 100, 2),
        "Data received (bytes)": m.get("data_received", {}).get("count", "Not Available"),
        "Rows returned per request": round(rows["avg"], 1) if rows else "Not Available",
        "CPU utilization observations": cpu,
        "Memory utilization observations": mem,
        "Database observations": "Not Monitored (no Supabase dashboard capture)",
        "Threshold status": "ALL PASS" if all(v == "PASS" for v in th.values()) else
                            "; ".join(f"{k}: {v}" for k, v in th.items() if v == "FAIL"),
    }


def write_outputs(run_dir, data):
    labels = [lbl for key, lbl in PHASES if data.get(key)]
    keys = [key for key, _ in PHASES if data.get(key)]
    metrics = list(next(iter(data.values())).keys())

    with (run_dir / "performance-summary.csv").open("w", newline="", encoding="utf-8") as f:
        w = csv.writer(f)
        w.writerow(["metric"] + labels)
        for metric in metrics:
            w.writerow([metric] + [data[k][metric] for k in keys])

    md = ["| Performance metric | " + " | ".join(labels) + " |",
          "|---|" + "---|" * len(labels)]
    for metric in metrics:
        md.append(f"| {metric} | " + " | ".join(str(data[k][metric]) for k in keys) + " |")
    (run_dir / "performance-summary.md").write_text("\n".join(md) + "\n", encoding="utf-8")

    graphs = HERE / "evidence" / "graphs" / run_dir.name
    graphs.mkdir(parents=True, exist_ok=True)
    xl = [f"{lbl}\n({data[k]['Virtual users']} VU)" for k, lbl in zip(keys, labels)]
    plt.rcParams.update({"font.size": 10, "axes.spines.top": False, "axes.spines.right": False})

    fig, ax = plt.subplots(figsize=(7, 4))
    x = range(len(keys))
    avg = [data[k]["Average response time (ms)"] for k in keys]
    p95 = [data[k]["p95 response time (ms)"] for k in keys]
    b1 = ax.bar([i - 0.2 for i in x], avg, 0.4, label="Average", color="#4caf7a")
    b2 = ax.bar([i + 0.2 for i in x], p95, 0.4, label="p95", color="#ef8a50")
    ax.bar_label(b1, fmt="%.0f ms", fontsize=8)
    ax.bar_label(b2, fmt="%.0f ms", fontsize=8)
    ax.set_xticks(list(x), xl)
    ax.set_ylabel("Response time (ms)")
    ax.set_title("SoleSyndicate catalog workflow – response time")
    ax.legend()
    fig.tight_layout()
    fig.savefig(graphs / "response-time-comparison.png", dpi=150)
    plt.close(fig)

    fig, ax = plt.subplots(figsize=(7, 4))
    tp = [data[k]["Throughput (requests/sec)"] for k in keys]
    bars = ax.bar(xl, tp, color="#4caf7a")
    ax.bar_label(bars, fmt="%.2f req/s", fontsize=8)
    ax.set_ylabel("Throughput (requests/sec)")
    ax.set_title("SoleSyndicate catalog workflow – throughput")
    fig.tight_layout()
    fig.savefig(graphs / "throughput-comparison.png", dpi=150)
    plt.close(fig)

    fig, ax = plt.subplots(figsize=(7, 4))
    er = [data[k]["HTTP error rate (%)"] for k in keys]
    ax.plot(xl, er, marker="o", color="#d9534f")
    for i, v in enumerate(er):
        ax.annotate(f"{v:.2f}%", (i, v), textcoords="offset points", xytext=(0, 8), ha="center", fontsize=8)
    ax.axhline(1, ls="--", lw=1, color="grey")
    ax.text(len(keys) - 1, 1.05, "1% acceptance limit", ha="right", fontsize=8, color="grey")
    ax.set_ylim(0, max(5, max(er) * 1.3))
    ax.set_ylabel("HTTP error rate (%)")
    ax.set_title("SoleSyndicate catalog workflow – error rate")
    fig.tight_layout()
    fig.savefig(graphs / "error-rate-comparison.png", dpi=150)
    plt.close(fig)
    return graphs


def before_after(before_dir, after_dir, phase="load"):
    b, a = load_phase(before_dir, phase), load_phase(after_dir, phase)
    if not (b and a):
        return None
    lines = ["| Performance metric | Before improvement | After improvement | Observed change |",
             "|---|---|---|---|"]
    for metric in ["Average response time (ms)", "p95 response time (ms)", "Throughput (requests/sec)",
                   "HTTP error rate (%)", "Business correctness checks (%)", "Data received (bytes)",
                   "CPU utilization observations"]:
        bv, av = b[metric], a[metric]
        if isinstance(bv, (int, float)) and isinstance(av, (int, float)):
            if bv and ("time" in metric or "bytes" in metric):
                change = f"{(bv - av) / bv * 100:.2f}% reduction" if av <= bv else f"{(av - bv) / bv * 100:.2f}% increase"
            else:
                change = f"{(av - bv):+.3f}"
        else:
            change = "Compare manually"
        lines.append(f"| {metric} | {bv} | {av} | {change} |")
    return "\n".join(lines) + "\n"


if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    ap.add_argument("run_dir", nargs="?", default="results")
    ap.add_argument("--before", help="results folder of the run before the improvement")
    ap.add_argument("--phase", default="load", help="phase to compare with --before (default: load)")
    args = ap.parse_args()
    run_dir = (HERE / args.run_dir).resolve()
    data = {k: load_phase(run_dir, k) for k, _ in PHASES}
    data = {k: v for k, v in data.items() if v}
    if not data:
        raise SystemExit(f"No k6 summaries found in {run_dir / 'json'}")
    graphs = write_outputs(run_dir, data)
    print((run_dir / "performance-summary.md").read_text(encoding="utf-8"))
    print(f"Wrote {run_dir / 'performance-summary.csv'} and graphs in {graphs}")
    if args.before:
        table = before_after((HERE / args.before).resolve(), run_dir, args.phase)
        if table:
            (run_dir / "before-after.md").write_text(table, encoding="utf-8")
            print(table)
