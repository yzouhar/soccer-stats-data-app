if (archive.init()) {
  const date = value => typeof value === "string" ? value.slice(0, 10) : null;
  const fraction = value => Number.isFinite(value) ? value.toFixed(2) : null;
  const number = value => Number.isFinite(value) ? value.toFixed(1) : null;
  const views = [
    ["view-player-progression", (p, rank) => [rank, p.name, date(p.first_date), p.first_rating, date(p.latest_date), p.latest_rating, p.improvement]],
    ["high-rated-players-by-foot", p => [p.foot, fraction(p.avg), p.count, p.max]],
    ["player-peak-attributes", (p, rank) => [rank, p.name, date(p.date), p.rating, p.potential, p.finishing, p.passing, p.dribbling]],
    ["all-players-and-attributes", p => [p.name, date(p.birthday), date(p.date), p.rating, p.potential]],
    ["worst-player-union", (p, rank) => [rank, p.name, p.rating, p.potential, p.category]],
    ["current-player-ratings", (p, rank) => [rank, p.name, date(p.date), p.rating, p.potential, p.foot, p.work_rate]],
    ["player-physical-profile", p => [p.name, archive.measure(p.height, "cm"), archive.measure(p.weight, "kg", 0.453592), p.stamina, p.strength, p.jumping, p.acceleration, p.sprint]],
    ["player-speed-metrics", (p, rank) => [rank, p.name, archive.measure(p.height, "cm"), fraction(p.sprint), fraction(p.acceleration), fraction(p.agility), fraction(p.balance)]],
    ["goalkeeper-rankings", (p, rank) => [rank, p.name, fraction(p.diving), fraction(p.handling), fraction(p.kicking), fraction(p.positioning), fraction(p.reflexes), fraction(p.rating)]],
    ["league-country-overview", p => [p.country, p.league, p.l_id, p.c_id]]
  ];
  const cards = [
    ["top-player", data => data.overall_rating > 0 ? [data.name, `${data.overall_rating} overall rating`] : []],
    ["highest-potential", data => data.potential > 0 ? [data.name, `${data.potential} potential rating`] : []],
    ["avg-player-age", data => Number.isFinite(data.avg_age) ? [`${number(data.avg_age)} years`, "At the latest rated snapshot"] : []],
    ["avg-rating", data => data.avg_rating > 0 ? [number(data.avg_rating), "Across recorded ratings"] : []]
  ];

  async function loadCard(endpoint, format) {
    const card = document.getElementById(endpoint);
    const value = card.querySelector(".adv-stat-value-num");
    const note = card.querySelector(".adv-stat-meta");
    try {
      const data = await archive.request(`/api/stats/${endpoint}`);
      const [display, description] = format(data);
      value.textContent = display ?? archive.missing;
      note.textContent = description ?? "No data recorded";
      return true;
    } catch (error) {
      note.textContent = "Unavailable";
      return false;
    }
  }

  function setupView([route, format], index) {
    const body = document.getElementById(`view${index + 1}-table-body`);
    const table = body.closest("table");
    const report = table.closest("details");
    let state = "idle";

    function renderMessage(message) {
      const row = archive.tableRow([message]);
      row.className = "archive-report-state";
      row.cells[0].colSpan = table.tHead.rows[0].cells.length;
      row.cells[0].setAttribute("role", "status");
      body.replaceChildren(row);
    }

    async function loadView() {
      if (!report.open || state !== "idle") return;
      state = "loading";
      renderMessage("Loading report…");
      try {
        const data = await archive.request(`/api/views/${route}`);
        if (!data.length) {
          renderMessage("No records were found.");
        } else {
          body.replaceChildren(...data.map((item, row) => archive.tableRow(format(item, row + 1), { firstHeader: true })));
        }
        state = "ready";
      } catch (error) {
        renderMessage(error.message);
        state = "idle";
      }
    }

    report.addEventListener("toggle", loadView);
    loadView();
  }

  Promise.all(cards.map(([endpoint, format]) => loadCard(endpoint, format))).then(results => {
    if (results.every(result => !result)) archive.status("The archive summary could not be loaded.", "error");
  });
  views.forEach(setupView);
}
