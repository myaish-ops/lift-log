# Stage 2 end-to-end check (Python Playwright, Chromium at iPhone size).
# Run: npm run build && npx vite preview --port 4173, then python3 tests/e2e/stage2.py
import re, sys
from playwright.sync_api import sync_playwright, expect
import os as _os, sys as _sys; _sys.path.insert(0, _os.path.dirname(_os.path.abspath(__file__))); import listview  # noqa: E402,F401
import os
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from fixtures import load_2027, pick_day
URL = os.environ.get("LIFTLOG_URL", "http://localhost:4173")
errors = []
with sync_playwright() as p:
    b = p.chromium.launch()
    ctx = b.new_context(viewport={"width": 390, "height": 844}, device_scale_factor=2, timezone_id="Asia/Colombo")
    pg = ctx.new_page()
    pg.on("console", lambda m: errors.append(m.text) if m.type == "error" else None)
    pg.on("pageerror", lambda e: errors.append(str(e)))
    load_2027(pg, URL); pick_day(pg, "Monday")
    expect(pg.get_by_text("Monday – Upper (upper chest + lats)")).to_be_visible()
    expect(pg.get_by_text(" · Day 1 of 5")).to_be_visible()
    pg.get_by_role("button", name="Start workout").click()
    expect(pg.get_by_role("heading", name="Incline dumbbell press")).to_be_visible()
    card = pg.get_by_role("region", name="Incline dumbbell press")
    # empty tick with no history -> asks for reps
    card.get_by_role("button", name="Mark set 2 done").click()
    expect(card.get_by_text("Enter reps first")).to_be_visible()
    card.get_by_label("Set 1 weight in kilograms").fill("22")
    card.get_by_label("Set 1 reps").fill("10")
    card.get_by_role("button", name="Mark set 1 done").click()
    expect(pg.get_by_role("timer")).to_be_visible()
    rest_text = pg.get_by_role("timer").inner_text()
    card.get_by_label("Set 2 weight in kilograms").fill("22,0")  # comma decimal
    card.get_by_label("Set 2 reps").fill("9")
    card.get_by_role("button", name="Mark set 2 done").click()
    card.get_by_role("button", name="Warm-up").click()
    expect(card.get_by_role("button", name="Remove warm-up set")).to_be_visible()
    pg.screenshot(path="s2-logger.png", full_page=False)
    pg.get_by_role("button", name="Finish").click()
    expect(pg.get_by_role("heading", name="Workout complete")).to_be_visible()
    expect(pg.get_by_text("First time logged").first).to_be_visible()
    pg.get_by_role("link", name="Done").click()
    expect(pg.get_by_text("Next up · Day 2 of 5")).to_be_visible()
    # persists across reload
    pg.reload()
    expect(pg.get_by_text("Tuesday – Lower (quads) + abs")).to_be_visible()
    pg.goto(URL + "/#/history")
    expect(pg.get_by_text("Monday – Upper (upper chest + lats)")).to_be_visible()
    # second Monday session via Pick another day
    pg.goto(URL + "/#/today")
    pg.get_by_role("button", name="Pick another day").click()
    pg.get_by_role("listitem").filter(has_text="Monday").click()
    expect(pg.get_by_text("Same weight, one more rep on set 2").first).to_be_visible()
    pg.get_by_role("button", name="Start workout").click()
    pg.get_by_role("button", name="An extra").click()  # Monday again in the same week
    card = pg.get_by_role("region", name="Incline dumbbell press")
    expect(card.get_by_label("Set 1 weight in kilograms")).to_have_attribute("placeholder", "22")
    card.get_by_role("button", name="Mark set 1 done").click()  # one tap repeats last time
    expect(card.get_by_label("Set 1 reps")).to_have_value("10")
    card.get_by_label("Set 2 weight in kilograms").fill("22")
    card.get_by_label("Set 2 reps").fill("10")
    card.get_by_role("button", name="Mark set 2 done").click()
    expect(card.locator(".beat")).to_have_count(1)
    pg.get_by_role("button", name="Finish").click()
    expect(pg.get_by_text("+1 rep at 22 kg")).to_be_visible()
    expect(pg.get_by_text("Exercise volume")).to_be_visible()
    pg.screenshot(path="s2-summary.png", full_page=True)
    # offline
    pg.goto(URL + "/#/today"); pg.wait_for_timeout(1500); pg.reload(); pg.wait_for_timeout(1000)
    print("controller before offline:", pg.evaluate("!!navigator.serviceWorker.controller"))
    ctx.set_offline(True)
    pg.reload()
    pg.wait_for_timeout(1500)
    print("offline page:", pg.title(), "|", pg.locator("body").inner_text()[:200].replace("\n"," / "))
    expect(pg.get_by_role("heading", name="Today", exact=True)).to_be_visible()
    pg.get_by_role("button", name="Start workout").click()
    expect(pg.get_by_role("heading", name="Barbell squat")).to_be_visible()
    ctx.set_offline(False)
    print("rest timer showed:", rest_text.replace("\n", " "))
    b.close()
print("console errors:", errors)
print("E2E PASSED")
