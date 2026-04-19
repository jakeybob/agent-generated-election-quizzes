const data = window.WEST_SCOTLAND_QUIZ_DATA;

const answerScale = [
  { label: "Strongly disagree", value: -2, code: "A" },
  { label: "Disagree", value: -1, code: "B" },
  { label: "Mixed / unsure", value: 0, code: "C" },
  { label: "Agree", value: 1, code: "D" },
  { label: "Strongly agree", value: 2, code: "E" },
  { label: "Skip", value: null, code: "_" },
];

const state = {
  answers: {},
  results: [],
};

const minimumAnswers = 8;

const elements = {
  methodologyList: document.querySelector("#methodology-list"),
  questions: document.querySelector("#questions"),
  progressText: document.querySelector("#progress-text"),
  showResults: document.querySelector("#show-results"),
  resetAnswers: document.querySelector("#reset-answers"),
  copyLink: document.querySelector("#copy-link"),
  shareResult: document.querySelector("#share-result"),
  downloadCsv: document.querySelector("#download-csv"),
  downloadMd: document.querySelector("#download-md"),
  printResult: document.querySelector("#print-result"),
  statusMessage: document.querySelector("#status-message"),
  resultsSummary: document.querySelector("#results-summary"),
  resultsEmpty: document.querySelector("#results-empty"),
  resultsContent: document.querySelector("#results-content"),
  topMatchName: document.querySelector("#top-match-name"),
  topMatchSummary: document.querySelector("#top-match-summary"),
  topMatchScore: document.querySelector("#top-match-score"),
  topMatchCoverage: document.querySelector("#top-match-coverage"),
  barChart: document.querySelector("#bar-chart"),
  radarChart: document.querySelector("#radar-chart"),
  resultsTableBody: document.querySelector("#results-table tbody"),
  issueMatrix: document.querySelector("#issue-matrix"),
  unrankedList: document.querySelector("#unranked-list"),
};

function clamp(value, min, max) {
  return Math.max(min, Math.min(max, value));
}

function answerCount() {
  return Object.values(state.answers).filter((value) => value !== null && value !== undefined).length;
}

function setStatus(message) {
  elements.statusMessage.textContent = message;
}

function saveAnswers() {
  localStorage.setItem("west-scotland-quiz-answers", JSON.stringify(state.answers));
}

function loadSavedAnswers() {
  try {
    const raw = localStorage.getItem("west-scotland-quiz-answers");
    if (!raw) return;
    const parsed = JSON.parse(raw);
    if (parsed && typeof parsed === "object") {
      state.answers = parsed;
    }
  } catch {
    state.answers = {};
  }
}

function encodeAnswers() {
  return data.questions
    .map((question) => {
      const value = state.answers[question.id];
      const item = answerScale.find((entry) => entry.value === value);
      return item ? item.code : "_";
    })
    .join("");
}

function decodeAnswers(token) {
  if (!token) return;
  const map = Object.fromEntries(answerScale.map((entry) => [entry.code, entry.value]));
  data.questions.forEach((question, index) => {
    const code = token[index];
    if (Object.prototype.hasOwnProperty.call(map, code)) {
      state.answers[question.id] = map[code];
    }
  });
}

function updateShareUrl() {
  const url = new URL(window.location.href);
  url.searchParams.set("answers", encodeAnswers());
  window.history.replaceState({}, "", url);
  return url.toString();
}

function describeCoverage(score) {
  if (score >= 0.75) return "high";
  if (score >= 0.45) return "medium";
  return "low";
}

