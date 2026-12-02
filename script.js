
const API_BASE_URL = "https://room-type-prediction-t9t5.onrender.com";
const PREDICT_ENDPOINT = `${API_BASE_URL}/predict`;
const HEALTH_ENDPOINT = `${API_BASE_URL}/`;
const THEME_KEY = "nycAirbnbTheme";
const HISTORY_KEY = "nycAirbnbPredictionHistory";
const MAX_HISTORY = 200;

const REDUCE_MOTION = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

const ROOM_CLASSES = [
  { key: "Entire home/apt", label: "Entire home", rows: 7, cols: 2, height: "95%" },
  { key: "Private room", label: "Private room", rows: 6, cols: 2, height: "72%" },
  { key: "Shared room", label: "Shared room", rows: 4, cols: 2, height: "49%" }
];

const EXAMPLES = [
  {
    latitude: 40.7484,
    longitude: -73.9857,
    price: 120,
    minimum_nights: 2,
    number_of_reviews: 84,
    reviews_per_month: 2.3,
    calculated_host_listings_count: 1,
    availability_365: 210,
    neighbourhood_group: "Manhattan",
    neighbourhood: "Midtown"
  },
  {
    latitude: 40.6782,
    longitude: -73.9442,
    price: 55,
    minimum_nights: 1,
    number_of_reviews: 210,
    reviews_per_month: 4.1,
    calculated_host_listings_count: 3,
    availability_365: 300,
    neighbourhood_group: "Brooklyn",
    neighbourhood: "Bedford-Stuyvesant"
  },
  {
    latitude: 40.7282,
    longitude: -73.7949,
    price: 38,
    minimum_nights: 3,
    number_of_reviews: 12,
    reviews_per_month: 0.6,
    calculated_host_listings_count: 1,
    availability_365: 90,
    neighbourhood_group: "Queens",
    neighbourhood: "Flushing"
  }
];

const form = document.getElementById("predictForm");
const exampleBtn = document.getElementById("exampleBtn");
const predictBtn = document.getElementById("predictBtn");
const formError = document.getElementById("formError");
const availabilityInput = document.getElementById("availability_365");
const availabilityValue = document.getElementById("availabilityValue");
const resultEmpty = document.getElementById("resultEmpty");
const resultContent = document.getElementById("resultContent");
const predictedName = document.getElementById("predictedName");
const buildingsRow = document.getElementById("buildingsRow");
const probList = document.getElementById("probList");
const totalPredictions = document.getElementById("totalPredictions");
const mostPredicted = document.getElementById("mostPredicted");
const averageConfidence = document.getElementById("averageConfidence");
const historyCount = document.getElementById("historyCount");
const historyTableBody = document.getElementById("historyTableBody");
const exportCsvBtn = document.getElementById("exportCsvBtn");
const clearHistoryBtn = document.getElementById("clearHistoryBtn");

let predictionHistory = [];
let exampleIndex = 0;

function initializeTheme() {
  const themeToggle = document.getElementById("themeToggle");
  const themeIcon = document.getElementById("themeIcon");
  const themeLabel = document.getElementById("themeLabel");

  let theme = localStorage.getItem(THEME_KEY) === "light" ? "light" : "dark";

  function applyTheme(value) {
    theme = value;
    document.documentElement.setAttribute("data-theme", theme);

    if (themeIcon) {
      themeIcon.textContent = theme === "dark" ? "☀" : "☾";
    }

    if (themeLabel) {
      themeLabel.textContent = theme === "dark" ? "Light mode" : "Dark mode";
    }

    if (themeToggle) {
      themeToggle.setAttribute(
        "aria-label",
        theme === "dark" ? "Switch to light mode" : "Switch to dark mode"
      );
    }

    document.querySelector('meta[name="theme-color"]')?.setAttribute(
      "content",
      theme === "dark" ? "#080d19" : "#edf2f9"
    );

    localStorage.setItem(THEME_KEY, theme);

    requestAnimationFrame(drawCharts);
  }

  applyTheme(theme);

  themeToggle?.addEventListener("click", () => {
    applyTheme(theme === "dark" ? "light" : "dark");
  });
}

