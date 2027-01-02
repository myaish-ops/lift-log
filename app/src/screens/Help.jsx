// Help & FAQ: short answers, grouped, searchable. Plain text only, so it works offline.
import { useState } from 'preact/hooks';
import { Icon } from '../ui/Icon.jsx';
import { href } from '../router.js';
import { AI_DAILY_LIMIT } from '../config.js';

const FAQ = [
  ['Getting started', [
    ['How do I start?', ['Add a plan in Plans: pick a starter plan, build one, or bring yours as text, a spreadsheet or a photo.', 'Tap Save plan. It isn\'t saved until you do.', 'Go to Today and tap Start workout.', 'Type your weight and reps for each set, tap the tick, and tap Finish at the end.']],
    ['How do I put it on my Home Screen?', ['iPhone: open the site in Safari, tap Share, then Add to Home Screen.', 'Android: open it in Chrome, tap the three dots, then Install app.']],
    ['Does it work with no signal?', 'Yes. Everything saves on your phone first. If you\'re signed in, it syncs when you\'re back online. Only reading a plan with AI, signing in and syncing need the internet.'],
  ]],
  ['Logging weights', [
    ['What do I enter for a barbell?', 'The total weight, bar included. A 20 kg bar with 25 kg on each side is 70. The app shows which plates go on each side.'],
    ['I don\'t know how heavy the bar is. What now?', 'Tap "I don\'t know" when the app asks, and it uses the usual weight: 20 kg (45 lb) for a barbell, 10 kg for an EZ bar, 25 kg for a trap bar and 10 kg for a Smith machine. EZ, trap and Smith bars differ between gyms, so ask the staff if you can. Change it any time in Settings. What matters most is using the same number every time.'],
    ['What do I enter for dumbbells?', 'The weight of one dumbbell, the number written on it. For two 20s, type 20. The column says "kg each" (or "lb each") as a reminder.'],
    ['What about cable machines?', 'The weight where the pin is, plus any small add-on weight. With two handles, enter one side. If the stack is in pounds, tap the "kg" by the weight to switch that exercise to lb. Different machines feel different at the same number, so compare like with like.'],
    ['And bodyweight or assisted exercises?', 'For pull-ups and push-ups, "+kg" (or "+lb") is extra weight you add, so leave it empty for just your body. For assisted machines, enter the help the machine gives: less is better.'],
    ['Can I use pounds?', 'Yes. For the whole app, pick Pounds in Settings. For one exercise only, tap the "kg" by its weight during a workout. Your old workouts are converted for you, and nothing you logged is lost.'],
    ['My gym doesn\'t have all the plates. What can I do?', 'In Settings, untick the plates it doesn\'t have. If a weight can\'t be made, the app shows the closest ones that can.'],
    ['I forgot to log a workout. Can I add it later?', 'Yes. In History, tap "Missed workout", pick the day and what you did, then fill in your sets. Records and charts count it on that date.'],
    ['Can I bring my workouts from Strong or Hevy?', ['Export your data in the other app. You get a .csv file.', 'In Lift Log, open History and tap "From another app", then choose the file.', 'Check the exercise names, then tap Add. You can undo it later in the same place.', 'Your own spreadsheet works too, with one row per set and columns called Date, Exercise, Weight and Reps.']],
    ['Can I save the seat height or grip for a machine?', 'Yes. In a workout, tap the three dots on the exercise, then Machine note. It shows every time you do it.'],
    ['What is Focus view?', ['One exercise at a time, with the weight and reps already filled in for you to change. Tap "Set done" and it moves on, and it shows how the set compares with last time.', 'After a set, tap Easy, Good or Tough and it adjusts your next one.', 'Tap your best, under the exercise\'s name, to see past workouts. Tap a finished set to undo it.', 'Hold + or − to change the number quickly. After the last set it goes to the next exercise by itself: tap Stay here to wait, or turn it off in Settings.', 'Prefer the whole workout on one page? Tap the three dots at the top, then "See the whole workout". Adding sets, rest time, swapping and finishing early are there too.']],
    ['Can I change the colours?', 'Yes. In Settings, pick a background (Dark, Midnight, Black or Light), then any colour you like. It follows your account to your other devices.'],
    ['What are the grey numbers?', 'What you did last time, or what your plan suggests. Tap the tick to log them as they are, or type over them.'],
    ['I ticked a set by mistake. How do I fix it?', 'Tap the finished set (or its tick, in the list) to undo it, change the numbers, then log it again. For a finished workout, open it in History and tap Edit sets.'],
  ]],
  ['Sets, supersets and rest', [
    ['What are warm-up and drop sets?', 'A warm-up is a lighter set before your real ones. A drop set is one you do straight after with less weight. Both are saved, but only your working sets count towards records and progress.'],
    ['What does "Warm up first?" or "Suggest warm-ups" do?', 'It adds a few lighter sets before your first real one, worked out from the weight you\'re about to lift. Change or remove any of them. It shows once the app knows your weight, and hides when you\'ve ticked a set.'],
    ['How do I add a superset?', 'When you build or edit a plan, give the exercises the same superset letter. In typed plans, join them with +, like "Curl 3x12 + Pushdown 3x12". You rest after the last one.'],
    ['What does AMRAP mean?', '"As many reps as possible": keep going until you can\'t do another good rep, then log how many you did.'],
    ['How long is the rest timer?', '2 minutes after a working set, 90 seconds for timed or distance exercises, and 1 minute after a warm-up. To change it, tap the three dots on the exercise, then Rest. It\'s remembered for that exercise. You can also add 30 seconds or skip it.'],
    ['Why didn\'t my phone buzz or beep?', 'Check the switch in Settings. Buzzing works on Android only. On iPhone the ringer must be on. The app also has to be open: phones pause web apps in the background.'],
    ['What is a light day?', 'A planned easy workout. Tag it when you finish, and it won\'t count as a drop in your progress.'],
  ]],
  ['Progress', [
    ['What does volume mean?', 'Weight × reps, added up over your working sets. 3 sets of 8 at 60 kg is 1,440 kg. For dumbbells it uses the weight of one.'],
    ['What is the monthly recap?', 'Your month in one place: workouts, volume, new bests, your most improved lift and the muscles you trained most. It shows on Today in the first week of the next month, and any time in Progress. Tap "Share this recap" for a picture.'],
    ['What is an estimated max?', 'A guess at the most you could lift once, worked out from your best set of up to 12 reps. You didn\'t lift it, so treat it as a trend.'],
    ['What are "sets per muscle"?', 'Your working sets, shared out to the muscles they train. A set counts fully for the main muscle and half for the ones that help. 10 to 20 a week for each muscle is a common target.'],
    ['It says "Not counted (muscles unknown)". Why?', 'The app didn\'t recognise that exercise\'s name. Open it from Your lifts, tap "Same as…", and pick the lift it really is.'],
    ['When does a lift count as stalled?', 'After 3 weeks and at least 3 workouts with no new best. Light days don\'t count against you.'],
    ['If I change or delete a plan, do I lose my progress?', 'No. Your workouts stay in History, and each lift keeps its history when you switch plans.'],
  ]],
  ['Plans', [
    ['Can AI read my plan from a photo?', `Yes, once you're signed in. In Plans, tap Bring yours, then "Photo or messy notes". Check what it read, then tap Save plan. You get ${AI_DAILY_LIMIT} reads a day. The photo goes to an AI service (Google Gemini) to be read, and Lift Log doesn't keep it.`],
    ['How do I share my plan with a friend?', ['Open the plan in Plans and tap "Share this plan" or "Copy link".', 'Send it, on WhatsApp for example.', 'They open it, look it over and tap "Use this plan". They get their own copy, and don\'t need an account.', 'The link holds the plan and its notes, never the workouts you\'ve logged. Anyone with the link can see the plan.']],
    ['What if I miss a day?', ['If your days are named after weekdays, like "Monday – Upper", Today follows the calendar. Miss one and the app asks: do it now, or go on to today\'s.', 'Go on, and it\'s offered again on a day with nothing planned, until your week ends.', 'If your days have other names, like "Push" or "Day 1", nothing is missed: the next one waits for you.']],
    ['Can I do a different day than the one shown?', ['Yes. On Today, tap "Pick another day".', 'If that day is already done this week, the app asks if this one is extra, or next week\'s done early. An extra doesn\'t change next week.']],
    ['I did something that isn\'t in my plan. Can I log it?', ['Yes. On Today, tap "Pick another day", then "Something else".', 'Name it if you like, then add what you did: any exercise, a run, a swim, a match. Not in the list? Tap "Add your own exercise".', 'It counts in your week, History and charts. Your plan stays the same.', 'For an earlier day, go to History, tap "Missed workout", then "Something else".']],
    ['Can I swap an exercise just for today?', 'Yes. In the workout, tap the three dots on the exercise, then Swap. Your plan stays the same.'],
    ['A machine is taken. Can I change the order?', 'Yes. Tap the three dots, then "Change the order". You can also skip it for today.'],
    ['Can I add an exercise during a workout?', 'Yes, with "Add an exercise" at the bottom. When you finish, the app asks if you want it in your plan too.'],
  ]],
  ['Account, backup and updates', [
    ['Do I need an account?', 'No, but without one your workouts are only on this phone. Sign in under Account & backup to keep them safe and use them on other devices.'],
    ['How do I sign in?', 'Enter your email and type the code we send. There\'s no password. If it doesn\'t arrive, check your spam folder.'],
    ['Who can see my workouts?', 'In the app, only you: each account can read only its own records. The person who runs Lift Log looks after the database, so they could see synced workouts there. Their own dashboard shows account emails and how much is synced. The app also counts opens and shared links as plain totals, with no names or workout details.'],
    ['How do I get a new version?', 'It updates by itself between workouts. To check now, tap "Check for updates" in Settings.'],
    ['How do I delete everything?', 'Under Account & backup, tap Delete my account. Your account and synced workouts are removed for good.'],
  ]],
];

