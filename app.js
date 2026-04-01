const METRIC_BUTTON_ORDER = [
  "spend",
  "revenue",
  "conversions",
  "cpc",
  "cpr",
  "roas",
  "roi",
  "aov"
];

const METRICS = {
  spend: {
    label: "Spend",
    formatter: (value) => formatCurrency(value),
    direction: "higher"
  },
  revenue: {
    label: "Revenue",
    formatter: (value) => formatCurrency(value),
    direction: "higher"
  },
  impressions: {
    label: "Impressions",
    formatter: (value) => formatNumber(value),
    direction: "higher"
  },
  clicks: {
    label: "Clicks",
    formatter: (value) => formatNumber(value),
    direction: "higher"
  },
  conversions: {
    label: "Results",
    formatter: (value) => formatNumber(value),
    direction: "higher"
  },
  ctr: {
    label: "CTR",
    formatter: (value) => `${value.toFixed(2)}%`,
    direction: "higher"
  },
  cvr: {
    label: "CVR",
    formatter: (value) => `${value.toFixed(2)}%`,
    direction: "higher"
  },
  cpc: {
    label: "CPC",
    formatter: (value) => formatCurrency(value),
    direction: "lower"
  },
  cpr: {
    label: "Cost / Result",
    formatter: (value) => formatCurrency(value),
    direction: "lower"
  },
  roas: {
    label: "ROAS",
    formatter: (value) => `${value.toFixed(2)}x`,
    direction: "higher"
  },
  roi: {
    label: "ROI",
    formatter: (value) => `${value.toFixed(1)}%`,
    direction: "higher"
  },
  aov: {
    label: "AOV",
    formatter: (value) => formatCurrency(value),
    direction: "higher"
  }
};

const RESULT_ACTION_TYPES =
  Array.isArray(window.APP_CONFIG?.resultActionTypes) &&
  window.APP_CONFIG.resultActionTypes.length
    ? window.APP_CONFIG.resultActionTypes
    : [
        "purchase",
        "omni_purchase",
        "offsite_conversion.fb_pixel_purchase"
      ];

const ZOOM_PRESETS = [
  { id: "7d", label: "7 days", days: 7 },
  { id: "30d", label: "30 days", days: 30 },
  { id: "90d", label: "90 days", days: 90 },
  { id: "365d", label: "12 months", days: 365 },
  { id: "all", label: "All history", days: null }
];

const CROSS_REFERENCE_PAIRS = [
  {
    id: "spend_revenue",
    label: "Spend vs Revenue",
    primary: "spend",
    secondary: "revenue",
    summaryLabel: "ROAS / ROI",
    summaryFormatter: (summary) => `${summary.roas.toFixed(2)}x and ${summary.roi.toFixed(1)}%`,
    description: "Best for checking whether extra budget is producing proportional return."
  },
  {
    id: "clicks_results",
    label: "Clicks vs Results",
    primary: "clicks",
    secondary: "conversions",
    summaryLabel: "CVR",
    summaryFormatter: (summary) => `${summary.cvr.toFixed(2)}%`,
    description: "Best for spotting landing page, offer, or checkout drop-off."
  },
  {
    id: "spend_results",
    label: "Spend vs Results",
    primary: "spend",
    secondary: "conversions",
    summaryLabel: "Cost / Result",
    summaryFormatter: (summary) => formatCurrency(summary.cpr),
    description: "Best for understanding whether your cost to acquire each result is staying efficient."
  },
  {
    id: "revenue_results",
    label: "Revenue vs Results",
    primary: "revenue",
    secondary: "conversions",
    summaryLabel: "AOV",
    summaryFormatter: (summary) => formatCurrency(summary.aov),
    description: "Best for checking whether each result is holding its value, not just its volume."
  },
  {
    id: "cpc_roas",
    label: "CPC vs ROAS",
    primary: "cpc",
    secondary: "roas",
    summaryLabel: "ROAS",
    summaryFormatter: (summary) => `${summary.roas.toFixed(2)}x`,
    description: "Best for testing whether higher traffic costs are still creating enough margin to justify spend."
  }
];

const state = {
  allRecords: [],
  filteredRecords: [],
  isLiveSource: false,
  selectedMetric: "roas",
  selectedPair: "spend_revenue",
  selectedPreset: "all",
  selectedCampaignId: "all",
  selectedMonthKey: null,
  selectedAccountId: "",
  sourceLabel: "Waiting for backend"
};

const elements = {
  accountId: document.getElementById("account-id"),
  accountSelect: document.getElementById("account-select"),
  campaignSelect: document.getElementById("campaign-select"),
  loadAccountsButton: document.getElementById("load-accounts-button"),
  dataSourceLabel: document.getElementById("data-source-label"),
  connectionLabel: document.getElementById("connection-label"),
  metricButtons: document.getElementById("metric-buttons"),
  pairButtons: document.getElementById("pair-buttons"),
  pairLegend: document.getElementById("pair-legend"),
  pairCaption: document.getElementById("pair-caption"),
  pairInsightTitle: document.getElementById("pair-insight-title"),
  pairInsightList: document.getElementById("pair-insight-list"),
  zoomPresets: document.getElementById("zoom-presets"),
  endpointInput: document.getElementById("endpoint-input"),
  loadEndpointButton: document.getElementById("load-endpoint-button"),
  fileInput: document.getElementById("file-input"),
  startDate: document.getElementById("start-date"),
  endDate: document.getElementById("end-date"),
  applyRangeButton: document.getElementById("apply-range-button"),
  statusMessage: document.getElementById("status-message"),
  kpiGrid: document.getElementById("kpi-grid"),
  overviewCaption: document.getElementById("overview-caption"),
  campaignCaption: document.getElementById("campaign-caption"),
  campaignChart: document.getElementById("campaign-chart"),
  campaignInsightTitle: document.getElementById("campaign-insight-title"),
  campaignInsightList: document.getElementById("campaign-insight-list"),
  campaignTableBody: document.getElementById("campaign-table-body"),
  insightList: document.getElementById("insight-list"),
  monthlyTableBody: document.getElementById("monthly-table-body"),
  overviewChart: document.getElementById("overview-chart"),
  pairChart: document.getElementById("pair-chart"),
  monthlyChart: document.getElementById("monthly-chart"),
  detailChart: document.getElementById("detail-chart"),
  detailTitle: document.getElementById("detail-title"),
  detailCaption: document.getElementById("detail-caption"),
  tooltip: document.getElementById("chart-tooltip")
};

initialize().catch((error) => {
  setStatus(`Could not initialize the dashboard. ${error.message}`, true);
});

async function initialize() {
  updateAccountBadge(window.APP_CONFIG.accountId || "");
  populateAccountSelect([]);
  populateCampaignSelect([]);
  elements.endpointInput.value = window.APP_CONFIG.defaultEndpoint || "";
  initializeDateInputs();

  renderMetricButtons();
  renderPairButtons();
  renderZoomPresetButtons();
  attachListeners();
  await autoLoadInitialData();
}

function renderMetricButtons() {
  elements.metricButtons.innerHTML = "";

  for (const key of METRIC_BUTTON_ORDER) {
    const config = METRICS[key];
    const button = document.createElement("button");
    button.type = "button";
    button.className = `chip${key === state.selectedMetric ? " active" : ""}`;
    button.dataset.metric = key;
    button.textContent = config.label;
    elements.metricButtons.appendChild(button);
  }
}

function renderPairButtons() {
  elements.pairButtons.innerHTML = "";

  for (const pair of CROSS_REFERENCE_PAIRS) {
    const button = document.createElement("button");
    button.type = "button";
    button.className = `chip${pair.id === state.selectedPair ? " active" : ""}`;
    button.dataset.pair = pair.id;
    button.textContent = pair.label;
    elements.pairButtons.appendChild(button);
  }
}