function resetFormToDefaults() {
  form.reset();

  form.querySelectorAll('input[type="number"], input[type="text"]').forEach(input => {
    input.value = "";
  });

  const borough = document.getElementById("neighbourhood_group");

  if (borough) {
    borough.value = "";
  }

  if (availabilityInput) {
    availabilityInput.value = "0";
  }

  if (availabilityValue) {
    availabilityValue.textContent = "0";
  }

  if (formError) {
    formError.textContent = "";
  }
}

function buildSkylineLights() {
  const skyline = document.getElementById("skylineBg");

  if (!skyline) return;

  skyline.querySelectorAll(".window-light").forEach(light => light.remove());

  for (let i = 0; i < 65; i++) {
    const light = document.createElement("span");

    light.className = "window-light";
    light.style.left = `${Math.random() * 100}%`;
    light.style.bottom = `${Math.random() * 25}%`;
    light.style.animationDelay = `${Math.random() * 5}s`;
    light.style.opacity = String(Math.random() * 0.6);

    skyline.appendChild(light);
  }
}

function loadHistory() {
  try {
    const saved = JSON.parse(localStorage.getItem(HISTORY_KEY) || "[]");

    if (!Array.isArray(saved)) {
      predictionHistory = [];
      return;
    }

    predictionHistory = saved.filter(record => {
      return (
        record &&
        record.payload &&
        typeof record.predicted === "string" &&
        typeof record.confidence === "number" &&
        Array.isArray(record.probabilities)
      );
    }).slice(0, MAX_HISTORY);
  } catch {
    predictionHistory = [];
  }
}

function saveHistory() {
  try {
    localStorage.setItem(HISTORY_KEY, JSON.stringify(predictionHistory));
  } catch {
    formError.textContent = "Unable to save prediction history in this browser.";
  }
}

function getProbabilities(result) {
  const raw = result.Probability ?? result.probabilities;

  if (!raw) {
    throw new Error("The API response does not contain Probability.");
  }

  let values;

  if (Array.isArray(raw)) {
    values = raw.map(Number);
  } else if (typeof raw === "object") {
    values = ROOM_CLASSES.map(room => {
      return Number(raw[room.key] ?? raw[room.label] ?? 0);
    });
  } else {
    throw new Error("Invalid probability format received from the API.");
  }

  if (values.length !== ROOM_CLASSES.length || values.some(value => !Number.isFinite(value) || value < 0)) {
    throw new Error("The API returned invalid room probabilities.");
  }

  if (values.some(value => value > 1)) {
    values = values.map(value => value / 100);
  }

  const total = values.reduce((sum, value) => sum + value, 0);

  if (total <= 0) {
    throw new Error("The API returned zero probabilities.");
  }

  return ROOM_CLASSES.map((room, index) => ({
    ...room,
    prob: values[index] / total
  }));
}

function getConfidence(predicted, probabilities) {
  const matching = probabilities.find(room => room.key === predicted);

  if (matching) {
    return Math.round(matching.prob * 100);
  }

  return Math.round(Math.max(...probabilities.map(room => room.prob)) * 100);
}

function setLoading(loading) {
  predictBtn.disabled = loading;
  predictBtn.classList.toggle("loading", loading);

  const label = predictBtn.querySelector(".btn-label");

  if (label) {
    label.textContent = loading ? "Predicting..." : "Predict room type";
  }
}

