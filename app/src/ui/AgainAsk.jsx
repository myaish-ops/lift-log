/** The same day twice in one week: on top of the plan, or next week's done early? */
export function AgainAsk({ weekday, busy = false, onPick }) {
  return (
    <div class="card stack-3" role="alert">
      <p class="body">{weekday}'s workout is already done this week. What is this one?</p>
      <div class="row-pair">
        <button class="btn-primary grow" disabled={busy} onClick={() => onPick(true)}>An extra</button>
        <button class="btn-secondary grow" disabled={busy} onClick={() => onPick(false)}>Next {weekday}'s, early</button>
      </div>
    </div>
  );
}