function populateCampaignSelect(campaigns) {
  const availableIds = new Set(campaigns.map((campaign) => campaign.campaignId));
  if (state.selectedCampaignId !== "all" && !availableIds.has(state.selectedCampaignId)) {
    state.selectedCampaignId = "all";
  }

  elements.campaignSelect.innerHTML = "";

  const allOption = document.createElement("option");
  allOption.value = "all";
  allOption.textContent = "All campaigns";
  elements.campaignSelect.appendChild(allOption);

  campaigns
    .slice()
    .sort((left, right) => left.campaignName.localeCompare(right.campaignName))
    .forEach((campaign) => {
      const option = document.createElement("option");
      option.value = campaign.campaignId;
      option.textContent = campaign.campaignName;
      elements.campaignSelect.appendChild(option);
    });

  elements.campaignSelect.value = state.selectedCampaignId;
}

function renderZoomPresetButtons() {
  elements.zoomPresets.innerHTML = "";

  for (const preset of ZOOM_PRESETS) {
    const button = document.createElement("button");
    button.type = "button";
    button.className = `chip${preset.id === state.selectedPreset ? " active" : ""}`;
    button.dataset.preset = preset.id;
    button.textContent = preset.label;
    elements.zoomPresets.appendChild(button);
  }
}

function attachListeners() {
  elements.accountSelect.addEventListener("change", async (event) => {
    state.selectedAccountId = event.target.value;
    updateAccountBadge(state.selectedAccountId);

    if (!state.selectedAccountId) {
      return;
    }

    try {
      await loadInsightsForSelectedAccount();
    } catch (error) {
      setStatus(`Could not load the selected ad account. ${error.message}`, true);
    }
  });

  elements.campaignSelect.addEventListener("change", (event) => {
    state.selectedCampaignId = event.target.value;
    state.selectedMonthKey = null;
    refreshDashboard();
  });

  elements.loadAccountsButton.addEventListener("click", async () => {
    try {
      await loadAdAccounts({ autoSelectFirst: true });
    } catch (error) {
      setStatus(`Could not load ad accounts. ${error.message}`, true);
      return;
    }

    if (!state.selectedAccountId) {
      return;
    }

    try {
      await loadInsightsForSelectedAccount();
    } catch (error) {
      setStatus(
        `Loaded ad accounts, but could not load data for act_${state.selectedAccountId}. ${error.message}`,
        true
      );
    }
  });

  elements.metricButtons.addEventListener("click", (event) => {
    const button = event.target.closest("[data-metric]");
    if (!button) {
      return;
    }

    state.selectedMetric = button.dataset.metric;
    renderMetricButtons();
    refreshDashboard();
  });

  elements.pairButtons.addEventListener("click", (event) => {
    const button = event.target.closest("[data-pair]");
    if (!button) {
      return;
    }

    state.selectedPair = button.dataset.pair;
    renderPairButtons();
    refreshDashboard();
  });

  elements.zoomPresets.addEventListener("click", async (event) => {
    const button = event.target.closest("[data-preset]");
    if (!button) {
      return;
    }

    state.selectedPreset = button.dataset.preset;
    state.selectedMonthKey = null;
    renderZoomPresetButtons();
    applyPresetRange();

    if (state.isLiveSource) {
      try {
        await loadInsightsForSelectedAccount();
      } catch (error) {
        setStatus(`Could not load the selected date range. ${error.message}`, true);
      }
      return;
    }

    refreshDashboard();
  });

  elements.applyRangeButton.addEventListener("click", async () => {
    state.selectedPreset = "";
    state.selectedMonthKey = null;
    renderZoomPresetButtons();
    applyCustomRange();

    if (state.isLiveSource) {
      try {
        await loadInsightsForSelectedAccount();
      } catch (error) {
        setStatus(`Could not load the selected date range. ${error.message}`, true);
      }
      return;
    }

    refreshDashboard();
  });

  elements.fileInput.addEventListener("change", async (event) => {
    const [file] = event.target.files || [];
    if (!file) {
      return;
    }

    try {
      const text = await file.text();
      const parsed = JSON.parse(text);
      const records = normalizeDataPayload(parsed);
      updateDataset(records, `Imported file: ${file.name}`, false);
      setStatus(`Loaded ${countDistinctDays(records)} day${countDistinctDays(records) === 1 ? "" : "s"} from ${file.name}.`);
    } catch (error) {
      setStatus(`Could not read that JSON file. ${error.message}`, true);
    }
  });

  elements.loadEndpointButton.addEventListener("click", async () => {
    try {
      await loadInsightsForSelectedAccount();
    } catch (error) {
      setStatus(`Could not load the endpoint. ${error.message}`, true);
    }
  });
}

function updateDataset(records, sourceLabel, isLive, options = {}) {
  const { preservePreset = false } = options;

  state.allRecords = records
    .slice()
    .sort((a, b) => new Date(a.date) - new Date(b.date));
  state.isLiveSource = isLive;
  state.sourceLabel = sourceLabel;
  if (!preservePreset) {
    state.selectedPreset = "all";
  }
  state.selectedCampaignId = "all";
  state.selectedMonthKey = null;

  elements.dataSourceLabel.textContent = sourceLabel;
  elements.connectionLabel.textContent = isLive ? "Connected through backend" : "Backend token needed";

  syncDateInputs();
  if (state.selectedPreset) {
    applyPresetRange();
  } else {
    applyCustomRange();
  }
  renderZoomPresetButtons();
  refreshDashboard();
}

async function autoLoadInitialData() {
  try {
    await loadAdAccounts({ autoSelectFirst: true });
  } catch (error) {
    setStatus(`Could not auto-load ad accounts. ${error.message}`, true);
    return;
  }

  if (!state.selectedAccountId) {
    return;
  }

  try {
    await loadInsightsForSelectedAccount();
  } catch (error) {
    setStatus(
      `Loaded ad accounts, but could not auto-load data for act_${state.selectedAccountId}. ${error.message}`,
      true
    );
  }
}

async function loadAdAccounts(options = {}) {
  const { autoSelectFirst = false } = options;
  const endpoint =
    elements.endpointInput.value.trim() ||
    window.APP_CONFIG.accountsEndpoint ||
    "/api/meta-ad-accounts";

  setStatus("Loading the ad accounts your token can access...");
  const response = await fetch(buildAccountsEndpointUrl(endpoint), {
    headers: { Accept: "application/json" }
  });

  if (!response.ok) {
    throw new Error(await readErrorMessage(response));
  }

  const payload = await response.json();
  const accounts = Array.isArray(payload.accounts) ? payload.accounts : [];

  if (!accounts.length) {
    throw new Error("No accessible ad accounts were returned for this token.");
  }

  if (autoSelectFirst) {
    state.selectedAccountId = resolvePreferredAccountId(accounts);
  }

  populateAccountSelect(accounts);
  setStatus(`Loaded ${accounts.length} ad account${accounts.length === 1 ? "" : "s"}.`);

  return accounts;
}

async function loadInsightsForSelectedAccount() {
  const endpoint = elements.endpointInput.value.trim();
  if (!endpoint) {
    throw new Error("Add your secure backend endpoint first. This page should not call Meta with a token directly from the browser.");
  }

  if (!state.selectedAccountId) {
    throw new Error("Load ad accounts first so the dashboard knows which account to request.");
  }

  setStatus("Loading data from your secure endpoint...");
  const response = await fetch(buildEndpointUrl(endpoint), {
    headers: { Accept: "application/json" }
  });

  if (!response.ok) {
    throw new Error(await readErrorMessage(response));
  }

  const payload = await response.json();
  const records = normalizeDataPayload(payload);
  updateDataset(records, "Secure backend endpoint", true, {
    preservePreset: true
  });
  const baseMessage = `Loaded ${countDistinctDays(records)} day${countDistinctDays(records) === 1 ? "" : "s"} across ${countDistinctCampaigns(records)} campaign${countDistinctCampaigns(records) === 1 ? "" : "s"}.`;
  if (payload.warning) {
    setStatus(`${baseMessage} ${payload.warning}`);
  } else {
    setStatus(baseMessage);
  }
  return records;
}