function validateForm() {
  if (!form.reportValidity()) {
    return false;
  }

  const numericFields = [
    "latitude",
    "longitude",
    "price",
    "minimum_nights",
    "number_of_reviews",
    "reviews_per_month",
    "calculated_host_listings_count",
    "availability_365"
  ];

  for (const name of numericFields) {
    const input = form.elements[name];
    const value = Number(input.value);

    if (input.value.trim() === "" || !Number.isFinite(value)) {
      formError.textContent = `Please enter a valid ${name.replaceAll("_", " ")}.`;
      input.focus();
      return false;
    }
  }

  if (!form.elements.neighbourhood_group.value) {
    formError.textContent = "Please select a borough.";
    form.elements.neighbourhood_group.focus();
    return false;
  }

  if (!form.elements.neighbourhood.value.trim()) {
    formError.textContent = "Please enter a neighbourhood.";
    form.elements.neighbourhood.focus();
    return false;
  }

  return true;
}

function getFormPayload() {
  return {
    latitude: Number(form.elements.latitude.value),
    longitude: Number(form.elements.longitude.value),
    price: Number(form.elements.price.value),
    minimum_nights: Number(form.elements.minimum_nights.value),
    number_of_reviews: Number(form.elements.number_of_reviews.value),
    reviews_per_month: Number(form.elements.reviews_per_month.value),
    calculated_host_listings_count: Number(form.elements.calculated_host_listings_count.value),
    availability_365: Number(form.elements.availability_365.value),
    neighbourhood_group: form.elements.neighbourhood_group.value,
    neighbourhood: form.elements.neighbourhood.value.trim()
  };
}

function buildBuildings(paired, predicted) {
  buildingsRow.innerHTML = "";

  paired.forEach(room => {
    const column = document.createElement("div");
    column.className = "building-col";

    const building = document.createElement("div");
    building.className = "building";
    building.style.setProperty("--h", "18%");

    const totalWindows = room.rows * room.cols;
    const litCount = Math.round(totalWindows * room.prob);

    for (let i = 0; i < totalWindows; i++) {
      const windowElement = document.createElement("div");
      windowElement.className = "win";
      building.appendChild(windowElement);
    }

    const caption = document.createElement("div");
    caption.className = "building-caption";
    caption.textContent = room.label;

    column.append(building, caption);
    buildingsRow.appendChild(column);

    requestAnimationFrame(() => {
      setTimeout(() => {
        building.style.setProperty("--h", room.height);

        const windows = building.querySelectorAll(".win");

        windows.forEach((windowElement, index) => {
          if (index < litCount) {
            setTimeout(
              () => windowElement.classList.add("lit"),
              REDUCE_MOTION ? 0 : 60 * index + 300
            );
          }
        });

        if (room.key === predicted) {
          building.style.boxShadow = "0 0 22px -4px var(--cyan)";
        }
      }, REDUCE_MOTION ? 0 : 80);
    });
  });
}

function animateCount(element, target) {
  if (REDUCE_MOTION) {
    element.textContent = `${target}%`;
    return;
  }

  const duration = 700;
  const start = performance.now();

  function tick(now) {
    const progress = Math.min(1, (now - start) / duration);
    const eased = 1 - Math.pow(1 - progress, 3);

    element.textContent = `${Math.round(target * eased)}%`;

    if (progress < 1) {
      requestAnimationFrame(tick);
    }
  }

  requestAnimationFrame(tick);
}

function buildProbList(paired, predicted) {
  probList.innerHTML = "";

  [...paired].sort((a, b) => b.prob - a.prob).forEach(room => {
    const row = document.createElement("div");
    row.className = `prob-row${room.key === predicted ? " top" : ""}`;

    const name = document.createElement("span");
    name.className = "name";
    name.textContent = room.label;

    const value = document.createElement("span");
    value.className = "value";
    value.textContent = "0%";

    const track = document.createElement("div");
    track.className = "prob-track";

    const fill = document.createElement("div");
    fill.className = "prob-fill";

    track.appendChild(fill);
    row.append(name, value, track);
    probList.appendChild(row);

    const percentage = Math.round(room.prob * 100);

    requestAnimationFrame(() => {
      setTimeout(() => {
        fill.style.width = `${percentage}%`;
        animateCount(value, percentage);
      }, REDUCE_MOTION ? 0 : 150);
    });
  });
}