function calculateResults() {
  const answeredQuestions = data.questions.filter(
    (question) => state.answers[question.id] !== null && state.answers[question.id] !== undefined
  );

  if (!answeredQuestions.length) {
    return [];
  }

  const rankedEntities = data.entities.filter((entity) => Object.keys(entity.stances).length > 0);

  return rankedEntities
    .map((entity) => {
      let totalSimilarity = 0;
      let answeredWeight = 0;
      let coveredWeight = 0;

      answeredQuestions.forEach((question) => {
        const userValue = state.answers[question.id];
        const entityValue = entity.stances[question.id];
        const weight = 1;

        answeredWeight += weight;

        if (entityValue === undefined || entityValue === null) {
          return;
        }

        coveredWeight += weight;
        totalSimilarity += (1 - Math.abs(userValue - entityValue) / 4) * weight;
      });

      const rawSimilarity = coveredWeight > 0 ? totalSimilarity / coveredWeight : 0;
      const coverageRatio = answeredWeight > 0 ? coveredWeight / answeredWeight : 0;
      const finalScore = rawSimilarity * (0.35 + 0.65 * coverageRatio);

      return {
        entity,
        rawSimilarity,
        coverageRatio,
        finalScore,
      };
    })
    .sort((left, right) => right.finalScore - left.finalScore)
    .map((item, index) => ({
      ...item,
      rank: index + 1,
      percent: Math.round(item.finalScore * 100),
      coveragePercent: Math.round(item.coverageRatio * 100),
    }));
}

function buildMethodology() {
  data.methodology.forEach((line) => {
    const li = document.createElement("li");
    li.textContent = line;
    elements.methodologyList.append(li);
  });
}

function buildQuestions() {
  elements.questions.innerHTML = "";

  data.questions.forEach((question, index) => {
    const card = document.createElement("article");
    card.className = "question-card";
    card.dataset.questionId = question.id;

    const meta = document.createElement("div");
    meta.className = "question-meta";

    const title = document.createElement("strong");
    title.textContent = `Q${index + 1}`;

    const tag = document.createElement("span");
    tag.className = "tag";
    tag.textContent = data.categories[question.category]?.label || question.category;
    tag.style.backgroundColor = data.categories[question.category]?.color || "#666666";

    meta.append(title, tag);

    const body = document.createElement("p");
    body.textContent = question.text;

    const answers = document.createElement("div");
    answers.className = "answer-row";

    answerScale.forEach((choice) => {
      const button = document.createElement("button");
      button.type = "button";
      button.className = "button answer-button";
      button.textContent = choice.label;
      button.dataset.value = choice.value === null ? "null" : String(choice.value);
      button.addEventListener("click", () => {
        state.answers[question.id] = choice.value;
        saveAnswers();
        refresh();
        setStatus(`Saved answer for Q${index + 1}.`);
      });
      answers.append(button);
    });

    card.append(meta, body, answers);
    elements.questions.append(card);
  });
}

function syncSelectedButtons() {
  document.querySelectorAll(".question-card").forEach((card) => {
    const questionId = card.dataset.questionId;
    const selectedValue = state.answers[questionId];
    card.querySelectorAll(".answer-button").forEach((button) => {
      const buttonValue = button.dataset.value === "null" ? null : Number(button.dataset.value);
      button.classList.toggle("is-selected", buttonValue === selectedValue);
    });
  });
}

function buildBarChart(results) {
  elements.barChart.innerHTML = "";
  results.slice(0, 10).forEach((result) => {
    const row = document.createElement("div");
    row.className = "bar-row";

    const label = document.createElement("div");
    label.className = "bar-label";
    label.textContent = result.entity.shortName;

    const track = document.createElement("div");
    track.className = "bar-track";

    const fill = document.createElement("div");
    fill.className = "bar-fill";
    fill.style.width = `${clamp(result.percent, 0, 100)}%`;

    track.append(fill);

    const value = document.createElement("div");
    value.className = "bar-value";
    value.textContent = `${result.percent}%`;

    row.append(label, track, value);
    elements.barChart.append(row);
  });
}

function averageCategoryScore(entity, categoryId) {
  const categoryQuestions = data.questions.filter((question) => question.category === categoryId);
  const values = categoryQuestions
    .map((question) => entity.stances[question.id])
    .filter((value) => value !== undefined && value !== null);

  if (!values.length) return null;
  return values.reduce((sum, value) => sum + value, 0) / values.length;
}

