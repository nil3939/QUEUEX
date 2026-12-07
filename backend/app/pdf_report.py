from __future__ import annotations

import io
import uuid
from datetime import datetime, timezone
from typing import Any

from reportlab.graphics.charts.barcharts import VerticalBarChart
from reportlab.graphics.shapes import Drawing, Rect, String
from reportlab.lib import colors
from reportlab.lib.pagesizes import A4
from reportlab.lib.styles import ParagraphStyle, getSampleStyleSheet
from reportlab.lib.units import mm
from reportlab.platypus import (
    PageBreak,
    Paragraph,
    SimpleDocTemplate,
    Spacer,
    Table,
    TableStyle,
)

from .engine import SimulationEngine
from .recommender import run_recommendation

TEAL = colors.HexColor("#147D72")
TEAL_SOFT = colors.HexColor("#E6F3EF")
AMBER = colors.HexColor("#B96D2C")
CORAL = colors.HexColor("#B94D55")
CHARCOAL = colors.HexColor("#292D2B")
MUTED = colors.HexColor("#73766F")
BORDER = colors.HexColor("#E5DED1")
IVORY = colors.HexColor("#F6F3EC")


def _draw_page_chrome(canvas, doc) -> None:
    canvas.saveState()
    w, h = A4
    canvas.setStrokeColor(BORDER)
    canvas.setLineWidth(0.6)
    canvas.line(18 * mm, 14 * mm, w - 18 * mm, 14 * mm)
    canvas.setFont("Helvetica", 8)
    canvas.setFillColor(MUTED)
    canvas.drawString(18 * mm, 9 * mm, "QueueX V3 — Dept. of CSE, International Islamic University Chittagong · Simulation Report")
    canvas.drawRightString(w - 18 * mm, 9 * mm, f"Page {doc.page}")
    canvas.restoreState()


def _make_bar_chart(title: str, labels: list[str], series: list[list[float]], series_colors: list) -> Drawing:
    d = Drawing(470, 155)
    d.add(String(0, 142, title, fontName="Helvetica-Bold", fontSize=9.5, fillColor=CHARCOAL))
    bc = VerticalBarChart()
    bc.x = 34
    bc.y = 24
    bc.height = 105
    bc.width = 420
    bc.data = series
    bc.categoryAxis.categoryNames = labels
    bc.categoryAxis.labels.fontSize = 8
    bc.valueAxis.labels.fontSize = 8
    bc.valueAxis.valueMin = 0
    bc.strokeColor = BORDER
    for idx, col in enumerate(series_colors):
        bc.bars[idx].fillColor = col
    d.add(bc)
    return d


def _make_gantt_drawing(gantt_segments: list[dict[str, Any]], workers: list[str], max_tick: int) -> Drawing:
    height = max(70, 26 + len(workers) * 20)
    d = Drawing(470, height)
    d.add(String(0, height - 12, "Gantt Execution Timeline (Actual Engine Segments)", fontName="Helvetica-Bold", fontSize=9.5, fillColor=CHARCOAL))
    span = max(1, max_tick)
    x0 = 42
    bar_w = 415
    for idx, wid in enumerate(workers):
        y = height - 32 - idx * 20
        d.add(String(0, y + 3, wid, fontName="Helvetica-Bold", fontSize=8, fillColor=MUTED))
        d.add(Rect(x0, y, bar_w, 13, fillColor=IVORY, strokeColor=BORDER, strokeWidth=0.5))
        for seg in gantt_segments:
            if seg["worker_id"] != wid:
                continue
            sx = x0 + (seg["start_tick"] / span) * bar_w
            sw = max(2.0, ((seg["end_tick"] - seg["start_tick"]) / span) * bar_w)
            fill = CORAL if seg.get("is_emergency") else TEAL
            d.add(Rect(sx, y + 1, sw, 11, fillColor=fill, strokeColor=colors.white, strokeWidth=0.3))
    return d


