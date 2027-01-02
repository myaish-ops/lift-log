"""Test-only helpers. The 2027 plan lives in tests/fixtures (it is not shipped in the app);
tests load it the way a person would: Plans → Bring yours → Spreadsheet, as a .csv file."""
import csv, json, os, tempfile

HERE = os.path.dirname(os.path.abspath(__file__))
_csv = None

def plan_2027_csv():
    global _csv
    if _csv is None:
        rows = json.load(open(os.path.join(HERE, '..', 'fixtures', 'plan-2027.json'), encoding='utf-8'))
        _csv = os.path.join(tempfile.mkdtemp(), '2027 programme.csv')
        with open(_csv, 'w', newline='', encoding='utf-8') as f:
            w = csv.writer(f)
            for r in rows:
                w.writerow(['' if c is None else c for c in r])
    return _csv

def load_2027(pg, url):
    """Imports the 2027 programme as a new plan (it becomes the active plan if there was none), then opens Today."""
    pg.goto(f'{url}/#/import')
    pg.get_by_role('tab', name='Spreadsheet').click()
    pg.locator('input[type=file]').set_input_files(plan_2027_csv())
    pg.get_by_label('Plan name').wait_for()
    pg.get_by_label('Plan name').fill('2027 programme')
    pg.get_by_role('button', name='Save plan').click()
    pg.wait_for_function("() => location.hash.startsWith('#/plan/')")
    pg.goto(f'{url}/#/today')
    pg.get_by_role('button', name='Start workout').wait_for()

def pick_day(pg, name):
    """Shows a day of the plan on Today, whatever weekday the test runs on."""
    pg.get_by_role('button', name='Pick another day').click()
    pg.get_by_role('listitem').filter(has_text=name).click()

def start(pg, extra=True):
    """Starts the workout Today shows. If that day is already done this week, the app asks what this one is: an extra, or next week's early."""
    pg.get_by_role('button', name='Start workout').first.click()
    pg.wait_for_function("() => location.hash.startsWith('#/log/') || [...document.querySelectorAll('[role=alert] button')].some((b) => b.textContent === 'An extra')")
    if '#/log/' not in pg.url:
        pg.locator('[role=alert] button').nth(0 if extra else 1).click()
    pg.wait_for_function("() => location.hash.startsWith('#/log/')")