function displayPrediction(result) {
  const predicted = result.Predicted_room_type ?? result.predicted_room_type;

  if (typeof predicted !== "string" || !ROOM_CLASSES.some(room => room.key === predicted)) {
    throw new Error("The API returned an unknown room type.");
  }

  const probabilities = getProbabilities(result);

  predictedName.textContent = predicted;
  resultEmpty.hidden = true;
  resultContent.hidden = false;

  buildBuildings(probabilities, predicted);
  buildProbList(probabilities, predicted);

  return probabilities;
}

function savePrediction(payload, result) {
  const probabilities = getProbabilities(result);

  const record = {
    id: Date.now(),
    timestamp: new Date().toISOString(),
    payload,
    predicted: result.Predicted_room_type ?? result.predicted_room_type,
    probabilities: probabilities.map(room => ({
      name: room.key,
      probability: room.prob
    })),
    confidence: getConfidence(
      result.Predicted_room_type ?? result.predicted_room_type,
      probabilities
    )
  };

  predictionHistory.unshift(record);
  predictionHistory = predictionHistory.slice(0, MAX_HISTORY);

  saveHistory();
}

function renderHistory() {
  renderStats();
  renderHistoryTable();
  drawCharts();
}

function renderStats() {
  const total = predictionHistory.length;

  totalPredictions.textContent = String(total);

  if (total === 0) {
    mostPredicted.textContent = "—";
    averageConfidence.textContent = "0%";
    historyCount.textContent = "0 records";
    return;
  }

  const counts = {};

  predictionHistory.forEach(record => {
    counts[record.predicted] = (counts[record.predicted] || 0) + 1;
  });

  const mostCommon = Object.entries(counts).sort((a, b) => b[1] - a[1])[0];

  mostPredicted.textContent = mostCommon ? mostCommon[0] : "—";

  const average = predictionHistory.reduce(
    (sum, record) => sum + record.confidence,
    0
  ) / total;

  averageConfidence.textContent = `${Math.round(average)}%`;
  historyCount.textContent = `${total} ${total === 1 ? "record" : "records"}`;
}

function renderHistoryTable() {
  historyTableBody.innerHTML = "";

  if (predictionHistory.length === 0) {
    const row = document.createElement("tr");
    const cell = document.createElement("td");

    cell.colSpan = 4;
    cell.className = "history-empty";
    cell.textContent = "No predictions yet. Make your first prediction to see it here.";

    row.appendChild(cell);
    historyTableBody.appendChild(row);
    return;
  }

  predictionHistory.slice(0, 20).forEach(record => {
    const row = document.createElement("tr");
    const dateCell = document.createElement("td");
    const date = new Date(record.timestamp);

    dateCell.textContent = Number.isNaN(date.getTime())
      ? "Unknown"
      : date.toLocaleString();

    const locationCell = document.createElement("td");
    locationCell.textContent =
      `${record.payload.neighbourhood}, ${record.payload.neighbourhood_group}`;

    const roomCell = document.createElement("td");
    roomCell.className = "history-room";
    roomCell.textContent = record.predicted;

    const confidenceCell = document.createElement("td");
    confidenceCell.className = "history-confidence";
    confidenceCell.textContent = `${record.confidence}%`;

    row.append(dateCell, locationCell, roomCell, confidenceCell);
    historyTableBody.appendChild(row);
  });
}

function prepareCanvas(canvas) {
  if (!canvas) return null;

  const rect = canvas.getBoundingClientRect();

  if (!rect.width || !rect.height) return null;

  const ratio = window.devicePixelRatio || 1;

  canvas.width = Math.round(rect.width * ratio);
  canvas.height = Math.round(rect.height * ratio);

  const context = canvas.getContext("2d");

  if (!context) return null;

  context.setTransform(ratio, 0, 0, ratio, 0, 0);

  return {
    context,
    width: rect.width,
    height: rect.height
  };
}