function syncDateInputs() {
  if (!state.allRecords.length) {
    return;
  }

  if (state.isLiveSource) {
    const today = toISODate(new Date());
    elements.startDate.min = "";
    elements.startDate.max = today;
    elements.endDate.min = "";
    elements.endDate.max = today;
    return;
  }

  const firstDate = state.allRecords[0].date;
  const lastDate = state.allRecords[state.allRecords.length - 1].date;

  elements.startDate.min = firstDate;
  elements.startDate.max = lastDate;
  elements.endDate.min = firstDate;
  elements.endDate.max = lastDate;
}

function initializeDateInputs() {
  const today = new Date();
  const start = addDays(today, -364);
  elements.startDate.value = toISODate(start);
  elements.endDate.value = toISODate(today);
}

function applyPresetRange() {
  if (!state.allRecords.length && !state.isLiveSource) {
    return;
  }

  const lastDate =
    elements.endDate.value ||
    state.allRecords[state.allRecords.length - 1]?.date ||
    toISODate(new Date());
  const preset = ZOOM_PRESETS.find((item) => item.id === state.selectedPreset) || ZOOM_PRESETS[2];
  const end = toDate(lastDate);
  let start = toDate(state.allRecords[0]?.date || lastDate);

  if (preset.days) {
    start = addDays(end, -(preset.days - 1));
  }

  if (!state.isLiveSource && state.allRecords.length) {
    const minDate = toDate(state.allRecords[0].date);
    if (start < minDate) {
      start = minDate;
    }
  }

  elements.startDate.value = toISODate(start);
  elements.endDate.value = lastDate;
  state.filteredRecords = clampRecords(elements.startDate.value, elements.endDate.value);
}

function applyCustomRange() {
  state.filteredRecords = clampRecords(elements.startDate.value, elements.endDate.value);
}

function clampRecords(startDate, endDate) {
  const start = toDate(startDate || state.allRecords[0]?.date);
  const end = toDate(endDate || state.allRecords[state.allRecords.length - 1]?.date);
  const safeStart = start <= end ? start : end;
  const safeEnd = end >= start ? end : start;

  elements.startDate.value = toISODate(safeStart);
  elements.endDate.value = toISODate(safeEnd);

  return state.allRecords.filter((record) => {
    const day = toDate(record.date);
    return day >= safeStart && day <= safeEnd;
  });
}

function refreshDashboard() {
  if (!state.filteredRecords.length) {
    elements.kpiGrid.innerHTML = "";
    elements.overviewChart.innerHTML = "";
    elements.campaignChart.innerHTML = "";
    elements.campaignInsightList.innerHTML = "";
    elements.campaignTableBody.innerHTML = "";
    elements.pairChart.innerHTML = "";
    elements.pairLegend.innerHTML = "";
    elements.pairInsightList.innerHTML = "";
    elements.monthlyChart.innerHTML = "";
    elements.detailChart.innerHTML = "";
    elements.insightList.innerHTML = "";
    elements.monthlyTableBody.innerHTML = "";
    return;
  }

  const campaignSummaries = aggregateByCampaign(state.filteredRecords);
  populateCampaignSelect(campaignSummaries);

  const dashboardRecords = getDashboardRecords();
  const dashboardDayCount = countDistinctDays(dashboardRecords);
  const totals = summarizeRecords(dashboardRecords);
  const monthly = aggregateBy(dashboardRecords, "month");
  const detailSeries = buildDetailSeries();
  const overviewSeries = buildOverviewSeries();
  const pairConfig = getSelectedPairConfig();
  const pairSeries = buildPairSeries(pairConfig);
  const pairStats = buildPairStats(pairConfig, getActiveRecordsForDetail());

  renderKpis(totals, dashboardDayCount);
  renderInsights(totals, monthly, detailSeries);
  renderOverviewChart(overviewSeries);
  renderCampaignChart(campaignSummaries);
  renderCampaignInsights(campaignSummaries);
  renderCampaignTable(campaignSummaries);
  renderPairChart(pairConfig, pairSeries, pairStats);
  renderPairInsights(pairConfig, pairStats);
  renderMonthlyChart(monthly);
  renderDetailChart(detailSeries);
  renderMonthlyTable(monthly);

  const totalDays = dayDiff(dashboardRecords[0].date, dashboardRecords[dashboardRecords.length - 1].date) + 1;
  const metricConfig = METRICS[state.selectedMetric];
  const campaignLabel = getSelectedCampaignLabel(campaignSummaries);

  const overviewGranularityLabel = overviewSeries.granularity === "day" ? "by day" : "by month";
  elements.overviewCaption.textContent = `${metricConfig.label} ${overviewGranularityLabel} over ${totalDays} days, from ${formatLongDate(dashboardRecords[0].date)} to ${formatLongDate(dashboardRecords[dashboardRecords.length - 1].date)}${campaignLabel === "All campaigns" ? "" : ` for ${campaignLabel}`}.`;
  elements.campaignCaption.textContent = `Comparing ${campaignSummaries.length} campaign${campaignSummaries.length === 1 ? "" : "s"} from ${formatLongDate(state.filteredRecords[0].date)} to ${formatLongDate(state.filteredRecords[state.filteredRecords.length - 1].date)}. Click a bar to focus one campaign.`;
}

function renderKpis(totals, dayCount) {
  const cards = [
    {
      label: "Spend",
      value: formatCurrency(totals.spend),
      footnote: `Average ${formatCurrency(totals.spend / Math.max(dayCount, 1))} per day`
    },
    {
      label: "Revenue",
      value: formatCurrency(totals.revenue),
      footnote: `Average order value ${formatCurrency(totals.aov)} across ${formatNumber(totals.conversions)} results`
    },
    {
      label: "Results",
      value: formatNumber(totals.conversions),
      footnote: `CVR ${totals.cvr.toFixed(2)}% from ${formatNumber(totals.clicks)} clicks`
    },
    {
      label: "CPC",
      value: formatCurrency(totals.cpc),
      footnote: `${formatNumber(totals.clicks)} clicks from ${formatNumber(totals.impressions)} impressions`
    },
    {
      label: "Cost / Result",
      value: formatCurrency(totals.cpr),
      footnote: `${formatCurrency(totals.spend)} spent to generate ${formatNumber(totals.conversions)} results`
    },
    {
      label: "ROAS",
      value: `${totals.roas.toFixed(2)}x`,
      footnote: `${formatCurrency(totals.revenue)} returned on ${formatCurrency(totals.spend)} spend`
    },
    {
      label: "ROI",
      value: `${totals.roi.toFixed(1)}%`,
      footnote: `${totals.roi >= 0 ? "Revenue is exceeding spend." : "Spend is still ahead of revenue."}`
    }
  ];

  elements.kpiGrid.innerHTML = cards
    .map(
      (card) => `
        <article class="kpi-card">
          <span class="kpi-label">${card.label}</span>
          <strong class="kpi-value">${card.value}</strong>
          <span class="kpi-footnote">${card.footnote}</span>
        </article>
      `
    )
    .join("");
}

function renderInsights(totals, monthly, detailSeries) {
  const bestMonth = monthly.reduce((best, current) =>
    current.roas > best.roas ? current : best
  );
  const highestSpendMonth = monthly.reduce((best, current) =>
    current.spend > best.spend ? current : best
  );
  const topDay = pickMetricHighlight(detailSeries, state.selectedMetric);
  const latest = detailSeries[detailSeries.length - 1];
  const first = detailSeries[0];
  const change = first.metricValue === 0
    ? 0
    : ((latest.metricValue - first.metricValue) / first.metricValue) * 100;

  const cards = [
    {
      title: "Best efficiency month",
      body: `${formatMonth(bestMonth.key)} delivered the strongest ROAS at ${bestMonth.roas.toFixed(2)}x with ${formatNumber(bestMonth.conversions)} results.`
    },
    {
      title: "Cost control",
      body: `${formatMonth(highestSpendMonth.key)} carried the highest spend at ${formatCurrency(highestSpendMonth.spend)}. Keep an eye on its cost / result at ${formatCurrency(highestSpendMonth.cpr)} before scaling further.`
    },
    {
      title: isLowerBetterMetric(state.selectedMetric) ? "Best efficiency day" : "Peak within the zoom window",
      body: describeMetricExtremum(state.selectedMetric, topDay)
    },
    {
      title: isLowerBetterMetric(state.selectedMetric) ? "Efficiency direction" : "Trend direction",
      body: describeMetricTrend(state.selectedMetric, change)
    }
  ];

  if (totals.roi < 0) {
    cards.push({
      title: "Profitability flag",
      body: `ROI is ${totals.roi.toFixed(1)}%, so revenue is not yet outpacing spend in this window. Cost / result and AOV are the fastest levers to inspect next.`
    });
  }

  elements.insightList.innerHTML = cards
    .slice(0, 4)
    .map(
      (card) => `
        <article class="insight-card">
          <strong>${card.title}</strong>
          <p>${card.body}</p>
        </article>
      `
    )
    .join("");
}