function buildRadar(results) {
  const top = results.slice(0, 3);
  const categories = Object.keys(data.categories);

  if (!top.length) {
    elements.radarChart.innerHTML = "";
    return;
  }

  const size = 320;
  const center = size / 2;
  const radius = 110;
  const angleStep = (Math.PI * 2) / categories.length;
  const rings = [0.25, 0.5, 0.75, 1];

  const polygons = top
    .map((entry, index) => {
      const points = categories
        .map((categoryId, pointIndex) => {
          const average = averageCategoryScore(entry.entity, categoryId);
          const normalized = average === null ? 0.5 : (average + 2) / 4;
          const angle = -Math.PI / 2 + pointIndex * angleStep;
          const pointRadius = radius * normalized;
          const x = center + Math.cos(angle) * pointRadius;
          const y = center + Math.sin(angle) * pointRadius;
          return `${x.toFixed(1)},${y.toFixed(1)}`;
        })
        .join(" ");
      const color = ["#c95a3b", "#2f7d66", "#315b9b"][index] || "#7a4a92";
      return `<polygon points="${points}" fill="${color}22" stroke="${color}" stroke-width="2"></polygon>`;
    })
    .join("");

  const labels = categories
    .map((categoryId, index) => {
      const angle = -Math.PI / 2 + index * angleStep;
      const x = center + Math.cos(angle) * (radius + 24);
      const y = center + Math.sin(angle) * (radius + 24);
      return `<text x="${x.toFixed(1)}" y="${y.toFixed(1)}" text-anchor="middle" font-size="12" fill="#4d584e">${data.categories[categoryId].label}</text>`;
    })
    .join("");

  const axes = categories
    .map((_, index) => {
      const angle = -Math.PI / 2 + index * angleStep;
      const x = center + Math.cos(angle) * radius;
      const y = center + Math.sin(angle) * radius;
      return `<line x1="${center}" y1="${center}" x2="${x.toFixed(1)}" y2="${y.toFixed(1)}" stroke="rgba(31,42,36,0.14)"></line>`;
    })
    .join("");

  const ringSvg = rings
    .map((ring) => {
      const points = categories
        .map((_, index) => {
          const angle = -Math.PI / 2 + index * angleStep;
          const x = center + Math.cos(angle) * radius * ring;
          const y = center + Math.sin(angle) * radius * ring;
          return `${x.toFixed(1)},${y.toFixed(1)}`;
        })
        .join(" ");
      return `<polygon points="${points}" fill="none" stroke="rgba(31,42,36,0.12)"></polygon>`;
    })
    .join("");

  const legend = top
    .map((entry, index) => {
      const color = ["#c95a3b", "#2f7d66", "#315b9b"][index] || "#7a4a92";
      return `<div class="chip"><span style="display:inline-block;width:10px;height:10px;border-radius:999px;background:${color}"></span>${entry.entity.shortName}</div>`;
    })
    .join("");

  elements.radarChart.innerHTML = `
    <div>
      <svg viewBox="0 0 ${size} ${size}" width="100%" height="320" aria-label="Issue radar chart">
        ${ringSvg}
        ${axes}
        ${polygons}
        ${labels}
      </svg>
      <div style="display:flex;flex-wrap:wrap;gap:8px;justify-content:center;margin-top:10px;">${legend}</div>
    </div>
  `;
}

function buildResultsTable(results) {
  elements.resultsTableBody.innerHTML = "";
  results.slice(0, 12).forEach((result) => {
    const row = document.createElement("tr");
    row.innerHTML = `
      <td>${result.rank}</td>
      <td>
        <strong>${result.entity.name}</strong>
        <div style="margin-top:6px;color:#5e665e;font-size:0.9rem;">${result.entity.description}</div>
      </td>
      <td><span class="chip">${result.percent}%</span></td>
      <td>${result.coveragePercent}% (${describeCoverage(result.coverageRatio)})</td>
      <td>${result.entity.evidenceQuality}</td>
    `;
    elements.resultsTableBody.append(row);
  });
}

