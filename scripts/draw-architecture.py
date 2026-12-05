# Draws docs/architecture.svg (README and report). Run: python scripts/draw-architecture.py
# For the report PNG: render the SVG with a browser at 2x (see report/build_report.py).
from pathlib import Path
from xml.sax.saxutils import escape

W, H = 1280, 540
ACCENT, INK, MUTED = "#27215B", "#1F2328", "#57606A"
FILL, TINT, LINE = "#F6F7F9", "#ECEBF5", "#C9CDD3"
out = []


def text(x, y, s, size=20, weight="normal", color=INK, anchor="start"):
    out.append(f'<text x="{x}" y="{y}" font-size="{size}" font-weight="{weight}" fill="{color}" '
               f'text-anchor="{anchor}">{escape(s)}</text>')


def box(x, y, w, h, title, lines=(), fill=FILL, stroke=LINE, title_color=ACCENT, size=19):
    out.append(f'<rect x="{x}" y="{y}" width="{w}" height="{h}" rx="12" fill="{fill}" stroke="{stroke}" stroke-width="2"/>')
    text(x + 18, y + 32, title, size=21, weight="bold", color=title_color)
    for i, line in enumerate(lines):
        text(x + 18, y + 62 + i * 26, line, size=size, color=INK)


def step(cx, cy, n):
    out.append(f'<circle cx="{cx}" cy="{cy}" r="14" fill="{ACCENT}"/>')
    text(cx, cy + 6, str(n), size=17, weight="bold", color="#FFFFFF", anchor="middle")


def arrow(x1, y1, x2, y2, dashed=False):
    dash = ' stroke-dasharray="7 6"' if dashed else ""
    out.append(f'<line x1="{x1}" y1="{y1}" x2="{x2}" y2="{y2}" stroke="{ACCENT}" stroke-width="2.5"{dash} '
               f'marker-end="url(#head)"/>')


# ---- boxes
box(20, 70, 230, 400, "User's browser", [
    "Pick a file",
    "SHA-256 computed",
    "on this machine",
    "",
    "The file itself is",
    "never uploaded",
    "",
    "Later: drop any",
    "copy to verify it",
])

out.append(f'<rect x="370" y="20" width="410" height="500" rx="16" fill="#FFFFFF" stroke="{ACCENT}" stroke-width="2.5"/>')
text(390, 54, "SentinelProof server (Next.js API)", size=21, weight="bold", color=ACCENT)
box(392, 74, 366, 118, "Registration queue", ["One write at a time; checks the", "returned checksum = our hash"], fill=TINT)
box(392, 222, 366, 92, "PostgreSQL", ["Assets, versions, history. No files"])
box(392, 344, 366, 152, "Independent proof module", [
    "Recomputes SHA-256 over the",
    "canonical record (JCS) and compares",
    "it with the on-chain checksum",
], fill=TINT)

box(950, 70, 310, 150, "Compellio Registry API", ["DCAP.Web v0.0.9", "POST, PUT, GET /api/v1/TAR", "TAR id, version, checksum"])
box(950, 330, 310, 150, "Blockchain (local Anvil)", ["Chain id 31337", "One TAR contract per record", "getChecksum(version − 1)"])

# ---- flows
arrow(250, 130, 386, 130)
step(318, 100, 1); text(318, 162, "fingerprint", size=17, color=MUTED, anchor="middle")
text(318, 182, "+ metadata", size=17, color=MUTED, anchor="middle")

arrow(758, 130, 944, 130)
step(865, 100, 2); text(865, 162, "canonical", size=17, color=MUTED, anchor="middle")
text(865, 182, "JSON record", size=17, color=MUTED, anchor="middle")

arrow(1105, 220, 1105, 324)
step(1075, 272, 3); text(1120, 266, "checksum", size=17, color=MUTED)
text(1120, 286, "anchored", size=17, color=MUTED)

arrow(758, 372, 944, 205)
step(905, 300, 4); text(888, 236, "read record", size=17, color=MUTED, anchor="end")

arrow(758, 440, 944, 440)
step(865, 410, 5); text(865, 470, "read checksum", size=17, color=MUTED, anchor="middle")
text(865, 490, "directly", size=17, color=MUTED, anchor="middle")

arrow(392, 440, 256, 440)
step(318, 410, 6); text(318, 470, "outcome +", size=17, color=MUTED, anchor="middle")
text(318, 490, "proof steps", size=17, color=MUTED, anchor="middle")

# queue and proof module both use the database
arrow(575, 192, 575, 218, dashed=True)
arrow(575, 314, 575, 340, dashed=True)

svg = (
    f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {W} {H}" width="{W}" height="{H}" '
    f'font-family="Arial, Helvetica, sans-serif">'
    f'<defs><marker id="head" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">'
    f'<path d="M0,0 L10,5 L0,10 z" fill="{ACCENT}"/></marker></defs>'
    f'<rect width="{W}" height="{H}" fill="#FFFFFF"/>' + "".join(out) + "</svg>\n"
)
target = Path(__file__).resolve().parent.parent / "docs" / "architecture.svg"
target.write_text(svg, encoding="utf-8")
print("wrote", target)
