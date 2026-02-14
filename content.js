(() => {
  window.addEventListener("load", () => {
    console.log("[Ext] Página carregada 100%");
    iniciar();
  });

  let cia;
  let resourceId;

  function iniciar() {
    // 1) Só roda nas URLs que você quer (ajuste o regex conforme seu caso)
    const cleanPath = location.pathname.split(";")[0];

    const match = cleanPath.match(/^\/?([^/]+)\/en\/resource\/detail\/(\d+)$/);

    if (!match) return;

    cia = match[1];
    resourceId = match[2];

    if (document.getElementById("minha-ext-btn")) return;

    const btn = document.createElement("button");
    btn.id = "minha-ext-btn";
    btn.textContent = "Exportar calendário";

    // estilo fixo no canto inferior direito
    Object.assign(btn.style, {
      backgroundColor: "midnightblue",
      color: "white",
      position: "fixed",
      right: "20px",
      bottom: "20px",
      zIndex: "2147483647", // bem alto pra ficar por cima
      padding: "10px 14px",
      borderRadius: "999px",
      border: "none",
      cursor: "pointer",
      fontSize: "14px",
      boxShadow: "0 6px 16px rgba(0,0,0,0.2)",
    });

    btn.addEventListener("click", () => {
      exportarCalendario();
      //console.log("[Ext] Cliquei no botão!");
    });

    document.body.appendChild(btn);
  }

  function exportarCalendario() {
    var csrf = document.getElementsByName("_csrf")[0].value;
    var tac = document.getElementsByName("t:ac")[0].value;
    var url = `https://${cia}.mint-online.com/${cia}/en/resource/detail.mycalendar.calendarmonthview:load/1735689600000/1893456000000?_csrf=${csrf}&t:ac=${tac}`;

    async function buscarDados() {
      try {
        const response = await fetch(url, {
          method: "POST",
          credentials: "include",
          headers: {
            "Content-Type": "application/json",
            "X-Requested-With": "XMLHttpRequest",
          },
        });

        const retornoDoPost = await response.json();
        baixarArquivoICS(
          gerarICS(retornoDoPost),
          `agenda_${cia}_${resourceId}_${formatDateYYYYMMDDhhmmss()}`,
        );
      } catch (error) {
        console.error("Erro:", error);
      }
    }

    buscarDados();
  }

  function formatDateYYYYMMDDhhmmss(date = new Date()) {
    const pad = (n) => String(n).padStart(2, "0");

    return (
      date.getFullYear() +
      pad(date.getMonth() + 1) +
      pad(date.getDate()) +
      pad(date.getHours()) +
      pad(date.getMinutes()) +
      pad(date.getSeconds())
    );
  }

  function gerarICS(retornoDoPost) {
    if (!retornoDoPost || !Array.isArray(retornoDoPost.events)) {
      throw new Error("retornoDoPost.events não encontrado ou não é um array.");
    }

    const events = retornoDoPost.events;

    const nowStamp = toICSDateUTC(Date.now());

    const linhas = [
      "BEGIN:VCALENDAR",
      "VERSION:2.0",
      "PRODID:-//TMS ICS Exporter//Aluno//PT-BR",
      "CALSCALE:GREGORIAN",
    ];

    for (const ev of events) {
      // Campos mínimos (com fallback)
      const uid = `${ev.key ?? cryptoRandomId()}@tms-export`;
      const dtstart = toICSDateUTC(ev?.period?.start);
      const dtend = toICSDateUTC(ev?.period?.end);
      const summary = ev.title || ev.name || "Evento";
      const location = ev.location || "";

      if (!dtstart || !dtend) continue; // ignora eventos sem datas válidas

      linhas.push("BEGIN:VEVENT");
      linhas.push(foldLine(`UID:${escapeICS(uid)}`));
      linhas.push(`DTSTAMP:${nowStamp}`);
      linhas.push(`DTSTART:${dtstart}`);
      linhas.push(`DTEND:${dtend}`);
      linhas.push(foldLine(`SUMMARY:${escapeICS(summary)}`));

      if (location) linhas.push(foldLine(`LOCATION:${escapeICS(location)}`));

      // Status (se houver cancelamento)
      linhas.push(`STATUS:${ev.isCancelled ? "CANCELLED" : "CONFIRMED"}`);

      // Description útil
      const descParts = [];
      if (ev.startTime && ev.endTime)
        descParts.push(`Horário local: ${ev.startTime} - ${ev.endTime}`);
      if (ev.resourceName) descParts.push(`Recurso/Aluno: ${ev.resourceName}`);
      if (ev.type) descParts.push(`Tipo: ${ev.type}`);
      if (ev.layerId) descParts.push(`Layer: ${ev.layerId}`);
      if (ev.parentKey != null) descParts.push(`ParentKey: ${ev.parentKey}`);
      if (ev.key != null) descParts.push(`Key: ${ev.key}`);

      if (descParts.length) {
        linhas.push(foldLine(`DESCRIPTION:${escapeICS(descParts.join("\n"))}`));
      }

      linhas.push("END:VEVENT");
    }

    linhas.push("END:VCALENDAR");

    // iCalendar recomenda CRLF
    return linhas.join("\r\n") + "\r\n";
  }

  /** Converte epoch ms -> formato iCalendar UTC (ex: 20260220T111000Z) */
  function toICSDateUTC(ms) {
    if (typeof ms !== "number" || !isFinite(ms)) return null;
    const iso = new Date(ms).toISOString(); // 2026-02-20T11:10:00.000Z
    return iso.replace(/[-:]/g, "").split(".")[0] + "Z"; // 20260220T111000Z
  }

  /** Escape básico para textos no ICS */
  function escapeICS(text) {
    return String(text ?? "")
      .replace(/\\/g, "\\\\")
      .replace(/\r?\n/g, "\\n")
      .replace(/;/g, "\\;")
      .replace(/,/g, "\\,");
  }

  /**
   * Quebra linhas > 75 octetos (regra do iCalendar "line folding").
   * Implementação simples (por caracteres). Para PT-BR/ASCII funciona bem.
   */
  function foldLine(line) {
    const limit = 75;
    if (line.length <= limit) return line;

    let out = "";
    for (let i = 0; i < line.length; i += limit) {
      out += (i === 0 ? "" : "\r\n ") + line.slice(i, i + limit);
    }
    return out;
  }

  /** Gera um ID simples caso não exista ev.key */
  function cryptoRandomId() {
    // usa crypto se existir; fallback se não
    if (typeof crypto !== "undefined" && crypto.getRandomValues) {
      const arr = new Uint32Array(2);
      crypto.getRandomValues(arr);
      return (arr[0].toString(16) + arr[1].toString(16)).padStart(16, "0");
    }
    return String(Math.random()).slice(2) + String(Date.now());
  }

  /** Opcional: baixa o texto ICS como arquivo */
  function baixarArquivoICS(icsText, nomeArquivo = "agenda.ics") {
    console.log("icsText:");
    console.log(icsText);
    const blob = new Blob([icsText], { type: "text/calendar;charset=utf-8" });
    const url = URL.createObjectURL(blob);

    const a = document.createElement("a");
    a.href = url;
    a.download = nomeArquivo;
    document.body.appendChild(a);
    a.click();
    a.remove();

    URL.revokeObjectURL(url);
  }
})();
