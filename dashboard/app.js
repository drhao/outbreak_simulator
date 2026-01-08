// Setup dimensions
const margin = { top: 20, right: 30, bottom: 40, left: 50 };
const width = document.querySelector('.chart-container').offsetWidth - margin.left - margin.right;
const height = 350 - margin.top - margin.bottom;

// State
let allData = [];
let dateRange = [];
let currentDateIndex = 0;
let isPlaying = false;
let playInterval;

// Load Data
d3.csv("../linked_cases_2021.csv").then(data => {
    // Parse Dates
    const parseDate = d3.timeParse("%Y-%m-%d");

    allData = data.map(d => ({
        ...d,
        onset_date: parseDate(d['發病日']),
        diag_date: parseDate(d['個案研判日']),
        count: 1 // Each row is one case
    })).filter(d => d.onset_date && d.diag_date); // Filter valid dates

    // Setup Date Range (Daily steps from min to max diagnosis date)
    const minDate = d3.min(allData, d => d.diag_date);
    const maxDate = d3.max(allData, d => d.diag_date);
    dateRange = d3.timeDays(minDate, d3.timeDay.offset(maxDate, 1));

    // Initialize UI
    initControls();
    updateDashboard();
});

function initControls() {
    const slider = document.getElementById('dateSlider');
    slider.max = dateRange.length - 1;
    slider.value = dateRange.length - 1; // Default to end
    currentDateIndex = parseInt(slider.value);

    // Slider Event
    slider.addEventListener('input', (e) => {
        currentDateIndex = parseInt(e.target.value);
        updateDashboard();
    });

    // Arrow Buttons
    document.getElementById('prevDay').addEventListener('click', () => {
        if (currentDateIndex > 0) {
            currentDateIndex--;
            slider.value = currentDateIndex;
            updateDashboard();
        }
    });

    document.getElementById('nextDay').addEventListener('click', () => {
        if (currentDateIndex < dateRange.length - 1) {
            currentDateIndex++;
            slider.value = currentDateIndex;
            updateDashboard();
        }
    });

    // Play Button
    document.getElementById('playBtn').addEventListener('click', togglePlay);
}

function togglePlay() {
    const btn = document.getElementById('playBtn');
    if (isPlaying) {
        clearInterval(playInterval);
        btn.textContent = "▶ Play";
        isPlaying = false;
    } else {
        if (currentDateIndex >= dateRange.length - 1) {
            currentDateIndex = 0; // Restart if at end
        }
        btn.textContent = "⏸ Pause";
        isPlaying = true;
        playInterval = setInterval(() => {
            if (currentDateIndex < dateRange.length - 1) {
                currentDateIndex++;
                document.getElementById('dateSlider').value = currentDateIndex;
                updateDashboard();
            } else {
                togglePlay(); // Stop at end
            }
        }, 100); // 100ms per day
    }
}

function updateDashboard() {
    const cutoffDate = dateRange[currentDateIndex];
    document.getElementById('currentDateLabel').textContent = d3.timeFormat("%Y-%m-%d")(cutoffDate);

    // Filter Data: Keep cases diagnosed on or before cutoffDate
    const filteredData = allData.filter(d => d.diag_date <= cutoffDate);

    // Update Stats
    document.getElementById('totalCases').textContent = filteredData.length.toLocaleString();

    // Aggregate Data for Charts
    const onsetCounts = d3.rollups(filteredData, v => v.length, d => d.onset_date)
        .map(([date, count]) => ({ date, count }))
        .sort((a, b) => a.date - b.date);

    const diagCounts = d3.rollups(filteredData, v => v.length, d => d.diag_date)
        .map(([date, count]) => ({ date, count }))
        .sort((a, b) => a.date - b.date);

    // Render
    renderHistogram('#onsetChart', onsetCounts, 'steelblue', '發病數');
    renderHistogram('#diagChart', diagCounts, 'orange', '研判數');
    renderCombinedLine('#combinedChart', onsetCounts, diagCounts);
}