function renderOverviewChart(series) {
  renderLineChart(elements.overviewChart, series.points, {
    metricKey: state.selectedMetric,
    yFormatter: METRICS[state.selectedMetric].formatter,
    xFormatter: (item, index, points) =>
      series.granularity === "day"
        ? formatDayLabel(item.key, index, points.length)
        : formatMonth(item.key),
    hoverFormatter: (item) =>
      series.granularity === "day"
        ? formatLongDate(item.key)
        : formatMonth(item.key)
  });
}

function renderCampaignChart(campaigns) {
  const svg = elements.campaignChart;
  const width = 900;
  const height = 320;
  const margin = { top: 20, right: 20, bottom: 84, left: 74 };
  const chartWidth = width - margin.left - margin.right;
  const chartHeight = height - margin.top - margin.bottom;
  const values = campaigns.map((campaign) => campaign[state.selectedMetric]);
  const domain = buildChartDomain(values);
  const zeroY = scaleValueToY(0, domain, chartHeight, margin.top);
  const barWidth = chartWidth / Math.max(campaigns.length, 1) - 10;

  let markup = createSvgDefs();

  for (let step = 0; step <= 4; step += 1) {
    const y = margin.top + (chartHeight / 4) * step;
    const value = domain.maxValue - (domain.spread / 4) * step;
    markup += `<line class="chart-grid-line" x1="${margin.left}" y1="${y}" x2="${width - margin.right}" y2="${y}"></line>`;
    markup += `<text class="chart-axis-label" x="${margin.left - 12}" y="${y + 4}" text-anchor="end">${METRICS[state.selectedMetric].formatter(value)}</text>`;
  }

  campaigns.forEach((campaign, index) => {
    const x = margin.left + index * (barWidth + 10) + 5;
    const valueY = scaleValueToY(campaign[state.selectedMetric], domain, chartHeight, margin.top);
    const barHeight = Math.abs(zeroY - valueY);
    const y = Math.min(valueY, zeroY);
    const isActive =
      state.selectedCampaignId !== "all" && state.selectedCampaignId === campaign.campaignId;

    markup += `
      <rect
        class="bar${isActive ? " active" : ""}"
        data-campaign-id="${campaign.campaignId}"
        x="${x}"
        y="${y}"
        width="${Math.max(barWidth, 10)}"
        height="${Math.max(barHeight, campaign[state.selectedMetric] === 0 ? 0 : 2)}"
        rx="10"
        ry="10"
      ></rect>
    `;

    markup += `<text class="chart-axis-label" x="${x + barWidth / 2}" y="${height - 20}" text-anchor="middle">${truncateLabel(campaign.campaignName, 16)}</text>`;
  });

  svg.innerHTML = markup;
  svg.querySelectorAll("[data-campaign-id]").forEach((bar) => {
    bar.addEventListener("click", () => {
      state.selectedCampaignId =
        state.selectedCampaignId === bar.dataset.campaignId
          ? "all"
          : bar.dataset.campaignId;
      elements.campaignSelect.value = state.selectedCampaignId;
      state.selectedMonthKey = null;
      refreshDashboard();
    });

    bar.addEventListener("mousemove", (event) => {
      const campaign = campaigns.find((item) => item.campaignId === bar.dataset.campaignId);
      showTooltip(event, `
        <strong>${campaign.campaignName}</strong>
        ${METRICS[state.selectedMetric].label}: ${METRICS[state.selectedMetric].formatter(campaign[state.selectedMetric])}
      `);
    });

    bar.addEventListener("mouseleave", hideTooltip);
  });
}

function renderCampaignInsights(campaigns) {
  if (!campaigns.length) {
    elements.campaignInsightList.innerHTML = "";
    return;
  }

  const topSpend = campaigns.reduce((best, current) =>
    current.spend > best.spend ? current : best
  );
  const topReturn = campaigns.reduce((best, current) =>
    current.roas > best.roas ? current : best
  );
  const topResults = campaigns.reduce((best, current) =>
    current.conversions > best.conversions ? current : best
  );

  const cards = [
    {
      title: "Highest spend",
      body: `${topSpend.campaignName} spent ${formatCurrency(topSpend.spend)} and delivered ${formatNumber(topSpend.clicks)} clicks in this window.`
    },
    {
      title: "Best return",
      body: `${topReturn.campaignName} is leading on ROI at ${topReturn.roi.toFixed(1)}% with ${topReturn.roas.toFixed(2)}x ROAS.`
    },
    {
      title: "Most results",
      body: `${topResults.campaignName} produced ${formatNumber(topResults.conversions)} results with a cost / result of ${formatCurrency(topResults.cpr)}.`
    }
  ];

  elements.campaignInsightList.innerHTML = cards
    .map(
      (card) => `
        <article class="insight-card">
          <strong>${card.title}</strong>
          <p>${card.body}</p>
        </article>
      `
    )
    .join("");
}

function renderCampaignTable(campaigns) {
  elements.campaignTableBody.innerHTML = campaigns
    .map(
      (row) => `
        <tr>
          <td>${row.campaignName}</td>
          <td>${formatCurrency(row.spend)}</td>
          <td>${formatNumber(row.clicks)}</td>
          <td>${formatNumber(row.conversions)}</td>
          <td>${formatCurrency(row.revenue)}</td>
          <td>${formatCurrency(row.cpc)}</td>
          <td>${formatCurrency(row.cpr)}</td>
          <td>${formatCurrency(row.aov)}</td>
          <td>${row.roas.toFixed(2)}x</td>
          <td>${row.roi.toFixed(1)}%</td>
        </tr>
      `
    )
    .join("");
}

function renderPairChart(pairConfig, series, stats) {
  elements.pairCaption.textContent = `${pairConfig.description} Both lines are normalized to their own peak in this view so you can compare shape rather than raw scale.`;
  elements.pairLegend.innerHTML = `
    <span class="legend-pill">
      <span class="legend-dot primary"></span>
      ${METRICS[pairConfig.primary].label}
    </span>
    <span class="legend-pill">
      <span class="legend-dot secondary"></span>
      ${METRICS[pairConfig.secondary].label}
    </span>
    <span class="legend-note">${stats.scopeLabel}</span>
  `;

  renderComparisonChart(elements.pairChart, series, pairConfig);
}

function renderPairInsights(pairConfig, stats) {
  elements.pairInsightTitle.textContent = `${pairConfig.label}: how to read it`;

  const cards = [
    {
      title: pairConfig.summaryLabel,
      body: `${pairConfig.summaryLabel} is ${pairConfig.summaryFormatter(stats.summary)} for this selection. ${pairConfig.description}`
    },
    {
      title: "Same-day alignment",
      body: `${stats.alignmentLabel} with a correlation score of ${stats.correlation.toFixed(2)}. ${stats.alignmentBody}`
    },
    {
      title: "Trend comparison",
      body: stats.trendBody
    }
  ];

  elements.pairInsightList.innerHTML = cards
    .map(
      (card) => `
        <article class="insight-card">
          <strong>${card.title}</strong>
          <p>${card.body}</p>
        </article>
      `
    )
    .join("");
}