function toneFromValue(value) {
  if (value === undefined || value === null) return "unknown";
  if (value >= 1.5) return "strong-positive";
  if (value >= 0.5) return "positive";
  if (value <= -1.5) return "strong-negative";
  if (value <= -0.5) return "negative";
  return "neutral";
}

function buildIssueMatrix(results) {
  elements.issueMatrix.innerHTML = "";
  const top = results.slice(0, 5);
  const focusQuestions = [
    "independence_priority",
    "cut_income_tax",
    "build_social_housing",
    "faster_climate_action",
    "tougher_law_and_order",
    "welcoming_migration",
  ];

  const header = document.createElement("div");
  header.className = "matrix-row";
  header.innerHTML = `
    <div class="matrix-label">Issue</div>
    ${top.map((entry) => `<div class="matrix-label">${entry.entity.shortName}</div>`).join("")}
  `;
  elements.issueMatrix.append(header);

  focusQuestions.forEach((questionId) => {
    const question = data.questions.find((item) => item.id === questionId);
    const row = document.createElement("div");
    row.className = "matrix-row";

    const label = document.createElement("div");
    label.className = "matrix-label";
    label.textContent = question.shortLabel;
    row.append(label);

    top.forEach((entry) => {
      const value = entry.entity.stances[questionId];
      const cell = document.createElement("div");
      cell.className = "matrix-cell";
      cell.dataset.tone = toneFromValue(value);
      cell.textContent = value === undefined || value === null ? "n/a" : value > 0 ? `+${value}` : String(value);
      row.append(cell);
    });

    elements.issueMatrix.append(row);
  });
}

function buildUnrankedList() {
  const unranked = data.entities.filter((entity) => !Object.keys(entity.stances).length);
  elements.unrankedList.innerHTML = "";

  unranked.forEach((entity) => {
    const item = document.createElement("article");
    item.className = "unranked-item";
    item.innerHTML = `
      <h3>${entity.name}</h3>
      <p>${entity.summary}</p>
      <p><strong>Why not ranked:</strong> ${entity.manifestoStatus}</p>
      <ul>
        ${entity.sources
          .map((source) => `<li><a href="${source.url}" target="_blank" rel="noreferrer">${source.label}</a></li>`)
          .join("")}
      </ul>
    `;
    elements.unrankedList.append(item);
  });
}

function renderResults(results) {
  if (answerCount() < minimumAnswers) {
    elements.resultsContent.classList.add("hidden");
    elements.resultsEmpty.classList.remove("hidden");
    elements.resultsSummary.textContent = `Answer at least ${minimumAnswers} questions to generate a robust ranking.`;
    return;
  }

  const top = results[0];
  if (!top) return;

  elements.resultsEmpty.classList.add("hidden");
  elements.resultsContent.classList.remove("hidden");
  elements.resultsSummary.textContent = `Based on ${answerCount()} answered questions. Coverage shows how much public policy material was available for each entrant.`;
  elements.topMatchName.textContent = top.entity.name;
  elements.topMatchSummary.textContent = top.entity.summary;
  elements.topMatchScore.textContent = `${top.percent}%`;
  elements.topMatchCoverage.textContent = `coverage ${top.coveragePercent}%`;

  buildBarChart(results);
  buildRadar(results);
  buildResultsTable(results);
  buildIssueMatrix(results);
}

function refreshProgress() {
  elements.progressText.textContent = `${answerCount()} of ${data.questions.length} answered`;
}

function refresh() {
  syncSelectedButtons();
  refreshProgress();
  updateShareUrl();
  state.results = calculateResults();
  renderResults(state.results);
}

