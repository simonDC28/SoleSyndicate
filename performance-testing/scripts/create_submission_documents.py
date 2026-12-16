from pathlib import Path

from docx import Document
from docx.shared import Inches
from reportlab.lib.pagesizes import A4
from reportlab.lib.styles import getSampleStyleSheet
from reportlab.lib.units import inch
from reportlab.platypus import Image, Paragraph, SimpleDocTemplate, Spacer, Table, TableStyle
from reportlab.lib import colors


ROOT = Path(__file__).resolve().parents[2]
EVIDENCE = ROOT / "performance-testing" / "evidence"
OUTPUT = ROOT / "performance-testing"

TABLE = [
    ["Metric", "Baseline", "Load", "Stress"],
    ["Virtual users", "1", "5", "10"],
    ["HTTP requests", "47", "241", "486"],
    ["Average (ms)", "283.81", "247.52", "226.33"],
    ["Minimum (ms)", "161.05", "158.05", "148.12"],
    ["Maximum (ms)", "500.60", "592.47", "742.39"],
    ["p50 (ms)", "282.95", "230.07", "215.48"],
    ["p95 (ms)", "413.15", "415.21", "334.84"],
    ["p99 (ms)", "469.48", "499.32", "469.39"],
    ["Throughput (req/s)", "0.772", "3.940", "7.945"],
    ["HTTP error rate", "0%", "0%", "0%"],
    ["Business checks", "100%", "100%", "100%"],
    ["Threshold status", "Passed", "Passed", "Passed"],
]


def create_docx():
    document = Document()
    document.add_heading("SoleSyndicate Performance Test Report", 0)
    document.add_heading("Test Summary", level=1)
    document.add_paragraph(
        "Test date: 10 December 2026. Tool: Grafana k6 v2.4.0. "
        "Workflow: read the SoleSyndicate listings table through Supabase/PostgREST."
    )
    document.add_paragraph(
        "The baseline, expected-load, and controlled-stress tests were all successful "
        "and passed the configured p95, HTTP error, and business-check thresholds."
    )

    table = document.add_table(rows=1, cols=4)
    table.style = "Table Grid"
    for index, value in enumerate(TABLE[0]):
        table.rows[0].cells[index].text = value
    for row in TABLE[1:]:
        cells = table.add_row().cells
        for index, value in enumerate(row):
            cells[index].text = value

    document.add_heading("Post-Stress Recovery", level=1)
    document.add_paragraph(
        "A 1-VU 10-second recovery smoke test completed 7 successful requests, "
        "with 364.25 ms average response time, 462.60 ms p95, 0% HTTP errors, "
        "and 100% business-check success."
    )

    document.add_heading("Graphs", level=1)
    for filename, title in [
        ("response-time-comparison.png", "Response Time"),
        ("throughput-comparison.png", "Throughput"),
        ("error-rate-comparison.png", "Error Rate"),
    ]:
        document.add_heading(title, level=2)
        document.add_picture(str(EVIDENCE / filename), width=Inches(6.2))

    document.add_heading("Conclusion", level=1)
    document.add_paragraph(
        "No confirmed capacity bottleneck was observed under the approved 10-VU stress "
        "test. Throughput increased while p95 stayed below 2,000 ms and no requests failed."
    )
    document.add_paragraph(
        "This is not a general production capacity conclusion because the tested dataset "
        "contained 1 listing record and database/APM monitoring was not available."
    )
    document.add_paragraph(
        "Recommended next step: rerun the 1/5/10-VU tests with a representative dataset, "
        "database query plans, Supabase logs, CPU/memory monitoring, and browser evidence."
    )

    document.save(OUTPUT / "SoleSyndicate_Performance_Test_Report.docx")


def create_pdf():
    styles = getSampleStyleSheet()
    story = [
        Paragraph("SoleSyndicate Performance Test Report", styles["Title"]),
        Spacer(1, 12),
        Paragraph(
            "Test date: 10 December 2026. Tool: Grafana k6 v2.4.0.",
            styles["Normal"],
        ),
        Spacer(1, 12),
    ]

    table = Table(TABLE)
    table.setStyle(TableStyle([
        ("BACKGROUND", (0, 0), (-1, 0), colors.HexColor("#111111")),
        ("TEXTCOLOR", (0, 0), (-1, 0), colors.white),
        ("GRID", (0, 0), (-1, -1), 0.5, colors.grey),
        ("FONTNAME", (0, 0), (-1, 0), "Helvetica-Bold"),
        ("ALIGN", (1, 1), (-1, -1), "RIGHT"),
        ("FONTSIZE", (0, 0), (-1, -1), 8),
    ]))
    story.extend([table, Spacer(1, 12)])

    for filename in [
        "response-time-comparison.png",
        "throughput-comparison.png",
        "error-rate-comparison.png",
    ]:
        story.append(Image(str(EVIDENCE / filename), width=6.4 * inch, height=4.0 * inch))
        story.append(Spacer(1, 10))

    story.extend([
        Paragraph("Post-Stress Recovery", styles["Heading2"]),
        Paragraph(
            "The 1-VU recovery smoke test completed 7 successful requests with "
            "364.25 ms average, 462.60 ms p95, 0% errors, and 100% correctness.",
            styles["Normal"],
        ),
        Paragraph("Conclusion", styles["Heading2"]),
        Paragraph(
            "No confirmed capacity bottleneck was observed under the approved 10-VU "
            "test. p95 stayed below 2,000 ms, throughput increased, and no requests failed.",
            styles["Normal"],
        ),
        Spacer(1, 6),
        Paragraph(
            "Limitations: one listing record, shared local load generator, no database/APM "
            "monitoring, and no browser-rendering or external-AI/payment testing.",
            styles["Normal"],
        ),
    ])

    SimpleDocTemplate(
        str(OUTPUT / "SoleSyndicate_Performance_Test_Report.pdf"),
        pagesize=A4,
        rightMargin=36,
        leftMargin=36,
        topMargin=36,
        bottomMargin=36,
    ).build(story)


if __name__ == "__main__":
    create_docx()
    create_pdf()
    print("Created Word and PDF submission reports.")