function renderMonthlyChart(monthly) {
  const svg = elements.monthlyChart;
  const width = 900;
  const height = 320;
  const margin = { top: 20, right: 20, bottom: 60, left: 74 };
  const chartWidth = width - margin.left - margin.right;
  const chartHeight = height - margin.top - margin.bottom;
  const values = monthly.map((item) => item[state.selectedMetric]);
  const domain = buildChartDomain(values);
  const zeroY = scaleValueToY(0, domain, chartHeight, margin.top);
  const barWidth = chartWidth / Math.max(monthly.length, 1) - 8;

  let markup = createSvgDefs();

  for (let step = 0; step <= 4; step += 1) {
    const y = margin.top + (chartHeight / 4) * step;
    const value = domain.maxValue - (domain.spread / 4) * step;
    markup += `<line class="chart-grid-line" x1="${margin.left}" y1="${y}" x2="${width - margin.right}" y2="${y}"></line>`;
    markup += `<text class="chart-axis-label" x="${margin.left - 12}" y="${y + 4}" text-anchor="end">${METRICS[state.selectedMetric].formatter(value)}</text>`;
  }

  monthly.forEach((item, index) => {
    const x = margin.left + index * (barWidth + 8) + 4;
    const valueY = scaleValueToY(item[state.selectedMetric], domain, chartHeight, margin.top);
    const barHeight = Math.abs(zeroY - valueY);
    const y = Math.min(valueY, zeroY);
    const isActive = item.key === state.selectedMonthKey;

    markup += `
      <rect
        class="bar${isActive ? " active" : ""}"
        data-month="${item.key}"
        x="${x}"
        y="${y}"
        width="${Math.max(barWidth, 10)}"
        height="${Math.max(barHeight, item[state.selectedMetric] === 0 ? 0 : 2)}"
        rx="10"
        ry="10"
      ></rect>
    `;

    if (index % Math.ceil(monthly.length / 8) === 0 || monthly.length <= 8) {
      markup += `<text class="chart-axis-label" x="${x + barWidth / 2}" y="${height - 20}" text-anchor="middle">${formatMonth(item.key)}</text>`;
    }
  });

  svg.innerHTML = markup;
  svg.querySelectorAll("[data-month]").forEach((bar) => {
    bar.addEventListener("click", () => {
      state.selectedMonthKey = bar.dataset.month;
      refreshDashboard();
    });

    bar.addEventListener("mousemove", (event) => {
      const month = monthly.find((item) => item.key === bar.dataset.month);
      showTooltip(event, `
        <strong>${formatMonth(month.key)}</strong>
        ${METRICS[state.selectedMetric].label}: ${METRICS[state.selectedMetric].formatter(month[state.selectedMetric])}
      `);
    });

    bar.addEventListener("mouseleave", hideTooltip);
  });
}

function renderComparisonChart(svg, points, pairConfig) {
  const width = 900;
  const height = 320;
  const margin = { top: 20, right: 20, bottom: 54, left: 74 };
  const chartWidth = width - margin.left - margin.right;
  const chartHeight = height - margin.top - margin.bottom;

  let markup = createSvgDefs();

  for (let step = 0; step <= 4; step += 1) {
    const y = margin.top + (chartHeight / 4) * step;
    const value = 100 - step * 25;
    markup += `<line class="chart-grid-line" x1="${margin.left}" y1="${y}" x2="${width - margin.right}" y2="${y}"></line>`;
    markup += `<text class="chart-axis-label" x="${margin.left - 12}" y="${y + 4}" text-anchor="end">${value}%</text>`;
  }

  const primaryPeak = Math.max(...points.map((point) => point.primaryValue), 1);
  const secondaryPeak = Math.max(...points.map((point) => point.secondaryValue), 1);

  const enriched = points.map((point, index) => {
    const x = margin.left + (chartWidth / Math.max(points.length - 1, 1)) * index;
    const primaryNormalized = normalizeAgainstPeak(point.primaryValue, primaryPeak);
    const secondaryNormalized = normalizeAgainstPeak(point.secondaryValue, secondaryPeak);
    const primaryY = margin.top + chartHeight - (primaryNormalized / 100) * chartHeight;
    const secondaryY = margin.top + chartHeight - (secondaryNormalized / 100) * chartHeight;

    return {
      ...point,
      x,
      primaryNormalized,
      secondaryNormalized,
      primaryY,
      secondaryY
    };
  });

  const primaryPath = enriched
    .map((point, index) => `${index === 0 ? "M" : "L"} ${point.x.toFixed(2)} ${point.primaryY.toFixed(2)}`)
    .join(" ");
  const secondaryPath = enriched
    .map((point, index) => `${index === 0 ? "M" : "L"} ${point.x.toFixed(2)} ${point.secondaryY.toFixed(2)}`)
    .join(" ");

  markup += `<path class="comparison-line comparison-line-primary" d="${primaryPath}"></path>`;
  markup += `<path class="comparison-line comparison-line-secondary" d="${secondaryPath}"></path>`;

  enriched.forEach((point, index) => {
    const shouldLabel = index % Math.ceil(enriched.length / 6) === 0 || enriched.length <= 6 || index === enriched.length - 1;
    if (shouldLabel) {
      markup += `<text class="chart-axis-label" x="${point.x}" y="${height - 16}" text-anchor="middle">${formatDayLabel(point.key, index, enriched.length)}</text>`;
    }

    markup += `
      <circle
        class="comparison-point comparison-point-primary"
        data-key="${point.key}"
        data-series="primary"
        cx="${point.x}"
        cy="${point.primaryY}"
        r="${points.length > 45 ? 3.4 : 4.6}"
      ></circle>
      <circle
        class="comparison-point comparison-point-secondary"
        data-key="${point.key}"
        data-series="secondary"
        cx="${point.x}"
        cy="${point.secondaryY}"
        r="${points.length > 45 ? 3.4 : 4.6}"
      ></circle>
    `;
  });

  svg.innerHTML = markup;
  svg.querySelectorAll(".comparison-point").forEach((pointElement) => {
    pointElement.addEventListener("mousemove", (event) => {
      const point = enriched.find((item) => item.key === pointElement.dataset.key);
      showTooltip(event, `
        <strong>${formatLongDate(point.key)}</strong>
        ${METRICS[pairConfig.primary].label}: ${METRICS[pairConfig.primary].formatter(point.primaryValue)}<br />
        ${METRICS[pairConfig.secondary].label}: ${METRICS[pairConfig.secondary].formatter(point.secondaryValue)}
      `);
    });

    pointElement.addEventListener("mouseleave", hideTooltip);
  });
}

function renderDetailChart(series) {
  const title = state.selectedMonthKey
    ? `Daily detail for ${formatMonth(state.selectedMonthKey)}`
    : "Daily detail for the selected range";
  elements.detailTitle.textContent = title;
  elements.detailCaption.textContent = state.selectedMonthKey
    ? "Showing daily movement inside the month you clicked above."
    : "Narrow the range to a smaller window if you want a more granular day-by-day read.";

  renderLineChart(elements.detailChart, series, {
    metricKey: state.selectedMetric,
    yFormatter: METRICS[state.selectedMetric].formatter,
    xFormatter: (item, index, points) => formatDayLabel(item.key, index, points.length),
    hoverFormatter: (item) => formatLongDate(item.key)
  });
}

function renderMonthlyTable(monthly) {
  elements.monthlyTableBody.innerHTML = monthly
    .map(
      (row) => `
        <tr>
          <td>${formatMonth(row.key)}</td>
          <td>${formatCurrency(row.spend)}</td>
          <td>${formatNumber(row.clicks)}</td>
          <td>${formatNumber(row.conversions)}</td>
          <td>${formatCurrency(row.revenue)}</td>
          <td>${formatCurrency(row.cpc)}</td>
          <td>${formatCurrency(row.cpr)}</td>
          <td>${formatCurrency(row.aov)}</td>
          <td>${row.roas.toFixed(2)}x</td>
          <td>${row.roi.toFixed(1)}%</td>
        </tr>
      `
    )
    .join("");
}