function downloadFile(name, mimeType, content) {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = name;
  link.click();
  URL.revokeObjectURL(url);
}

function exportResultsCsv() {
  if (!state.results.length) {
    setStatus("Answer enough questions first, then export the ranking.");
    return;
  }

  const rows = [
    ["rank", "name", "match_percent", "coverage_percent", "evidence_quality", "summary"],
    ...state.results.map((result) => [
      result.rank,
      result.entity.name,
      result.percent,
      result.coveragePercent,
      result.entity.evidenceQuality,
      result.entity.summary,
    ]),
  ];

  const csv = rows
    .map((row) => row.map((cell) => `"${String(cell).replaceAll(`"`, `""`)}"`).join(","))
    .join("\n");

  downloadFile("west-scotland-quiz-results.csv", "text/csv;charset=utf-8", `${csv}\n`);
  setStatus("Downloaded results CSV.");
}

function exportResultsMarkdown() {
  if (!state.results.length) {
    setStatus("Answer enough questions first, then export the summary.");
    return;
  }

  const lines = [
    "# West Scotland Region quiz result",
    "",
    `Generated: ${new Date().toISOString()}`,
    "",
    `Answered questions: ${answerCount()} of ${data.questions.length}`,
    "",
    "## Ranking",
    "",
  ];

  state.results.slice(0, 12).forEach((result) => {
    lines.push(`- ${result.rank}. ${result.entity.name} - ${result.percent}% match, ${result.coveragePercent}% coverage`);
  });

  lines.push("");
  lines.push("## Top match");
  lines.push("");
  lines.push(`**${state.results[0].entity.name}**`);
  lines.push("");
  lines.push(state.results[0].entity.summary);
  lines.push("");
  lines.push(`Share URL: ${window.location.href}`);
  lines.push("");

  downloadFile("west-scotland-quiz-results.md", "text/markdown;charset=utf-8", `${lines.join("\n")}\n`);
  setStatus("Downloaded results Markdown.");
}

function copyShareLink() {
  const url = updateShareUrl();
  navigator.clipboard
    .writeText(url)
    .then(() => setStatus("Copied share link."))
    .catch(() => setStatus("Could not copy automatically. The URL in the address bar contains your answers."));
}

async function shareResult() {
  if (!navigator.share) {
    copyShareLink();
    return;
  }

  const url = updateShareUrl();
  const top = state.results[0];
  try {
    await navigator.share({
      title: "West Scotland 2026 alignment quiz",
      text: top ? `My top match is ${top.entity.name} at ${top.percent}%` : "West Scotland 2026 alignment quiz",
      url,
    });
    setStatus("Shared result.");
  } catch {
    setStatus("Share cancelled.");
  }
}

function resetAnswers() {
  state.answers = {};
  saveAnswers();
  refresh();
  setStatus("Answers cleared.");
}

function initFromUrl() {
  const url = new URL(window.location.href);
  const token = url.searchParams.get("answers");
  if (token) {
    decodeAnswers(token);
  }
}

function bindEvents() {
  elements.showResults.addEventListener("click", () => {
    refresh();
    if (answerCount() < minimumAnswers) {
      setStatus(`Please answer at least ${minimumAnswers} questions for a more stable ranking.`);
      return;
    }
    setStatus("Results updated.");
    elements.resultsContent.scrollIntoView({ behavior: "smooth", block: "start" });
  });

  elements.resetAnswers.addEventListener("click", resetAnswers);
  elements.copyLink.addEventListener("click", copyShareLink);
  elements.shareResult.addEventListener("click", shareResult);
  elements.downloadCsv.addEventListener("click", exportResultsCsv);
  elements.downloadMd.addEventListener("click", exportResultsMarkdown);
  elements.printResult.addEventListener("click", () => window.print());
}

function init() {
  loadSavedAnswers();
  initFromUrl();
  buildMethodology();
  buildQuestions();
  buildUnrankedList();
  bindEvents();
  refresh();
}

init();