function drawCharts() {
  drawDistributionChart();
  drawConfidenceChart();
}

function drawDistributionChart() {
  const chart = prepareCanvas(document.getElementById("distributionChart"));

  if (!chart) return;

  const { context: ctx, width, height } = chart;

  ctx.clearRect(0, 0, width, height);

  const counts = ROOM_CLASSES.map(room => ({
    name: room.label,
    count: predictionHistory.filter(record => record.predicted === room.key).length
  }));

  const max = Math.max(1, ...counts.map(item => item.count));
  const chartTop = 15;
  const chartBottom = height - 40;
  const chartHeight = chartBottom - chartTop;
  const slot = width / counts.length;
  const barWidth = Math.min(48, slot * 0.43);

  ctx.font = "10px Inter";
  ctx.textAlign = "center";

  for (let i = 0; i <= 3; i++) {
    const y = chartTop + chartHeight / 3 * i;

    ctx.strokeStyle = getComputedStyle(document.documentElement)
      .getPropertyValue("--chart-grid").trim();

    ctx.beginPath();
    ctx.moveTo(25, y);
    ctx.lineTo(width - 8, y);
    ctx.stroke();
  }

  counts.forEach((item, index) => {
    const barHeight = item.count / max * chartHeight;
    const x = slot * index + (slot - barWidth) / 2;
    const y = chartBottom - barHeight;

    const gradient = ctx.createLinearGradient(0, y, 0, chartBottom);

    gradient.addColorStop(0, "#42d9e8");
    gradient.addColorStop(1, "#7864e8");

    ctx.fillStyle = "rgba(66, 217, 232, .08)";
    ctx.fillRect(x, chartTop, barWidth, chartHeight);

    ctx.fillStyle = gradient;

    if (barHeight > 0) {
      ctx.beginPath();
      ctx.roundRect(x, y, barWidth, barHeight, 6);
      ctx.fill();
    }

    ctx.fillStyle = getComputedStyle(document.documentElement)
      .getPropertyValue("--text").trim();

    ctx.font = "11px JetBrains Mono";
    ctx.fillText(String(item.count), x + barWidth / 2, Math.max(12, y - 7));

    ctx.fillStyle = getComputedStyle(document.documentElement)
      .getPropertyValue("--muted").trim();

    ctx.font = "9px Inter";

    ctx.fillText(
      ["Entire home", "Private room", "Shared room"][index],
      slot * index + slot / 2,
      height - 17
    );
  });
}