function renderLineChart(svg, points, options) {
  const width = 900;
  const height = 320;
  const margin = { top: 20, right: 20, bottom: 54, left: 74 };
  const chartWidth = width - margin.left - margin.right;
  const chartHeight = height - margin.top - margin.bottom;
  const values = points.map((item) => item.metricValue);
  const domain = buildChartDomain(values);
  const baselineY = scaleValueToY(0, domain, chartHeight, margin.top);

  let markup = createSvgDefs();

  for (let step = 0; step <= 4; step += 1) {
    const y = margin.top + (chartHeight / 4) * step;
    const value = domain.maxValue - (domain.spread / 4) * step;
    markup += `<line class="chart-grid-line" x1="${margin.left}" y1="${y}" x2="${width - margin.right}" y2="${y}"></line>`;
    markup += `<text class="chart-axis-label" x="${margin.left - 12}" y="${y + 4}" text-anchor="end">${options.yFormatter(value)}</text>`;
  }

  const enriched = points.map((item, index) => {
    const x = margin.left + (chartWidth / Math.max(points.length - 1, 1)) * index;
    const y = scaleValueToY(item.metricValue, domain, chartHeight, margin.top);
    return { ...item, x, y };
  });

  const linePath = enriched
    .map((point, index) => `${index === 0 ? "M" : "L"} ${point.x.toFixed(2)} ${point.y.toFixed(2)}`)
    .join(" ");

  const areaPath = `${linePath} L ${enriched[enriched.length - 1].x.toFixed(2)} ${baselineY.toFixed(2)} L ${enriched[0].x.toFixed(2)} ${baselineY.toFixed(2)} Z`;

  markup += `<path class="chart-area" d="${areaPath}"></path>`;
  markup += `<path class="chart-line" d="${linePath}"></path>`;

  enriched.forEach((point, index) => {
    const shouldLabel = index % Math.ceil(enriched.length / 6) === 0 || enriched.length <= 6 || index === enriched.length - 1;
    if (shouldLabel) {
      markup += `<text class="chart-axis-label" x="${point.x}" y="${height - 16}" text-anchor="middle">${options.xFormatter(point, index, enriched)}</text>`;
    }

    markup += `
      <circle
        class="chart-point"
        data-key="${point.key}"
        cx="${point.x}"
        cy="${point.y}"
        r="${points.length > 45 ? 3.4 : 4.6}"
      ></circle>
    `;
  });

  svg.innerHTML = markup;
  svg.querySelectorAll(".chart-point").forEach((pointElement) => {
    pointElement.addEventListener("mousemove", (event) => {
      const point = enriched.find((item) => item.key === pointElement.dataset.key);
      showTooltip(event, `
        <strong>${options.hoverFormatter(point)}</strong>
        ${METRICS[options.metricKey].label}: ${options.yFormatter(point.metricValue)}
      `);
    });

    pointElement.addEventListener("mouseleave", hideTooltip);
  });
}

function buildOverviewSeries() {
  const records = getDashboardRecords();
  const dayCount = countDistinctDays(records);
  const granularity = dayCount <= 45 ? "day" : "month";
  const summarized = aggregateBy(records, granularity);

  return {
    granularity,
    points: summarized.map((item) => ({
      key: item.key,
      metricValue: item[state.selectedMetric]
    }))
  };
}

function buildDetailSeries() {
  const daily = aggregateBy(getActiveRecordsForDetail(), "day");

  return daily.map((record) => ({
    key: record.key,
    metricValue: metricValueForRecord(record, state.selectedMetric)
  }));
}

function buildPairSeries(pairConfig) {
  return aggregateBy(getActiveRecordsForDetail(), "day").map((record) => ({
    key: record.key,
    primaryValue: metricValueForRecord(record, pairConfig.primary),
    secondaryValue: metricValueForRecord(record, pairConfig.secondary)
  }));
}

function getActiveRecordsForDetail() {
  const scopedRecords = state.selectedMonthKey
    ? state.filteredRecords.filter((record) => getMonthKey(record.date) === state.selectedMonthKey)
    : state.filteredRecords;

  return getCampaignFilteredRecords(scopedRecords);
}

function getDashboardRecords() {
  return getCampaignFilteredRecords(state.filteredRecords);
}

function getCampaignFilteredRecords(records) {
  if (state.selectedCampaignId === "all") {
    return records;
  }

  return records.filter((record) => record.campaignId === state.selectedCampaignId);
}

function getSelectedPairConfig() {
  return CROSS_REFERENCE_PAIRS.find((pair) => pair.id === state.selectedPair) || CROSS_REFERENCE_PAIRS[0];
}

function buildPairStats(pairConfig, records) {
  const daily = aggregateBy(records, "day");
  const summary = summarizeRecords(records);
  const primaryValues = daily.map((record) => metricValueForRecord(record, pairConfig.primary));
  const secondaryValues = daily.map((record) => metricValueForRecord(record, pairConfig.secondary));
  const correlation = computeCorrelation(primaryValues, secondaryValues);
  const primaryChange = computePercentChange(primaryValues[0], primaryValues[primaryValues.length - 1]);
  const secondaryChange = computePercentChange(secondaryValues[0], secondaryValues[secondaryValues.length - 1]);

  return {
    summary,
    correlation,
    alignmentLabel: describeAlignment(correlation),
    alignmentBody: describeAlignmentBody(correlation, pairConfig),
    trendBody: describePairTrend(pairConfig, primaryChange, secondaryChange),
    scopeLabel: state.selectedMonthKey
      ? `Focused on ${formatMonth(state.selectedMonthKey)}`
      : `Focused on ${countDistinctDays(records)} days`
  };
}

function getSelectedCampaignLabel(campaigns) {
  if (state.selectedCampaignId === "all") {
    return "All campaigns";
  }

  return (
    campaigns.find((campaign) => campaign.campaignId === state.selectedCampaignId)?.campaignName ||
    "Selected campaign"
  );
}

function aggregateBy(records, granularity) {
  const grouped = new Map();

  records.forEach((record) => {
    const key = granularity === "month" ? getMonthKey(record.date) : record.date;
    const bucket = grouped.get(key) || emptySummary(key);
    bucket.impressions += record.impressions;
    bucket.clicks += record.clicks;
    bucket.conversions += record.conversions;
    bucket.spend += record.spend;
    bucket.revenue += record.revenue;
    grouped.set(key, bucket);
  });

  return [...grouped.values()]
    .sort((a, b) => a.key.localeCompare(b.key))
    .map((item) => decorateSummary(item));
}

function aggregateByCampaign(records) {
  const grouped = new Map();

  records.forEach((record) => {
    const key = record.campaignId || "unassigned";
    const bucket = grouped.get(key) || {
      ...emptySummary(key),
      campaignId: key,
      campaignName: record.campaignName || "Unassigned campaign"
    };

    bucket.impressions += record.impressions;
    bucket.clicks += record.clicks;
    bucket.conversions += record.conversions;
    bucket.spend += record.spend;
    bucket.revenue += record.revenue;
    grouped.set(key, bucket);
  });

  return [...grouped.values()]
    .map((item) => decorateSummary(item))
    .sort((left, right) => compareMetricValues(left, right, state.selectedMetric));
}

function summarizeRecords(records) {
  return decorateSummary(
    records.reduce((summary, record) => {
      summary.impressions += record.impressions;
      summary.clicks += record.clicks;
      summary.conversions += record.conversions;
      summary.spend += record.spend;
      summary.revenue += record.revenue;
      return summary;
    }, emptySummary("all"))
  );
}

function emptySummary(key) {
  return {
    key,
    impressions: 0,
    clicks: 0,
    conversions: 0,
    spend: 0,
    revenue: 0
  };
}

function decorateSummary(item) {
  const ctr = item.impressions ? (item.clicks / item.impressions) * 100 : 0;
  const cvr = item.clicks ? (item.conversions / item.clicks) * 100 : 0;
  const cpc = computeUnitCost(item.spend, item.clicks);
  const cpr = computeUnitCost(item.spend, item.conversions);
  const roas = item.spend ? item.revenue / item.spend : 0;
  const roi = item.spend ? ((item.revenue - item.spend) / item.spend) * 100 : 0;
  const aov = item.conversions ? item.revenue / item.conversions : 0;

  return {
    ...item,
    ctr,
    cvr,
    cpc,
    cpa: cpr,
    cpr,
    roas,
    roi,
    aov
  };
}

