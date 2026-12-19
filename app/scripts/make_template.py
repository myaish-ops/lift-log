"""Builds public/templates/lift-log-plan-template.xlsx.

Layout (read by src/domain/planRows.js):
  a shaded row with only a name = a day; the rows under it = that day's exercises,
  each with "Sets × reps" written together (3x8-10) and optional notes.

Run from the app folder:  python3 scripts/make_template.py   (needs openpyxl)
"""
from pathlib import Path

from openpyxl import Workbook
from openpyxl.styles import Alignment, Border, Font, PatternFill, Side
from openpyxl.worksheet.datavalidation import DataValidation

OUT = Path(__file__).resolve().parent.parent / "public" / "templates" / "lift-log-plan-template.xlsx"

DAYS = 6
ROWS_PER_DAY = 10
WIDTHS = {"A": 36, "B": 18, "C": 40}

INK = "1A1F1C"
MUTED = "5E6862"
HEADER_FILL = PatternFill("solid", fgColor="1F2924")
DAY_FILL = PatternFill("solid", fgColor="DDF6E7")
LINE = Side(style="thin", color="D5DBD7")
BOX = Border(bottom=LINE)

EXAMPLE = [
    ("Upper body", None, None),
    ("Incline dumbbell press", "3x8-10", "Low incline"),
    ("Pull-ups", "3 x AMRAP", None),
    ("Seated cable row", "3 sets of 12", "Rest 90 s"),
    ("Lateral raise", "3x12-15", None),
    ("Plank", "3x45 s", None),
    ("Lower body", None, None),
    ("Squat", "5x5", "Rest 3 min"),
    ("Romanian deadlift", "3x8-10", None),
    ("Walking lunges", "2x10 each leg", None),
    ("Farmer carries", "2x30-40 m", None),
]

FORMATS = [
    ("3x10", "3 sets of 10 reps"),
    ("3x8-10", "3 sets of 8 to 10 reps"),
    ("3 x AMRAP", "3 sets, as many reps as possible"),
    ("2x10 each leg", "per side"),
    ("3x45 s", "timed sets"),
    ("2x30-40 m", "distance, such as carries"),
]


def setup(ws, title, subtitle):
    for col, width in WIDTHS.items():
        ws.column_dimensions[col].width = width
    ws.merge_cells("A1:C1")
    ws["A1"] = title
    ws["A1"].font = Font(bold=True, size=16, color=INK)
    ws.row_dimensions[1].height = 28
    ws.merge_cells("A2:C2")
    ws["A2"] = subtitle
    ws["A2"].font = Font(italic=True, size=11, color=MUTED)
    ws["A2"].alignment = Alignment(wrap_text=True, vertical="top")
    ws.row_dimensions[2].height = 34
    for col, name in zip("ABC", ("Exercise", "Sets × reps", "Notes (optional)")):
        cell = ws[f"{col}3"]
        cell.value = name
        cell.font = Font(bold=True, color="FFFFFF", size=12)
        cell.fill = HEADER_FILL
        cell.alignment = Alignment(vertical="center")
    ws.row_dimensions[3].height = 24
    ws.freeze_panes = "A4"
    ws.sheet_properties.pageSetUpPr.fitToPage = True  # print one page wide
    ws.page_setup.fitToWidth = 1
    ws.page_setup.fitToHeight = 0


def day_row(ws, row, name):
    for col in "ABC":
        ws[f"{col}{row}"].fill = DAY_FILL
    ws[f"A{row}"] = name
    ws[f"A{row}"].font = Font(bold=True, size=12, color=INK)
    ws.row_dimensions[row].height = 24


def exercise_row(ws, row, values=(None, None, None)):
    for col, value in zip("ABC", values):
        cell = ws[f"{col}{row}"]
        if value is not None:
            cell.value = value
        cell.font = Font(size=12, color=INK)
        cell.border = BOX
    ws[f"B{row}"].number_format = "@"  # keeps "3x8-10" as text
    ws.row_dimensions[row].height = 21


def build() -> Path:
    wb = Workbook()

    plan = wb.active
    plan.title = "My plan"
    setup(plan, "My workout plan",
          "Type each day's name on a green row, then its exercises underneath. "
          "Delete days you don't need. See the Example sheet for ideas.")
    row = 4
    for d in range(1, DAYS + 1):
        day_row(plan, row, f"Day {d}")
        row += 1
        for _ in range(ROWS_PER_DAY):
            exercise_row(plan, row)
            row += 1
    last = row - 1

    tip = DataValidation(type="custom", formula1="TRUE", allow_blank=True, showErrorMessage=False)
    tip.promptTitle = "Sets × reps"
    tip.prompt = "e.g. 3x8-10, 3 x AMRAP, 2x10 each leg, 3x45 s"
    tip.showInputMessage = True
    plan.add_data_validation(tip)
    tip.add(f"B4:B{last}")
    plan.print_title_rows = "3:3"

    ex = wb.create_sheet("Example")
    setup(ex, "Example plan", "Lift Log reads only the My plan sheet. This one shows the layout.")
    row = 4
    for name, sets, notes in EXAMPLE:
        if sets is None:
            day_row(ex, row, name)
        else:
            exercise_row(ex, row, (name, sets, notes))
        row += 1
    # The cheat sheet sits in columns E–F, outside the three columns the import reads.
    ex.column_dimensions["D"].width = 4
    ex.column_dimensions["E"].width = 18
    ex.column_dimensions["F"].width = 34
    ex["E3"] = "You can write"
    ex["F3"] = "It means"
    for col in "EF":
        ex[f"{col}3"].font = Font(bold=True, color="FFFFFF", size=12)
        ex[f"{col}3"].fill = HEADER_FILL
    for i, (written, meaning) in enumerate(FORMATS, start=4):
        ex[f"E{i}"] = written
        ex[f"E{i}"].font = Font(size=12, color=INK)
        ex[f"E{i}"].number_format = "@"
        ex[f"F{i}"] = meaning
        ex[f"F{i}"].font = Font(size=11, color=MUTED)

    OUT.parent.mkdir(parents=True, exist_ok=True)
    wb.save(OUT)
    return OUT


if __name__ == "__main__":
    print(build())