function drawConfidenceChart() {
  const chart = prepareCanvas(document.getElementById("confidenceChart"));

  if (!chart) return;

  const { context: ctx, width, height } = chart;

  ctx.clearRect(0, 0, width, height);

  const records = predictionHistory.slice(0, 10).reverse();
  const left = 30;
  const right = width - 12;
  const top = 20;
  const bottom = height - 38;
  const chartHeight = bottom - top;
  const chartWidth = right - left;

  const textColor = getComputedStyle(document.documentElement)
    .getPropertyValue("--muted").trim();

  const gridColor = getComputedStyle(document.documentElement)
    .getPropertyValue("--chart-grid").trim();

  ctx.font = "9px JetBrains Mono";
  ctx.fillStyle = textColor;
  ctx.textAlign = "right";

  [0, 50, 100].forEach(value => {
    const y = bottom - value / 100 * chartHeight;

    ctx.fillText(`${value}%`, left - 7, y + 3);

    ctx.strokeStyle = gridColor;
    ctx.beginPath();
    ctx.moveTo(left, y);
    ctx.lineTo(right, y);
    ctx.stroke();
  });

  if (records.length === 0) {
    ctx.fillStyle = textColor;
    ctx.textAlign = "center";
    ctx.font = "11px Inter";
    ctx.fillText("Your prediction trends will appear here", width / 2, height / 2);
    return;
  }

  const points = records.map((record, index) => ({
    x: records.length === 1
      ? left + chartWidth / 2
      : left + index / (records.length - 1) * chartWidth,
    y: bottom - record.confidence / 100 * chartHeight,
    confidence: record.confidence
  }));

  const gradient = ctx.createLinearGradient(0, top, 0, bottom);

  gradient.addColorStop(0, "rgba(66, 217, 232, .24)");
  gradient.addColorStop(1, "rgba(66, 217, 232, 0)");

  ctx.beginPath();
  ctx.moveTo(points[0].x, bottom);

  points.forEach(point => ctx.lineTo(point.x, point.y));

  ctx.lineTo(points[points.length - 1].x, bottom);
  ctx.closePath();

  ctx.fillStyle = gradient;
  ctx.fill();

  ctx.beginPath();

  points.forEach((point, index) => {
    if (index === 0) {
      ctx.moveTo(point.x, point.y);
    } else {
      ctx.lineTo(point.x, point.y);
    }
  });

  ctx.strokeStyle = "#42d9e8";
  ctx.lineWidth = 2.5;
  ctx.lineJoin = "round";
  ctx.stroke();

  points.forEach((point, index) => {
    ctx.beginPath();
    ctx.arc(point.x, point.y, 4, 0, Math.PI * 2);
    ctx.fillStyle = "#42d9e8";
    ctx.fill();

    ctx.beginPath();
    ctx.arc(point.x, point.y, 7, 0, Math.PI * 2);
    ctx.strokeStyle = "rgba(66, 217, 232, .25)";
    ctx.lineWidth = 2;
    ctx.stroke();

    if (records.length <= 5 || index === 0 || index === points.length - 1) {
      ctx.fillStyle = getComputedStyle(document.documentElement)
        .getPropertyValue("--text").trim();

      ctx.font = "9px JetBrains Mono";
      ctx.textAlign = "center";
      ctx.fillText(`${point.confidence}%`, point.x, point.y - 11);
    }
  });

  ctx.fillStyle = textColor;
  ctx.font = "9px Inter";
  ctx.textAlign = "center";

  points.forEach((point, index) => {
    if (records.length <= 5 || index === 0 || index === points.length - 1) {
      ctx.fillText(String(index + 1), point.x, height - 15);
    }
  });
}

function escapeCsv(value) {
  const text = String(value ?? "");
  return `"${text.replace(/"/g, '""')}"`;
}

function exportHistoryCsv() {
  if (predictionHistory.length === 0) {
    formError.textContent = "There is no prediction history to export yet.";
    return;
  }

  const headers = [
    "Date and Time",
    "Latitude",
    "Longitude",
    "Borough",
    "Neighbourhood",
    "Price USD",
    "Minimum Nights",
    "Total Reviews",
    "Reviews Per Month",
    "Host Listings",
    "Availability Days",
    "Predicted Room Type",
    "Confidence",
    "Entire Home Probability",
    "Private Room Probability",
    "Shared Room Probability"
  ];

  const rows = predictionHistory.map(record => {
    const payload = record.payload;

    const probabilities = Object.fromEntries(
      record.probabilities.map(item => [item.name, item.probability])
    );

    const date = new Date(record.timestamp);

    return [
      Number.isNaN(date.getTime()) ? record.timestamp : date.toLocaleString(),
      payload.latitude,
      payload.longitude,
      payload.neighbourhood_group,
      payload.neighbourhood,
      payload.price,
      payload.minimum_nights,
      payload.number_of_reviews,
      payload.reviews_per_month,
      payload.calculated_host_listings_count,
      payload.availability_365,
      record.predicted,
      `${record.confidence}%`,
      `${Math.round((probabilities["Entire home/apt"] || 0) * 100)}%`,
      `${Math.round((probabilities["Private room"] || 0) * 100)}%`,
      `${Math.round((probabilities["Shared room"] || 0) * 100)}%`
    ];
  });

  const csv = [
    headers.map(escapeCsv).join(","),
    ...rows.map(row => row.map(escapeCsv).join(","))
  ].join("\r\n");

  const blob = new Blob(["\uFEFF" + csv], {
    type: "text/csv;charset=utf-8;"
  });

  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");

  link.href = url;
  link.download = `NYC_Airbnb_Prediction_Report_${new Date().toISOString().slice(0, 10)}.csv`;

  document.body.appendChild(link);
  link.click();
  link.remove();

  setTimeout(() => URL.revokeObjectURL(url), 1000);

  formError.textContent = "";
}