function metricValueForRecord(record, metric) {
  switch (metric) {
    case "ctr":
      return record.impressions ? (record.clicks / record.impressions) * 100 : 0;
    case "cpc":
      return computeUnitCost(record.spend, record.clicks);
    case "cvr":
      return record.clicks ? (record.conversions / record.clicks) * 100 : 0;
    case "cpr":
    case "cpa":
      return computeUnitCost(record.spend, record.conversions);
    case "roas":
      return record.spend ? record.revenue / record.spend : 0;
    case "roi":
      return record.spend ? ((record.revenue - record.spend) / record.spend) * 100 : 0;
    case "aov":
      return record.conversions ? record.revenue / record.conversions : 0;
    default:
      return record[metric] || 0;
  }
}

function getMetricConfig(metricKey) {
  return METRICS[metricKey] || METRICS.revenue;
}

function isLowerBetterMetric(metricKey) {
  return getMetricConfig(metricKey).direction === "lower";
}

function compareMetricValues(left, right, metricKey) {
  return isLowerBetterMetric(metricKey)
    ? left[metricKey] - right[metricKey]
    : right[metricKey] - left[metricKey];
}

function pickMetricHighlight(points, metricKey) {
  return points.reduce((best, current) => {
    if (!best) {
      return current;
    }

    if (isLowerBetterMetric(metricKey)) {
      return current.metricValue < best.metricValue ? current : best;
    }

    return current.metricValue > best.metricValue ? current : best;
  }, null);
}

function describeMetricExtremum(metricKey, point) {
  const metric = getMetricConfig(metricKey);
  const formattedValue = metric.formatter(point.metricValue);

  if (isLowerBetterMetric(metricKey)) {
    return `${formatLongDate(point.key)} recorded the lowest ${metric.label.toLowerCase()} at ${formattedValue}.`;
  }

  return `${formatLongDate(point.key)} was the strongest ${metric.label.toLowerCase()} day at ${formattedValue}.`;
}

function describeMetricTrend(metricKey, change) {
  const metricLabel = getMetricConfig(metricKey).label.toLowerCase();
  const direction = change >= 0 ? "up" : "down";
  const movement = `From the start to the end of this zoom window, ${metricLabel} moved ${Math.abs(change).toFixed(1)}% ${direction}.`;

  if (!isLowerBetterMetric(metricKey)) {
    return movement;
  }

  return `${movement} ${change <= 0 ? "Lower is better for this KPI, so efficiency improved." : "Higher is worse for this KPI, so efficiency softened."}`;
}

function normalizeAgainstPeak(value, peak) {
  if (!peak) {
    return 0;
  }

  return (value / peak) * 100;
}

function buildChartDomain(values) {
  const numericValues = values.filter((value) => Number.isFinite(value));

  if (!numericValues.length) {
    return {
      minValue: 0,
      maxValue: 1,
      spread: 1
    };
  }

  let minValue = Math.min(...numericValues);
  let maxValue = Math.max(...numericValues);

  minValue = Math.min(minValue, 0);
  maxValue = Math.max(maxValue, 0);

  if (maxValue === minValue) {
    const padding = maxValue === 0 ? 1 : Math.max(Math.abs(maxValue) * 0.25, 1);
    minValue -= padding;
    maxValue += padding;
  }

  return {
    minValue,
    maxValue,
    spread: maxValue - minValue
  };
}

function scaleValueToY(value, domain, chartHeight, topOffset) {
  return topOffset + chartHeight - ((value - domain.minValue) / domain.spread) * chartHeight;
}

function computeUnitCost(spend, outcomes) {
  if (!outcomes) {
    return spend || 0;
  }

  return spend / outcomes;
}

function computePercentChange(firstValue, lastValue) {
  if (!Number.isFinite(firstValue) || !Number.isFinite(lastValue)) {
    return 0;
  }

  if (firstValue === 0) {
    return lastValue === 0 ? 0 : 100;
  }

  return ((lastValue - firstValue) / firstValue) * 100;
}

function computeCorrelation(primaryValues, secondaryValues) {
  if (primaryValues.length !== secondaryValues.length || primaryValues.length < 2) {
    return 0;
  }

  const primaryMean = average(primaryValues);
  const secondaryMean = average(secondaryValues);

  let numerator = 0;
  let primaryVariance = 0;
  let secondaryVariance = 0;

  for (let index = 0; index < primaryValues.length; index += 1) {
    const primaryDelta = primaryValues[index] - primaryMean;
    const secondaryDelta = secondaryValues[index] - secondaryMean;
    numerator += primaryDelta * secondaryDelta;
    primaryVariance += primaryDelta ** 2;
    secondaryVariance += secondaryDelta ** 2;
  }

  const denominator = Math.sqrt(primaryVariance * secondaryVariance);
  if (!denominator) {
    return 0;
  }

  return numerator / denominator;
}

function average(values) {
  if (!values.length) {
    return 0;
  }

  return values.reduce((sum, value) => sum + value, 0) / values.length;
}

function countDistinctDays(records) {
  return new Set(records.map((record) => record.date || record.key)).size;
}

function countDistinctCampaigns(records) {
  return new Set(records.map((record) => record.campaignId)).size;
}

function describeAlignment(correlation) {
  const absolute = Math.abs(correlation);

  if (absolute >= 0.75) {
    return correlation >= 0 ? "Very strong alignment" : "Very strong inverse relationship";
  }

  if (absolute >= 0.45) {
    return correlation >= 0 ? "Moderate alignment" : "Moderate inverse relationship";
  }

  return "Loose relationship";
}

function describeAlignmentBody(correlation, pairConfig) {
  if (correlation >= 0.75) {
    return `${METRICS[pairConfig.primary].label} and ${METRICS[pairConfig.secondary].label} are moving closely together in this window.`;
  }

  if (correlation >= 0.45) {
    return `${METRICS[pairConfig.secondary].label} generally follows ${METRICS[pairConfig.primary].label}, but with some uneven days worth checking.`;
  }

  if (correlation <= -0.45) {
    return `${METRICS[pairConfig.secondary].label} is often moving opposite to ${METRICS[pairConfig.primary].label}, which can signal efficiency pressure.`;
  }

  return `${METRICS[pairConfig.primary].label} is not consistently translating into ${METRICS[pairConfig.secondary].label} in this selection.`;
}

function describePairTrend(pairConfig, primaryChange, secondaryChange) {
  const primaryLabel = METRICS[pairConfig.primary].label;
  const secondaryLabel = METRICS[pairConfig.secondary].label;
  const gap = secondaryChange - primaryChange;

  if (gap >= 12) {
    return `${secondaryLabel} is outpacing ${primaryLabel} by ${gap.toFixed(1)} percentage points from the start to the end of this view, which usually signals improving efficiency.`;
  }

  if (gap <= -12) {
    return `${secondaryLabel} is lagging ${primaryLabel} by ${Math.abs(gap).toFixed(1)} percentage points from the start to the end of this view, which is where optimization effort usually pays off fastest.`;
  }

  return `${primaryLabel} and ${secondaryLabel} are changing at a fairly similar pace in this view, which suggests a stable relationship right now.`;
}

function normalizeDataPayload(payload) {
  const rows = Array.isArray(payload)
    ? payload
    : Array.isArray(payload.data)
      ? payload.data
      : Array.isArray(payload.records)
        ? payload.records
        : [];

  if (!rows.length) {
    throw new Error("Expected a JSON array, a { data: [] } payload, or a { records: [] } payload.");
  }

  const records = rows.map((row) => {
    if ("date" in row) {
      return normalizeDailyRecord(row);
    }

    if ("date_start" in row) {
      return normalizeMetaInsightRow(row);
    }

    throw new Error("Unsupported row shape. Include either date or date_start fields.");
  });

  if (!records.length) {
    throw new Error("No valid rows were found in that payload.");
  }

  return records;
}

