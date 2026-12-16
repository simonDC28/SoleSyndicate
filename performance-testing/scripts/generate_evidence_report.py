import json
from pathlib import Path

import matplotlib.pyplot as plt


ROOT = Path(__file__).resolve().parents[2]
EVIDENCE = ROOT / "performance-testing" / "evidence"
REPORT = ROOT / "performance-testing"

CONDITIONS = ["Baseline", "Load", "Stress"]
FILES = ["baseline-summary.json", "load-summary.json", "stress-summary.json"]


def load_metrics(name):
    data = json.loads((EVIDENCE / name).read_text(encoding="utf-8"))
    metrics = data["metrics"]
    duration = metrics["http_req_duration"]
    requests = metrics["http_reqs"]
    failed = metrics["http_req_failed"]
    checks = metrics["checks"]
    return {
        "vus": metrics["vus"]["value"],
        "requests": requests["count"],
        "throughput": requests["rate"],
        "avg": duration["avg"],
        "min": duration["min"],
        "p50": duration["p(50)"],
        "p95": duration["p(95)"],
        "p99": duration["p(99)"],
        "max": duration["max"],
        "error_rate": failed["value"] * 100,
        "business_checks": checks["value"] * 100,
        "threshold_pass": (
            duration["thresholds"]["p(95)<2000"]
            and failed["thresholds"]["rate<0.01"]
            and checks["thresholds"]["rate>0.99"]
        ),
    }


def plot_comparison(rows):
    avg = [row["avg"] for row in rows]
    p95 = [row["p95"] for row in rows]
    throughput = [row["throughput"] for row in rows]
    errors = [row["error_rate"] for row in rows]

    plt.style.use("seaborn-v0_8")
    fig, ax = plt.subplots(figsize=(8, 5))
    x = range(len(CONDITIONS))
    ax.bar([v - 0.18 for v in x], avg, width=0.36, label="Average")
    ax.bar([v + 0.18 for v in x], p95, width=0.36, label="p95")
    ax.set_xticks(list(x), CONDITIONS)
    ax.set_ylabel("Response time (ms)")
    ax.set_title("SoleSyndicate Response Time Comparison")
    ax.legend()
    ax.grid(axis="y", alpha=0.25)
    fig.tight_layout()
    fig.savefig(EVIDENCE / "response-time-comparison.png", dpi=180)
    plt.close(fig)

    fig, ax = plt.subplots(figsize=(8, 5))
    ax.plot(CONDITIONS, throughput, marker="o", linewidth=2)
    ax.set_ylabel("Requests per second")
    ax.set_title("SoleSyndicate Throughput Comparison")
    ax.grid(alpha=0.25)
    fig.tight_layout()
    fig.savefig(EVIDENCE / "throughput-comparison.png", dpi=180)
    plt.close(fig)

    fig, ax = plt.subplots(figsize=(8, 5))
    ax.plot(CONDITIONS, errors, marker="o", linewidth=2, color="#b91c1c")
    ax.set_ylim(bottom=0)
    ax.set_ylabel("HTTP error rate (%)")
    ax.set_title("SoleSyndicate Error Rate Comparison")
    ax.grid(alpha=0.25)
    fig.tight_layout()
    fig.savefig(EVIDENCE / "error-rate-comparison.png", dpi=180)
    plt.close(fig)


def main():
    rows = [load_metrics(filename) for filename in FILES]
    plot_comparison(rows)

    csv_lines = [
        "metric,baseline,expected_load,controlled_stress",
        f"virtual_users,{rows[0]['vus']},{rows[1]['vus']},{rows[2]['vus']}",
        f"total_http_requests,{rows[0]['requests']},{rows[1]['requests']},{rows[2]['requests']}",
        f"average_response_ms,{rows[0]['avg']:.2f},{rows[1]['avg']:.2f},{rows[2]['avg']:.2f}",
        f"minimum_response_ms,{rows[0]['min']:.2f},{rows[1]['min']:.2f},{rows[2]['min']:.2f}",
        f"maximum_response_ms,{rows[0]['max']:.2f},{rows[1]['max']:.2f},{rows[2]['max']:.2f}",
        f"p50_response_ms,{rows[0]['p50']:.2f},{rows[1]['p50']:.2f},{rows[2]['p50']:.2f}",
        f"p95_response_ms,{rows[0]['p95']:.2f},{rows[1]['p95']:.2f},{rows[2]['p95']:.2f}",
        f"p99_response_ms,{rows[0]['p99']:.2f},{rows[1]['p99']:.2f},{rows[2]['p99']:.2f}",
        f"throughput_rps,{rows[0]['throughput']:.3f},{rows[1]['throughput']:.3f},{rows[2]['throughput']:.3f}",
        f"http_error_rate_percent,{rows[0]['error_rate']:.2f},{rows[1]['error_rate']:.2f},{rows[2]['error_rate']:.2f}",
        f"business_checks_percent,{rows[0]['business_checks']:.2f},{rows[1]['business_checks']:.2f},{rows[2]['business_checks']:.2f}",
    ]
    (EVIDENCE / "performance-results.csv").write_text("\n".join(csv_lines) + "\n", encoding="utf-8")

    recovery = json.loads((EVIDENCE / "recovery-summary.json").read_text(encoding="utf-8"))
    recovery_duration = recovery["metrics"]["http_req_duration"]
    recovery_failed = recovery["metrics"]["http_req_failed"]
    recovery_checks = recovery["metrics"]["checks"]
    recovery_text = (
        "## Post-stress recovery\n\n"
        f"- Virtual users: 1\n"
        f"- HTTP requests: {recovery['metrics']['http_reqs']['count']}\n"
        f"- Average response time: {recovery_duration['avg']:.2f} ms\n"
        f"- p95 response time: {recovery_duration['p(95)']:.2f} ms\n"
        f"- Throughput: {recovery['metrics']['http_reqs']['rate']:.3f} requests/s\n"
        f"- HTTP error rate: {recovery_failed['value'] * 100:.2f}%\n"
        f"- Business correctness checks: {recovery_checks['value'] * 100:.2f}%\n"
    )
    (EVIDENCE / "recovery-summary.md").write_text(recovery_text, encoding="utf-8")

    print("Generated graphs, CSV, and recovery summary.")


if __name__ == "__main__":
    main()
