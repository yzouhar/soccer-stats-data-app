if (archive.init()) {
  const grid = document.getElementById("team-grid-container");
  const limit = document.getElementById("limit-select");
  const sort = document.getElementById("sort-select");
  let teams = [];

  function renderTeams() {
    const direction = sort.value === "name-asc" ? 1 : -1;
    const sorted = [...teams].sort((first, second) =>
      direction * (first.team_long_name ?? "").localeCompare(second.team_long_name ?? "")
    );
    const visible = limit.value === "-1" ? sorted : sorted.slice(0, Number(limit.value));
    const cards = visible.map(team => {
      const card = document.createElement("article");
      card.className = "team-card";
      const mark = document.createElement("span");
      mark.className = "archive-team-mark";
      mark.setAttribute("aria-hidden", "true");
      mark.textContent = team.team_short_name || "FC";
      const title = document.createElement("h2");
      title.className = "team-card-title";
      title.textContent = team.team_long_name || "Unknown team";
      card.append(mark, title);
      return card;
    });
    grid.replaceChildren(...cards);
    archive.status(visible.length ? `${visible.length.toLocaleString()} of ${teams.length.toLocaleString()} teams shown` : "No teams were found in the archive.");
  }

  async function loadTeams() {
    grid.replaceChildren();
    sort.disabled = limit.disabled = true;
    archive.status("Loading teams…");
    try {
      teams = await archive.request("/api/teams");
      renderTeams();
      sort.disabled = limit.disabled = false;
    } catch (error) {
      archive.status(error.message, "error");
    }
  }

  limit.addEventListener("change", renderTeams);
  sort.addEventListener("change", renderTeams);
  archive.setupAddForm({
    kind: "team",
    errorId: "team-modal-error-message",
    closeId: "close-team-modal",
    cancelId: "cancel-team-modal",
    readFields(fields) {
      const name = fields.get("team_long_name").trim();
      const shortName = fields.get("team_short_name").trim();
      if (!name || !shortName) throw new Error("Enter both team names.");
      return { team_long_name: name, team_short_name: shortName };
    },
    reload: loadTeams
  });
  loadTeams();
}