const textOf = (a) => (Array.isArray(a) ? a.join(' ') : a);

export function Help() {
  const [q, setQ] = useState('');
  const words = q.toLowerCase().split(/\s+/).filter(Boolean);
  const hit = ([question, answer]) => { const t = `${question} ${textOf(answer)}`.toLowerCase(); return words.every((w) => t.includes(w)); };
  const groups = FAQ.map(([title, items]) => [title, items.filter(hit)]).filter(([, items]) => items.length);
  return (
    <main class="screen">
      <header class="row-gap-12">
        <a class="icon-btn" href={href('plans')} aria-label="Back"><Icon name="back" size={20} /></a>
        <div class="stack-1">
          <div class="kicker">How it works</div>
          <h1 class="title">Help &amp; FAQ</h1>
        </div>
      </header>
      <input class="text-input" type="search" value={q} placeholder="Search, e.g. dumbbell" aria-label="Search help" onInput={(e) => setQ(e.currentTarget.value)} />
      {groups.length === 0 && <p class="muted body card" role="status">Nothing matches "{q}". Try one word, like "rest" or "plan".</p>}
      {groups.map(([title, items]) => (
        <section key={title} class="stack-3" aria-label={title}>
          <h2 class="h2">{title}</h2>
          <div class="card list faq">
            {items.map(([question, answer]) => (
              <details key={question} class="list-row">
                <summary><span>{question}</span><Icon name="plus" size={16} strokeWidth={2.2} /></summary>
                {Array.isArray(answer)
                  ? <ol class="faq-steps">{answer.map((a) => <li key={a}>{a}</li>)}</ol>
                  : <p>{answer}</p>}
              </details>
            ))}
          </div>
        </section>
      ))}
    </main>
  );
}