function normalizeDailyRecord(row) {
  return {
    date: String(row.date).slice(0, 10),
    campaignId: normalizeCampaignId(
      row.campaign_id || row.campaignId,
      row.campaign_name || row.campaignName
    ),
    campaignName: normalizeCampaignName(
      row.campaign_name || row.campaignName,
      row.campaign_id || row.campaignId
    ),
    impressions: toNumber(row.impressions),
    clicks: toNumber(row.clicks),
    conversions: toNumber(row.conversions ?? row.results),
    spend: toNumber(row.spend),
    revenue: toNumber(row.revenue)
  };
}

function normalizeMetaInsightRow(row) {
  return {
    date: String(row.date_start).slice(0, 10),
    campaignId: normalizeCampaignId(row.campaign_id, row.campaign_name),
    campaignName: normalizeCampaignName(row.campaign_name, row.campaign_id),
    impressions: toNumber(row.impressions),
    clicks: toNumber(row.clicks),
    conversions: sumMetaMetric(row.actions, RESULT_ACTION_TYPES),
    spend: toNumber(row.spend),
    revenue: sumMetaMetric(row.action_values, RESULT_ACTION_TYPES)
  };
}

function sumMetaMetric(collection, types) {
  if (!Array.isArray(collection)) {
    return 0;
  }

  return collection.reduce((sum, item) => {
    if (!types.includes(item.action_type)) {
      return sum;
    }

    return sum + toNumber(item.value);
  }, 0);
}

function normalizeCampaignId(value, fallbackName) {
  const raw = String(value || "").trim();
  if (raw) {
    return raw;
  }

  const rawName = String(fallbackName || "").trim();
  return rawName ? `name:${rawName}` : "all-account-activity";
}

function normalizeCampaignName(name, id) {
  const rawName = String(name || "").trim();
  if (rawName) {
    return rawName;
  }

  const rawId = String(id || "").trim();
  return rawId ? `Campaign ${rawId}` : "All account activity";
}

function createSvgDefs() {
  return `
    <defs>
      <linearGradient id="areaGradient" x1="0" x2="0" y1="0" y2="1">
        <stop offset="0%" stop-color="#007d76" stop-opacity="0.34"></stop>
        <stop offset="100%" stop-color="#007d76" stop-opacity="0.02"></stop>
      </linearGradient>
    </defs>
  `;
}

function buildEndpointUrl(endpoint) {
  const url = new URL(endpoint, window.location.href);
  url.searchParams.set("account_id", state.selectedAccountId);
  url.searchParams.set("start_date", elements.startDate.value);
  url.searchParams.set("end_date", elements.endDate.value);
  url.searchParams.set("time_increment", "1");
  url.searchParams.set("level", "campaign");
  url.searchParams.set(
    "fields",
    "campaign_id,campaign_name,date_start,date_stop,impressions,clicks,spend,actions,action_values"
  );
  return url.toString();
}

function buildAccountsEndpointUrl(endpoint) {
  const url = new URL(endpoint, window.location.href);
  const normalizedPath = url.pathname.replace(/\/+$/, "");
  if (normalizedPath.endsWith("/meta-insights")) {
    url.pathname = normalizedPath.replace(/\/meta-insights$/, "/meta-ad-accounts");
  }
  return url.toString();
}

async function readErrorMessage(response) {
  try {
    const raw = await response.text();

    if (!raw) {
      return `Request failed with ${response.status}`;
    }

    try {
      const payload = JSON.parse(raw);
      return (
        payload.message ||
        payload.error?.message ||
        payload.error ||
        `Request failed with ${response.status}`
      );
    } catch (parseError) {
      return `${response.status} ${response.statusText}: ${raw.slice(0, 180)}`;
    }
  } catch (error) {
    return `Request failed with ${response.status}`;
  }
}

function showTooltip(event, html) {
  elements.tooltip.hidden = false;
  elements.tooltip.innerHTML = html;
  elements.tooltip.style.left = `${event.clientX + 16}px`;
  elements.tooltip.style.top = `${event.clientY + 16}px`;
}

function hideTooltip() {
  elements.tooltip.hidden = true;
}

function populateAccountSelect(accounts) {
  const previousAccountId = state.selectedAccountId;
  elements.accountSelect.innerHTML = "";

  if (!accounts.length) {
    const option = document.createElement("option");
    option.value = "";
    option.textContent = "No ad accounts loaded";
    elements.accountSelect.appendChild(option);
    elements.accountSelect.value = "";
    state.selectedAccountId = "";
    updateAccountBadge("");
    return;
  }

  accounts.forEach((account) => {
    const option = document.createElement("option");
    option.value = String(account.account_id || account.id || "").replace(/^act_/, "");
    option.textContent = buildAccountLabel(account);
    option.selected = option.value === previousAccountId;
    elements.accountSelect.appendChild(option);
  });

  if (!elements.accountSelect.value && elements.accountSelect.options.length) {
    elements.accountSelect.selectedIndex = 0;
  }

  state.selectedAccountId = elements.accountSelect.value || previousAccountId;
  updateAccountBadge(state.selectedAccountId);
}

function resolvePreferredAccountId(accounts) {
  const candidates = [
    state.selectedAccountId,
    window.APP_CONFIG.accountId
  ]
    .map((value) => sanitizeAdAccountId(value))
    .filter(Boolean);

  for (const candidate of candidates) {
    const match = accounts.find((account) => {
      const accountId = sanitizeAdAccountId(account.account_id || account.id);
      return accountId === candidate;
    });

    if (match) {
      return sanitizeAdAccountId(match.account_id || match.id);
    }
  }

  return sanitizeAdAccountId(accounts[0]?.account_id || accounts[0]?.id);
}

function buildAccountLabel(account) {
  const cleanId = String(account.account_id || account.id || "").replace(/^act_/, "");
  const pieces = [];

  if (account.name) {
    pieces.push(account.name);
  }

  pieces.push(`act_${cleanId}`);

  if (account.currency) {
    pieces.push(account.currency);
  }

  return pieces.join(" • ");
}

function truncateLabel(value, maxLength) {
  const text = String(value || "");
  if (text.length <= maxLength) {
    return text;
  }

  return `${text.slice(0, Math.max(maxLength - 1, 1)).trim()}…`;
}

function updateAccountBadge(accountId) {
  const cleanId = sanitizeAdAccountId(accountId);
  elements.accountId.textContent = cleanId ? `act_${cleanId}` : "No ad account loaded";
}

function setStatus(message, isError = false) {
  elements.statusMessage.textContent = message;
  elements.statusMessage.style.color = isError ? "#9a490f" : "";
}

function toNumber(value) {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : 0;
}

function formatCurrency(value) {
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
    maximumFractionDigits: value >= 1000 ? 0 : 2
  }).format(value || 0);
}

function formatNumber(value) {
  return new Intl.NumberFormat("en-US", {
    maximumFractionDigits: value >= 1000 ? 0 : 1
  }).format(value || 0);
}

function formatMonth(value) {
  return new Intl.DateTimeFormat("en-US", {
    month: "short",
    year: "numeric"
  }).format(toDate(value.length === 7 ? `${value}-01` : value));
}

function formatLongDate(value) {
  return new Intl.DateTimeFormat("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric"
  }).format(toDate(value));
}

function sanitizeAdAccountId(value) {
  return String(value || "").replace(/^act_/, "").replace(/[^\d]/g, "");
}

function formatDayLabel(value, index, total) {
  const options = total > 40
    ? { month: "short" }
    : { month: "short", day: "numeric" };

  return new Intl.DateTimeFormat("en-US", options).format(toDate(value));
}

function getMonthKey(date) {
  return String(date).slice(0, 7);
}

function addDays(date, amount) {
  const next = new Date(date);
  next.setDate(next.getDate() + amount);
  return next;
}

function toDate(value) {
  return new Date(`${String(value).slice(0, 10)}T00:00:00`);
}

function toISODate(value) {
  const year = value.getFullYear();
  const month = String(value.getMonth() + 1).padStart(2, "0");
  const day = String(value.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function dayDiff(startDate, endDate) {
  const diff = toDate(endDate) - toDate(startDate);
  return Math.round(diff / 86400000);
}
