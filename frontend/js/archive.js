const archive = (() => {
  const missing = "—";

  function init() {
    if (localStorage.getItem("isAuthenticated") !== "true") {
      window.location.replace("login.html");
      return false;
    }

    const name = localStorage.getItem("userName");
    const role = localStorage.getItem("userRole");
    document.getElementById("user-name-display").textContent = [name, role].filter(Boolean).join(" · ");
    document.getElementById("logout-button").addEventListener("click", () => {
      localStorage.clear();
      window.location.replace("login.html");
    });
    return true;
  }

  async function request(url, options) {
    const response = await fetch(url, options);
    if (!response.ok) {
      if (response.status === 503) {
        throw new Error("The historical archive is unavailable on this server.");
      }
      throw new Error("The archive request failed. Please try again.");
    }
    return response.json();
  }

  function status(message, variant = "") {
    const element = document.getElementById("archive-status");
    element.textContent = message;
    element.dataset.state = variant;
    element.hidden = !message;
  }

  function tableRow(entries, { firstHeader = false } = {}) {
    const row = document.createElement("tr");
    entries.forEach((entry, index) => {
      const cell = document.createElement(firstHeader && index === 0 ? "th" : "td");
      if (cell.tagName === "TH") cell.scope = "row";
      cell.textContent = entry ?? missing;
      row.append(cell);
    });
    return row;
  }

  function downloadCsv(filename, rows) {
    const content = rows.map(row => row.map(value => {
      let text = String(value ?? "");
      if (typeof value === "string" && /^(\s*[=+\-@]|[\t\r\n])/.test(text)) text = "'" + text;
      return '"' + text.replaceAll('"', '""') + '"';
    }).join(",")).join("\r\n");

    const url = URL.createObjectURL(new Blob(["\ufeff", content], { type: "text/csv;charset=utf-8" }));
    const link = document.createElement("a");
    link.href = url;
    link.download = filename;
    document.body.append(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  function printTable(title, headers, entries) {
    const preview = window.open("", "_blank");
    if (!preview) {
      status("Allow pop-ups to open the print preview.", "error");
      return;
    }
    preview.opener = null;
    preview.document.title = title;
    const style = preview.document.createElement("style");
    style.textContent = "body{font:14px system-ui;margin:24px;color:#17261f}table{width:100%;border-collapse:collapse}th,td{padding:7px;text-align:left;border-bottom:1px solid #ccc}thead th{border-bottom:2px solid #17261f}tr{break-inside:avoid}";
    preview.document.head.append(style);
    const heading = preview.document.createElement("h1");
    heading.textContent = title;
    const table = preview.document.createElement("table");
    const header = table.createTHead().insertRow();
    for (const text of headers) {
      const cell = preview.document.createElement("th");
      cell.scope = "col";
      cell.textContent = text;
      header.append(cell);
    }
    table.createTBody().append(...entries.map(entry => tableRow(entry, { firstHeader: true })));
    preview.document.body.append(heading, table);
    preview.print();
  }

  function setupAddForm({ kind, errorId, closeId, cancelId, readFields, reload }) {
    const open = document.getElementById(`add-${kind}-button`);
    if (localStorage.getItem("userRole") !== "admin") {
      open.hidden = true;
      return;
    }
    const dialog = document.getElementById(`add-${kind}-modal`);
    const form = document.getElementById(`add-${kind}-form`);
    const submit = document.getElementById(`submit-${kind}`);
    const message = document.getElementById(errorId);

    open.addEventListener("click", () => {
      form.reset();
      message.hidden = true;
      dialog.showModal();
    });
    document.getElementById(closeId).addEventListener("click", () => dialog.close());
    document.getElementById(cancelId).addEventListener("click", () => dialog.close());

    form.addEventListener("submit", async event => {
      event.preventDefault();
      if (localStorage.getItem("userRole") !== "admin" || submit.disabled) return;
      message.hidden = true;
      submit.disabled = true;
      submit.textContent = "Adding…";

      try {
        await request(`/api/${kind}s`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(readFields(new FormData(form)))
        });
        dialog.close();
        reload();
      } catch (error) {
        message.textContent = error.message;
        message.hidden = false;
      } finally {
        submit.disabled = false;
        submit.textContent = `Add ${kind}`;
      }
    });
  }

  function measure(value, unit, scale = 1) {
    const number = Number(value);
    return Number.isFinite(number) && number > 0 ? `${Math.round(number * scale)} ${unit}` : missing;
  }

  return { init, request, status, tableRow, downloadCsv, printTable, setupAddForm, measure, missing };
})();
