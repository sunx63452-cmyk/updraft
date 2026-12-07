// Leaderboard rows shared by the attract screen and the crowd screen.
// Built with textContent only, so nothing typed at the booth can inject markup.

const fmt = (n) => Math.round(n).toLocaleString('en-US');

export function renderBoardList(list, runs, { highlight = null, emptyText = 'No flights yet today. Be the first to reach Cloud 9!' } = {}) {
  list.replaceChildren();
  if (!runs.length) {
    const li = document.createElement('li');
    li.className = 'empty';
    li.textContent = emptyText;
    list.append(li);
    return;
  }
  runs.forEach((r, i) => {
    const li = document.createElement('li');
    if (r.id === highlight) li.className = 'me';
    const cells = [
      ['rank', `#${i + 1}`],
      ['ini', r.initials],
      ['alt', `${fmt(r.altitude)} m`],
      [r.cloud >= 9 ? 'cloud nine' : 'cloud', r.cloud >= 9 ? 'C9' : `C${r.cloud}`],
    ];
    for (const [cls, text] of cells) {
      const span = document.createElement('span');
      span.className = cls;
      span.textContent = text;
      li.append(span);
    }
    list.append(li);
  });
}