function renderHistogram(selector, data, color, label) {
    const container = d3.select(selector);
    container.html(""); // Clear prev

    if (data.length === 0) return;

    const svg = container.append("svg")
        .attr("width", width + margin.left + margin.right)
        .attr("height", height + margin.top + margin.bottom)
        .append("g")
        .attr("transform", `translate(${margin.left},${margin.top})`);

    // X Axis
    const x = d3.scaleTime()
        .domain(d3.extent(dateRange)) // Fixed domain to see progression
        .range([0, width]);

    svg.append("g")
        .attr("transform", `translate(0,${height})`)
        .call(d3.axisBottom(x).ticks(5).tickFormat(d3.timeFormat("%b %Y")));

    // Y Axis (Dynamic max for better visibility or fixed? Let's use current max to zoom in)
    // Actually for 'dynamic' feel, fixed Y might be better to see bar growth, 
    // but COVID waves vary wildly. Let's use dynamic max of *current* view or global max?
    // User asked for "dynamic dashboard... selecting time point... filter diagnosis date <= time".
    // Usually epicurves maintain fixed axes to show growth relative to peak. 
    // Let's use Global Max of the entire dataset for stability.

    const globalMax = d3.max([
        d3.max(d3.rollups(allData, v => v.length, d => d.onset_date), d => d[1]),
        d3.max(d3.rollups(allData, v => v.length, d => d.diag_date), d => d[1])
    ]) || 100;

    const y = d3.scaleLinear()
        .domain([0, globalMax * 1.1])
        .range([height, 0]);

    svg.append("g")
        .call(d3.axisLeft(y));

    // Bars
    // Histogram usually bins dates. We have daily counts. 
    // If we use bar width = 1 day, it might be very thin (365 days).
    // Let's use bar width based on chart width / days.
    const dayWidth = width / dateRange.length;

    svg.selectAll("rect")
        .data(data)
        .join("rect")
        .attr("x", d => x(d.date))
        .attr("y", d => y(d.count))
        .attr("width", Math.max(1, dayWidth - 1))
        .attr("height", d => height - y(d.count))
        .attr("fill", color)
        .attr("opacity", 0.7);
}

function renderCombinedLine(selector, onsetData, diagData) {
    const container = d3.select(selector);
    container.html("");

    const svg = container.append("svg")
        .attr("width", width + margin.left + margin.right)
        .attr("height", height + margin.top + margin.bottom)
        .append("g")
        .attr("transform", `translate(${margin.left},${margin.top})`);

    const x = d3.scaleTime()
        .domain(d3.extent(dateRange))
        .range([0, width]);

    const globalMax = d3.max([
        d3.max(d3.rollups(allData, v => v.length, d => d.onset_date), d => d[1]),
        d3.max(d3.rollups(allData, v => v.length, d => d.diag_date), d => d[1])
    ]) || 100;

    const y = d3.scaleLinear()
        .domain([0, globalMax * 1.1])
        .range([height, 0]);

    svg.append("g")
        .attr("transform", `translate(0,${height})`)
        .call(d3.axisBottom(x).ticks(5).tickFormat(d3.timeFormat("%b %Y")));

    svg.append("g").call(d3.axisLeft(y));

    // Line generator
    const line = d3.line()
        .x(d => x(d.date))
        .y(d => y(d.count))
        .curve(d3.curveMonotoneX); // Smooth curve

    // Onset Line
    if (onsetData.length > 0) {
        svg.append("path")
            .datum(onsetData)
            .attr("fill", "none")
            .attr("stroke", "steelblue")
            .attr("stroke-width", 2)
            .attr("d", line);

        // Legend dot
        svg.append("circle").attr("cx", width - 150).attr("cy", 10).attr("r", 4).style("fill", "steelblue");
        svg.append("text").attr("x", width - 140).attr("y", 10).text("發病日").style("font-size", "12px").attr("alignment-baseline", "middle");
    }

    // Diag Line
    if (diagData.length > 0) {
        svg.append("path")
            .datum(diagData)
            .attr("fill", "none")
            .attr("stroke", "orange")
            .attr("stroke-width", 2)
            .attr("stroke-dasharray", "4") // Dashed for distinction
            .attr("d", line);

        svg.append("circle").attr("cx", width - 150).attr("cy", 30).attr("r", 4).style("fill", "orange");
        svg.append("text").attr("x", width - 140).attr("y", 30).text("研判日").style("font-size", "12px").attr("alignment-baseline", "middle");
    }
}