def generate_simulation_pdf_report(engine: SimulationEngine, title: str = "QueueX Scheduling Experiment Report") -> tuple[bytes, str]:
    """Generate a factual A4 academic PDF report strictly from backend engine data.
    Never fabricates metrics or conclusions."""
    snap = engine.build_snapshot()
    report_id = f"QX-{str(uuid.uuid4())[:8].upper()}"
    generated_at = datetime.now(timezone.utc).strftime("%Y-%m-%d %H:%M UTC")

    # Run deterministic comparison across all policies on the exact same source workload
    rec = run_recommendation(engine.config, objective="balanced", source_workload=engine.source_workload, include_asps_v3=True)
    comparison = rec.get("comparison", [])

    buf = io.BytesIO()
    doc = SimpleDocTemplate(
        buf,
        pagesize=A4,
        leftMargin=18 * mm,
        rightMargin=18 * mm,
        topMargin=18 * mm,
        bottomMargin=20 * mm,
        title=title,
        author="QueueX Operating Systems Platform",
    )

    styles = getSampleStyleSheet()
    h1 = ParagraphStyle("QXH1", parent=styles["Heading1"], fontSize=18, textColor=TEAL, spaceAfter=8)
    h2 = ParagraphStyle("QXH2", parent=styles["Heading2"], fontSize=12, textColor=CHARCOAL, spaceBefore=10, spaceAfter=5)
    body = ParagraphStyle("QXBody", parent=styles["BodyText"], fontSize=9.5, textColor=CHARCOAL, leading=13.5, spaceAfter=6)
    small = ParagraphStyle("QXSmall", parent=styles["BodyText"], fontSize=8.2, textColor=MUTED, leading=11)

    story: list[Any] = []

    # ---- COVER PAGE ----
    story.append(Spacer(1, 24 * mm))
    logo_box = Drawing(60, 26)
    logo_box.add(Rect(0, 0, 44, 24, rx=5, ry=5, fillColor=TEAL, strokeColor=TEAL))
    logo_box.add(String(12, 8, "QX", fontName="Helvetica-Bold", fontSize=13, fillColor=colors.white))
    story.append(logo_box)
    story.append(Spacer(1, 6 * mm))
    story.append(Paragraph("QueueX Operating Systems Simulation Report", ParagraphStyle("CoverT", parent=h1, fontSize=22, textColor=CHARCOAL)))
    story.append(Paragraph(title, ParagraphStyle("CoverSub", parent=h2, fontSize=13, textColor=TEAL)))
    story.append(Spacer(1, 8 * mm))

    meta_table = Table(
        [
            ["Report ID", report_id],
            ["Generated Date", generated_at],
            ["Developed By", "Rudra Arindom Niloy, Ifthekar Uddin Jewel, Raihan Mostafa Ohi"],
            ["Institution", "Department of Computer Science and Engineering, International Islamic University Chittagong"],
            ["Simulation ID", engine.simulation_id],
            ["Active Policy / Mode", f"{snap.config.policy} · {snap.config.mode} (Seed {snap.config.seed})"],
        ],
        colWidths=[48 * mm, 120 * mm],
    )
    meta_table.setStyle(
        TableStyle(
            [
                ("BACKGROUND", (0, 0), (0, -1), IVORY),
                ("TEXTCOLOR", (0, 0), (0, -1), MUTED),
                ("FONTNAME", (0, 0), (0, -1), "Helvetica-Bold"),
                ("FONTSIZE", (0, 0), (-1, -1), 9),
                ("GRID", (0, 0), (-1, -1), 0.5, BORDER),
                ("PADDING", (0, 0), (-1, -1), 6),
            ]
        )
    )
    story.append(meta_table)
    story.append(Spacer(1, 12 * mm))
    story.append(
        Paragraph(
            "Disclaimer: Simulation only — packet traffic, bandwidth, workers, bounded buffer slots, "
            "memory frames, and disk tracks are virtual models executed in the Python FastAPI engine.",
            small,
        )
    )
    story.append(PageBreak())

    # ---- SECTION 1: EXECUTIVE SUMMARY ----
    story.append(Paragraph("1. Executive Summary", h1))
    policies_list = ", ".join(r["policy"] for r in comparison) if comparison else snap.config.policy
    best_pol = rec.get("recommended_policy") or snap.config.policy
    story.append(
        Paragraph(
            f"This report documents a reproducible Operating Systems scheduling experiment executed on QueueX "
            f"using seed <b>{snap.config.seed}</b>, <b>{snap.config.workload_size}</b> packets, "
            f"<b>{snap.config.users}</b> simulated producers, <b>{snap.config.bandwidth_mbps} Mbps</b> bandwidth "
            f"({snap.slot_layout.total_slots} total slots: {snap.slot_layout.reserved_slots} EMG + {snap.slot_layout.normal_slots} normal), "
            f"and <b>{snap.config.workers} + 1 Reserved</b> workers.",
            body,
        )
    )
    story.append(
        Paragraph(
            f"<b>Algorithms Evaluated:</b> {policies_list}.<br/>"
            f"<b>Primary Measured Finding:</b> {rec.get('why_recommended', 'Single-run snapshot recorded.')}",
            body,
        )
    )

    # ---- SECTION 2: CONFIGURATION ----
    story.append(Paragraph("2. Simulation Configuration", h2))
    cfg_rows = [
        ["Parameter", "Value", "Parameter", "Value"],
        ["Producers (Users)", str(snap.config.users), "Packet Count", str(snap.config.workload_size)],
        ["Bandwidth", f"{snap.config.bandwidth_mbps} Mbps", "Buffer Capacity", f"{snap.slot_layout.total_slots} ({snap.slot_layout.reserved_slots} EMG / {snap.slot_layout.normal_slots} Normal)"],
        ["Workers", f"{snap.config.workers} + 1 Reserved", "Active Policy", snap.config.policy],
        ["Random Seed", str(snap.config.seed), "Simulation Mode", snap.config.mode],
    ]
    cfg_t = Table(cfg_rows, colWidths=[38 * mm, 46 * mm, 38 * mm, 46 * mm])
    cfg_t.setStyle(
        TableStyle(
            [
                ("BACKGROUND", (0, 0), (-1, 0), TEAL),
                ("TEXTCOLOR", (0, 0), (-1, 0), colors.white),
                ("FONTNAME", (0, 0), (-1, 0), "Helvetica-Bold"),
                ("FONTSIZE", (0, 0), (-1, -1), 8.5),
                ("GRID", (0, 0), (-1, -1), 0.5, BORDER),
                ("ROWBACKGROUNDS", (0, 1), (-1, -1), [colors.white, IVORY]),
                ("PADDING", (0, 0), (-1, -1), 5),
            ]
        )
    )
    story.append(cfg_t)

    # ---- SECTION 3: ALGORITHM COMPARISON ----
    story.append(Paragraph("3. Algorithm Comparison (Identical Seeded Workload)", h2))
    comp_rows = [["Policy", "Avg Wait", "Turnaround", "Throughput", "Drops", "Miss %", "Jain's", "Util %", "Score"]]
    for r in comparison:
        comp_rows.append(
            [
                r["policy"],
                f"{r['avg_wait']:.1f}",
                f"{r['avg_turnaround']:.1f}",
                f"{r['throughput']:.3f}",
                str(r["dropped"]),
                f"{r['deadline_miss_rate']:.1f}%",
                f"{r['jains_fairness']:.3f}",
                f"{r['worker_utilization']:.1f}%",
                f"{r['combined_score']:.2f}",
            ]
        )
    comp_t = Table(comp_rows, colWidths=[22 * mm, 17 * mm, 21 * mm, 21 * mm, 14 * mm, 17 * mm, 16 * mm, 17 * mm, 18 * mm])
    comp_t.setStyle(
        TableStyle(
            [
                ("BACKGROUND", (0, 0), (-1, 0), TEAL),
                ("TEXTCOLOR", (0, 0), (-1, 0), colors.white),
                ("FONTNAME", (0, 0), (-1, 0), "Helvetica-Bold"),
                ("FONTSIZE", (0, 0), (-1, -1), 8),
                ("GRID", (0, 0), (-1, -1), 0.4, BORDER),
                ("ROWBACKGROUNDS", (0, 1), (-1, -1), [colors.white, IVORY]),
                ("ALIGN", (1, 1), (-1, -1), "RIGHT"),
                ("PADDING", (0, 0), (-1, -1), 4),
            ]
        )
    )
    story.append(comp_t)
    story.append(Spacer(1, 4 * mm))

    # ---- SECTION 4: VISUAL ANALYTICS ----
    story.append(Paragraph("4. Visual Analytics", h2))
    if comparison:
        pol_labels = [r["policy"] for r in comparison]
        story.append(
            _make_bar_chart(
                "Average Waiting Time & Turnaround Time by Policy (ticks)",
                pol_labels,
                [[r["avg_wait"] for r in comparison], [r["avg_turnaround"] for r in comparison]],
                [TEAL, AMBER],
            )
        )
        story.append(Spacer(1, 3 * mm))
        story.append(
            _make_bar_chart(
                "Deadline Miss Rate (%) & Drop Rate (%) by Policy",
                pol_labels,
                [[r["deadline_miss_rate"] for r in comparison], [r["drop_rate"] for r in comparison]],
                [AMBER, CORAL],
            )
        )
        story.append(Spacer(1, 3 * mm))

    if snap.gantt:
        worker_ids = [w.worker_id for w in snap.workers]
        story.append(
            _make_gantt_drawing(
                [g.model_dump() for g in snap.gantt],
                worker_ids,
                max(10, snap.tick),
            )
        )

    story.append(PageBreak())

    # ---- SECTION 5: PACKET ANALYSIS ----
    story.append(Paragraph("5. Packet Analysis & Scheduler Decisions", h1))
    story.append(
        Paragraph(
            f"Current Run Snapshot ({snap.config.policy}, tick {snap.tick}): "
            f"<b>{snap.metrics.completed}</b> completed ({snap.metrics.on_time} on-time, {snap.metrics.deadline_miss} missed), "
            f"<b>{snap.metrics.dropped}</b> dropped, <b>{snap.metrics.starved_count}</b> starved (>25t wait), "
            f"Emergency Lane {'Active' if snap.emergency.active else 'Inactive'} "
            f"(trigger: {snap.emergency.trigger_packet_id or 'None'}).",
            body,
        )
    )

    decisions = engine.get_decisions(limit=12)
    if decisions:
        dec_rows = [["Tick", "Worker", "Selected", "Policy", "Score", "Decision Summary"]]
        for d in decisions:
            dec_rows.append(
                [
                    str(d["tick"]),
                    d["worker_id"],
                    d["selected_packet_id"],
                    d["policy"],
                    f"{d['final_score']:.1f}" if d.get("final_score") is not None else "—",
                    Paragraph(str(d["why_above_others"])[:120], small),
                ]
            )
        dec_t = Table(dec_rows, colWidths=[12 * mm, 16 * mm, 18 * mm, 20 * mm, 14 * mm, 88 * mm])
        dec_t.setStyle(
            TableStyle(
                [
                    ("BACKGROUND", (0, 0), (-1, 0), TEAL_SOFT),
                    ("TEXTCOLOR", (0, 0), (-1, 0), CHARCOAL),
                    ("FONTNAME", (0, 0), (-1, 0), "Helvetica-Bold"),
                    ("FONTSIZE", (0, 0), (-1, -1), 7.8),
                    ("GRID", (0, 0), (-1, -1), 0.4, BORDER),
                    ("VALIGN", (0, 0), (-1, -1), "TOP"),
                    ("PADDING", (0, 0), (-1, -1), 4),
                ]
            )
        )
        story.append(dec_t)
    else:
        story.append(Paragraph("Run the simulation before exporting to populate per-tick scheduler decision logs.", small))

    # ---- SECTION 6: CONCLUSION ----
    story.append(Paragraph("6. Factual Conclusion", h2))
    story.append(
        Paragraph(
            f"On this deterministic workload (seed {snap.config.seed}, {snap.config.workload_size} packets), "
            f"<b>{best_pol}</b> achieved the strongest balanced performance. "
            + " ".join(rec.get("tradeoffs", [])),
            body,
        )
    )

    # ---- SECTION 7: LIMITATIONS ----
    story.append(Paragraph("7. Limitations & Educational Scope", h2))
    story.append(
        Paragraph(
            "All metrics in this report are measured from QueueX's discrete-tick Python simulation model. "
            "Burst lengths are known at generation (required for SJF/ASPS evaluation), ticks represent "
            "logical 1-second intervals, and buffer slots/memory frames/disk tracks are virtual educational "
            "abstractions rather than physical hardware resources.",
            body,
        )
    )

    doc.build(story, onFirstPage=_draw_page_chrome, onLaterPages=_draw_page_chrome)
    return buf.getvalue(), report_id
