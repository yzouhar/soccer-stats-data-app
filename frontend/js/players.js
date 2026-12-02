if (archive.init()) {
  const list = document.getElementById("players-table-body");
  const directory = list.closest(".archive-table");
  const limit = document.getElementById("limit-select");
  const sort = document.getElementById("sort-select");
  const csv = document.getElementById("export-csv");
  const pdf = document.getElementById("export-pdf");
  const exportHeaders = ["Player", "Age", "Weight", "Height"];
  let players = [];
  let displayedRows = [];
  let pending;

  function calculateAge(birthday) {
    if (!birthday) return null;
    const birth = new Date(birthday.slice(0, 10) + "T00:00:00");
    if (Number.isNaN(birth.getTime())) return null;

    const today = new Date();
    const beforeBirthday = today.getMonth() < birth.getMonth() ||
      (today.getMonth() === birth.getMonth() && today.getDate() < birth.getDate());
    return today.getFullYear() - birth.getFullYear() - Number(beforeBirthday);
  }

  function renderPlayers() {
    const [field, order] = sort.value.split("-");
    const direction = order === "asc" ? 1 : -1;
    const sorted = [...players].sort((first, second) => {
      if (field === "name") {
        return direction * (first.player_name ?? "").localeCompare(second.player_name ?? "");
      }
      const firstValue = field === "age" ? calculateAge(first.birthday) : first[field];
      const secondValue = field === "age" ? calculateAge(second.birthday) : second[field];
      if (firstValue == null || secondValue == null) {
        return Number(firstValue == null) - Number(secondValue == null);
      }
      return direction * (firstValue - secondValue);
    });

    displayedRows = sorted.map(player => [
      player.player_name || "Unknown player",
      calculateAge(player.birthday),
      archive.measure(player.weight, "kg", 0.453592),
      archive.measure(player.height, "cm")
    ]);
    list.replaceChildren(...displayedRows.map(entries => archive.tableRow(entries, { firstHeader: true })));
    csv.disabled = pdf.disabled = displayedRows.length === 0;
    directory.hidden = displayedRows.length === 0;
    archive.status(sorted.length ? `${sorted.length.toLocaleString()} players shown` : "No players were found in the archive.");
  }

  async function loadPlayers() {
    pending?.abort();
    const request = new AbortController();
    pending = request;
    players = [];
    list.replaceChildren();
    csv.disabled = pdf.disabled = sort.disabled = true;
    directory.hidden = true;
    archive.status("Loading players…");
    try {
      players = await archive.request(`/api/players?limit=${limit.value}&page=1`, { signal: request.signal });
      if (!request.signal.aborted) renderPlayers();
    } catch (error) {
      if (!request.signal.aborted) archive.status(error.message, "error");
    } finally {
      if (!request.signal.aborted) sort.disabled = false;
    }
  }

  csv.addEventListener("click", () => archive.downloadCsv("archived-players.csv", [
    exportHeaders,
    ...displayedRows.map(row => row.map(value => value ?? archive.missing))
  ]));
  pdf.addEventListener("click", () => archive.printTable("Archived players", exportHeaders, displayedRows));
  limit.addEventListener("change", loadPlayers);
  sort.addEventListener("change", renderPlayers);

  archive.setupAddForm({
    kind: "player",
    errorId: "modal-error-message",
    closeId: "close-modal",
    cancelId: "cancel-modal",
    readFields(fields) {
      const name = fields.get("player_name").trim();
      if (!name) throw new Error("Enter a player name.");
      return {
        player_name: name,
        birthday: fields.get("birthday") || null,
        height: fields.get("height") ? Number(fields.get("height")) : null,
        weight: fields.get("weight") ? Number(fields.get("weight")) : null
      };
    },
    reload: loadPlayers
  });
  loadPlayers();
}