async function checkApiStatus() {
  const statusElement = document.getElementById("apiStatus");

  if (!statusElement) return;

  const statusText = statusElement.lastChild;

  try {
    const response = await fetch(HEALTH_ENDPOINT);

    if (!response.ok) {
      throw new Error("API unavailable");
    }

    statusElement.classList.add("online");
    statusElement.classList.remove("offline");

    if (statusText) {
      statusText.textContent = "API connected";
    }
  } catch {
    statusElement.classList.add("offline");
    statusElement.classList.remove("online");

    if (statusText) {
      statusText.textContent = "API unreachable";
    }
  }
}

exampleBtn.addEventListener("click", () => {
  const data = EXAMPLES[exampleIndex % EXAMPLES.length];

  exampleIndex++;

  Object.entries(data).forEach(([key, value]) => {
    const element = form.elements[key];

    if (element) {
      element.value = value;
    }
  });

  availabilityValue.textContent = String(data.availability_365);
  formError.textContent = "";
});

availabilityInput.addEventListener("input", () => {
  availabilityValue.textContent = availabilityInput.value;
});

form.addEventListener("submit", async event => {
  event.preventDefault();

  formError.textContent = "";

  if (!validateForm()) {
    return;
  }

  const payload = getFormPayload();

  setLoading(true);

  try {
    const response = await fetch(PREDICT_ENDPOINT, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "Accept": "application/json"
      },
      body: JSON.stringify(payload)
    });

    const responseText = await response.text();

    let data;

    try {
      data = JSON.parse(responseText);
    } catch {
      throw new Error(
        `The server returned an invalid response. HTTP status: ${response.status}`
      );
    }

    if (!response.ok) {
      const detail = data.detail || data.message || "Prediction request failed.";
      throw new Error(typeof detail === "string" ? detail : JSON.stringify(detail));
    }

    const result = data.result ?? data;

    const probabilities = displayPrediction(result);

    savePrediction(payload, {
      ...result,
      Predicted_room_type: result.Predicted_room_type ?? result.predicted_room_type,
      Probability: probabilities.map(room => room.prob)
    });

    renderHistory();
  } catch (error) {
    formError.textContent =
      error.message.includes("Failed to fetch")
        ? "Cannot connect to the FastAPI server. Start your backend at http://127.0.0.1:8000 and check CORS settings."
        : error.message;

    console.error("Prediction error:", error);
  } finally {
    setLoading(false);
    checkApiStatus();
  }
});

exportCsvBtn.addEventListener("click", exportHistoryCsv);

clearHistoryBtn.addEventListener("click", () => {
  if (predictionHistory.length === 0) return;

  if (!window.confirm("Are you sure you want to clear all saved prediction history?")) {
    return;
  }

  predictionHistory = [];
  saveHistory();
  renderHistory();
});

document.addEventListener("DOMContentLoaded", () => {
  initializeTheme();
  resetFormToDefaults();
  loadHistory();
  buildSkylineLights();
  checkApiStatus();
  renderHistory();
});

window.addEventListener("resize", drawCharts);

window.addEventListener("pageshow", event => {
  if (event.persisted) {
    resetFormToDefaults();
  }
});
