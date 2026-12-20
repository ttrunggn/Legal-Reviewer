"""Build the sample DOCX (and PDF via LibreOffice) from the plain-text sources in samples/src.

Markers at the start of a line:
  #TITLE  bold, centered, large     #CENTER centered
  #H      bold heading              #PAGEBREAK page break
Usage: python3 scripts/make_samples.py   (run from the project root)
"""
import glob, os, subprocess, sys
from docx import Document
from docx.shared import Pt
from docx.enum.text import WD_ALIGN_PARAGRAPH, WD_BREAK

root = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
src_dir = os.path.join(root, "samples", "src")
out_dir = os.path.join(root, "samples")

for src in sorted(glob.glob(os.path.join(src_dir, "*.txt"))):
    name = os.path.splitext(os.path.basename(src))[0]
    doc = Document()
    style = doc.styles["Normal"]
    style.font.name = "Times New Roman"
    style.font.size = Pt(11)
    with open(src, encoding="utf-8") as f:
        for line in f.read().splitlines():
            if not line.strip():
                continue
            if line.startswith("#PAGEBREAK"):
                doc.add_paragraph().add_run().add_break(WD_BREAK.PAGE)
                continue
            for marker in ("#TITLE ", "#CENTER ", "#H "):
                if line.startswith(marker):
                    text = line[len(marker):]
                    p = doc.add_paragraph()
                    run = p.add_run(text)
                    if marker != "#CENTER ":
                        run.bold = True
                    if marker in ("#TITLE ", "#CENTER "):
                        p.alignment = WD_ALIGN_PARAGRAPH.CENTER
                    if marker == "#TITLE ":
                        run.font.size = Pt(14)
                    break
            else:
                p = doc.add_paragraph(line)
                p.alignment = WD_ALIGN_PARAGRAPH.JUSTIFY
    docx_path = os.path.join(out_dir, name + ".docx")
    doc.save(docx_path)
    print("wrote", docx_path)
    if "--no-pdf" not in sys.argv:
        subprocess.run(["soffice", "--headless", "--convert-to", "pdf", "--outdir", out_dir, docx_path],
                       check=True, capture_output=True, timeout=180)
        print("wrote", os.path.join(out_dir, name + ".pdf"))
