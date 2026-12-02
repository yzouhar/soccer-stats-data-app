if (archive.init()) {
  const csv = document.getElementById("export-csv");
  const pdf = document.getElementById("export-pdf");
  const table = document.getElementById("comparison-table");
  const chart = document.getElementById("comparisonChart");
  const placeholder = document.getElementById("comparison-placeholder");
  const groups = [
    ["General", [
      ["overall_rating", "Overall rating"],
      ["potential", "Potential"],
      ["height", "Height", value => archive.measure(value, "cm")],
      ["weight", "Weight", value => archive.measure(value, "kg", 0.453592)]
    ]],
    ["Attacking", [
      ["finishing", "Finishing"],
      ["short_passing", "Short passing"],
      ["dribbling", "Dribbling"]
    ]],
    ["Physical", [
      ["sprint_speed", "Sprint speed"],
      ["acceleration", "Acceleration"],
      ["stamina", "Stamina"],
      ["strength", "Strength"]
    ]],
    ["Goalkeeping", [
      ["gk_diving", "GK diving"],
      ["gk_handling", "GK handling"],
      ["gk_kicking", "GK kicking"]
    ]]
  ];
  const chartAttributes = new Set(["overall_rating", "finishing", "short_passing", "dribbling", "sprint_speed", "stamina", "strength"]);
  const sides = [1, 2].map(number => ({
    number,
    input: document.getElementById(`player${number}-search`),
    results: document.getElementById(`player${number}-suggestions`),
    status: document.getElementById(`player${number}-status`),
    column: document.getElementById(`p${number}-table-name`),
    selected: null,
    request: null
  }));

  function rows() {
    return groups.map(([group, stats]) => ({
      group,
      stats: stats.map(([key, label, format = value => value ?? archive.missing]) => ({
        key,
        label,
        values: sides.map(({ selected }) => selected?.details[key]),
        formatted: sides.map(({ selected }) => format(selected?.details[key]))
      }))
    }));
  }

  function renderComparison() {
    const ready = sides.every(side => side.selected);
    csv.disabled = pdf.disabled = !ready;
    placeholder.textContent = "Choose two players to compare FIFA ratings out of 100.";
    placeholder.hidden = ready;
    sides.forEach(side => {
      side.column.textContent = side.selected?.details.player_name || `Player ${side.number}`;
    });

    const data = rows();
    const fragment = document.createDocumentFragment();
    for (const { group, stats } of data) {
      const heading = document.createElement("tr");
      heading.className = "stat-category";
      const cell = document.createElement("th");
      cell.colSpan = 3;
      cell.scope = "rowgroup";
      cell.textContent = group;
      heading.append(cell);
      const section = document.createElement("tbody");
      section.append(heading);
      for (const { key, label, values, formatted } of stats) {
        const row = archive.tableRow([label, ...formatted], { firstHeader: true });
        row.cells[1].id = `p1-${key}`;
        row.cells[2].id = `p2-${key}`;
        if (values.every(value => typeof value === "number") && values[0] !== values[1]) {
          row.cells[values[0] > values[1] ? 1 : 2].classList.add("higher-value");
        }
        section.append(row);
      }
      fragment.append(section);
    }
    Array.from(table.tBodies).forEach(body => body.remove());
    table.append(fragment);

    chart.replaceChildren();
    if (!ready) return;
    if (!data.some(({ stats }) => stats.some(({ key, values }) =>
      chartAttributes.has(key) && values.some(value => typeof value === "number")
    ))) {
      placeholder.textContent = "No chart ratings were recorded for these players.";
      placeholder.hidden = false;
      return;
    }

    const legend = document.createElement("ul");
    legend.className = "comparison-legend";
    for (const side of sides) {
      const name = document.createElement("li");
      name.textContent = side.selected.details.player_name;
      legend.append(name);
    }
    chart.append(legend);

    for (const { stats } of data) {
      for (const { key, label, values } of stats) {
        if (!chartAttributes.has(key)) continue;
        const pair = document.createElement("div");
        pair.className = "comparison-pair";
        const heading = document.createElement("h3");
        heading.textContent = label;
        pair.append(heading);
        values.forEach((value, index) => {
          const entry = document.createElement("div");
          entry.className = "comparison-bar";
          const track = document.createElement("span");
          track.className = "comparison-track";
          track.setAttribute("aria-hidden", "true");
          const fill = document.createElement("span");
          fill.style.width = `${typeof value === "number" ? Math.max(0, Math.min(100, value)) : 0}%`;
          track.append(fill);
          const score = document.createElement("span");
          score.textContent = value ?? archive.missing;
          score.setAttribute("aria-label", `${sides[index].selected.details.player_name}: ${value ?? "rating unavailable"}`);
          entry.append(track, score);
          pair.append(entry);
        });
        chart.append(pair);
      }
    }
  }

  function dismiss(side) {
    side.results.hidden = true;
    side.results.replaceChildren();
  }

  function setupSearch(side, other) {
    let timer;
    const { input, results, status } = side;

    input.addEventListener("input", () => {
      clearTimeout(timer);
      side.request?.abort();
      if (side.selected) {
        side.selected = null;
        renderComparison();
      }
      const term = input.value.trim();
      dismiss(side);
      status.textContent = term.length === 1 ? "Enter at least two letters." : "";
      if (term.length < 2) return;

      timer = setTimeout(async () => {
        const request = new AbortController();
        side.request = request;
        status.textContent = "Searching…";
        try {
          const players = await archive.request(`/api/players?search=${encodeURIComponent(term)}&limit=10`, {
            signal: request.signal
          });
          if (request.signal.aborted) return;
          const matches = players.map(player => {
            const item = document.createElement("li");
            const button = document.createElement("button");
            button.type = "button";
            button.textContent = player.player_name;
            button.addEventListener("click", async () => {
              input.value = player.player_name;
              input.focus();
              dismiss(side);
              if (other.selected?.id === player.id) {
                status.textContent = "This player is already selected.";
                return;
              }
              status.textContent = "Loading attributes…";
              try {
                const details = await archive.request(`/api/players/${encodeURIComponent(player.id)}`, {
                  signal: request.signal
                });
                if (request.signal.aborted) return;
                if (!details.player_name) throw new Error("No profile was found for this player.");
                if (other.selected?.id === player.id) throw new Error("This player is already selected.");
                side.selected = { id: player.id, details };
                status.textContent = "Player selected.";
                renderComparison();
              } catch (error) {
                if (!request.signal.aborted) status.textContent = error.message;
              }
            });
            item.append(button);
            return item;
          });
          results.replaceChildren(...matches);
          results.hidden = matches.length === 0;
          status.textContent = matches.length ? `${matches.length} matching players` : "No matching players.";
        } catch (error) {
          if (!request.signal.aborted) status.textContent = error.message;
        }
      }, 250);
    });

    input.addEventListener("keydown", event => {
      const first = results.querySelector("button");
      if (event.key === "ArrowDown" && first) {
        event.preventDefault();
        first.focus();
      }
      if (event.key === "Enter" && first) {
        event.preventDefault();
        first.click();
      }
    });

    input.closest(".comparison-search").addEventListener("keydown", event => {
      if (event.key === "Escape" && !results.hidden) {
        input.focus();
        dismiss(side);
        status.textContent = "";
      }
    });
  }

  function exportRows() {
    return rows().flatMap(({ group, stats }) => [
      [group, "", ""],
      ...stats.map(({ label, formatted }) => [label, ...formatted])
    ]);
  }

  function exportHeaders() {
    return ["Attribute", ...sides.map(side => side.selected.details.player_name)];
  }

  csv.addEventListener("click", () => archive.downloadCsv("archived-player-comparison.csv", [exportHeaders(), ...exportRows()]));
  pdf.addEventListener("click", () => archive.printTable("Archived player comparison", exportHeaders(), exportRows()));
  setupSearch(sides[0], sides[1]);
  setupSearch(sides[1], sides[0]);
  renderComparison();
}
