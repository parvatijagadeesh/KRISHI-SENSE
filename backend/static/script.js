/* ============================================================
   KRISHI SENSE – script.js
   Full frontend logic: GPS detect, location search, NASA data,
   dashboard rendering, Chart.js charts, table population.
============================================================ */

document.addEventListener("DOMContentLoaded", function () {

    /* ---- DOM refs ---- */
    const locationBtn   = document.getElementById("locationBtn");
    const searchBtn     = document.getElementById("searchBtn");
    const placeInput    = document.getElementById("placeInput");
    const locationStatus = document.getElementById("locationStatus");
    const statusBar     = document.getElementById("statusBar");
    const statusIcon    = document.getElementById("statusIcon");
    const spinner       = document.getElementById("spinner");
    const resultsSection = document.getElementById("results");

    /* Active Chart.js instances – destroy before re-drawing */
    let charts = {};

    /* ============================================================
       STATUS BAR HELPERS
    ============================================================ */
    function setStatus(type, icon, message) {
        statusBar.className = "status-bar status-" + type;
        statusIcon.textContent = icon;
        locationStatus.textContent = message;
        if (type === "loading") {
            spinner.classList.remove("hidden");
        } else {
            spinner.classList.add("hidden");
        }
    }

    /* ============================================================
       QUICK EXAMPLE PILLS
    ============================================================ */
    document.querySelectorAll(".pill").forEach(function (pill) {
        pill.addEventListener("click", function () {
            placeInput.value = pill.getAttribute("data-place");
            searchLocation();
        });
    });

    /* ============================================================
       GPS – DETECT MY LOCATION
    ============================================================ */
    locationBtn.addEventListener("click", function () {
        if (!navigator.geolocation) {
            setStatus("error", "❌",
                "GPS is not supported by your browser. Please use the search box instead.");
            return;
        }

        setButtonsEnabled(false);
        setStatus("loading", "📍", "Requesting GPS permission...");

        navigator.geolocation.getCurrentPosition(
            async function (position) {
                const lat = position.coords.latitude;
                const lon = position.coords.longitude;

                setStatus("loading", "🗺️", "Identifying your location...");

                /* Reverse geocode via Flask (which calls Nominatim) */
                let placeName = "Current Location";
                try {
                    const r = await fetch("/reverse_geocode", {
                        method: "POST",
                        headers: { "Content-Type": "application/json" },
                        body: JSON.stringify({ latitude: lat, longitude: lon })
                    });
                    if (r.ok) {
                        const j = await r.json();
                        if (j.place) placeName = j.place;
                    }
                } catch (_) { /* ignore – fallback to "Current Location" */ }

                await fetchNASAData(lat, lon, placeName);
            },

            function (err) {
                setButtonsEnabled(true);
                let msg = "Location access was denied. Please use Search Any Location below.";
                if (err.code === err.POSITION_UNAVAILABLE) {
                    msg = "Your location is currently unavailable. Please use Search Any Location.";
                } else if (err.code === err.TIMEOUT) {
                    msg = "GPS timed out. Please try again or use Search Any Location.";
                }
                setStatus("error", "❌", msg);
            },

            { enableHighAccuracy: true, timeout: 15000, maximumAge: 0 }
        );
    });

    /* ============================================================
       SEARCH LOCATION
    ============================================================ */
    searchBtn.addEventListener("click", searchLocation);

    placeInput.addEventListener("keypress", function (e) {
        if (e.key === "Enter") searchLocation();
    });

    async function searchLocation() {
        const place = placeInput.value.trim();

        if (!place) {
            setStatus("error", "⚠️",
                "Please enter a village, town, city or district name.");
            return;
        }

        setButtonsEnabled(false);
        setStatus("loading", "🔍", "Searching for: " + place + "...");

        try {
            const response = await fetch("/search_location", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ place: place })
            });

            /* Safely parse JSON (handles unexpected HTML errors) */
            let result;
            try {
                result = await response.json();
            } catch (_) {
                throw new Error(
                    "Server returned an unexpected response. Please try again.");
            }

            if (!response.ok) {
                throw new Error(result.error ||
                    "Location not found. Please try a different name.");
            }

            await fetchNASAData(result.latitude, result.longitude, result.place);

        } catch (err) {
            setStatus("error", "❌", err.message);
        } finally {
            setButtonsEnabled(true);
        }
    }

    /* ============================================================
       FETCH NASA DATA
    ============================================================ */
    async function fetchNASAData(latitude, longitude, place) {
        setButtonsEnabled(false);
        setStatus("loading", "🛰️",
            "Retrieving NASA satellite observations for " + place + "...");

        try {
            const response = await fetch("/get_data", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ latitude: latitude, longitude: longitude })
            });

            let result;
            try {
                result = await response.json();
            } catch (_) {
                throw new Error(
                    "NASA data server returned an unexpected response. Please try again.");
            }

            if (!response.ok) {
                throw new Error(result.error ||
                    "Unable to retrieve NASA data. Please try again.");
            }

            /* ---- Update location details ---- */
            document.getElementById("locationDetails").textContent =
                "📍 " + place +
                "  |  Lat: " + latitude.toFixed(4) +
                "  |  Lon: " + longitude.toFixed(4);

            /* ---- Render dashboard ---- */
            renderDashboard(result.data);

            /* ---- Show results & scroll ---- */
            resultsSection.classList.remove("hidden");
            setStatus("success", "✅",
                "NASA environmental data retrieved successfully for " + place + "!");
            resultsSection.scrollIntoView({ behavior: "smooth", block: "start" });

        } catch (err) {
            setStatus("error", "❌", err.message);
        } finally {
            setButtonsEnabled(true);
        }
    }

    /* ============================================================
       RENDER DASHBOARD (cards, charts, table)
    ============================================================ */
    function renderDashboard(data) {
        const temp  = data.temperature || {};
        const rain  = data.rainfall    || {};
        const hum   = data.humidity    || {};
        const wind  = data.wind_speed  || {};

        /* Latest value cards */
        setCard("Temp", temp, "°C",
            document.getElementById("latestTemp"),
            document.getElementById("dateTemp"),
            document.getElementById("trendTemp"));

        setCard("Rain", rain, " mm/day",
            document.getElementById("latestRain"),
            document.getElementById("dateRain"),
            document.getElementById("trendRain"));

        setCard("Hum", hum, "%",
            document.getElementById("latestHum"),
            document.getElementById("dateHum"),
            document.getElementById("trendHum"));

        setCard("Wind", wind, " m/s",
            document.getElementById("latestWind"),
            document.getElementById("dateWind"),
            document.getElementById("trendWind"));

        /* Charts */
        drawChart("chartTemp", temp, "Temperature (°C)",
            "rgba(255,160,0,0.15)", "#ff8f00");
        drawChart("chartRain", rain, "Rainfall (mm/day)",
            "rgba(2,136,209,0.15)", "#0288d1");
        drawChart("chartHum",  hum,  "Humidity (%)",
            "rgba(0,131,143,0.15)", "#00838f");
        drawChart("chartWind", wind, "Wind Speed (m/s)",
            "rgba(123,31,162,0.15)", "#7b1fa2");

        /* Table */
        buildTable(temp, rain, hum, wind);
    }

    /* Set a summary card's latest value */
    function setCard(label, values, unit, latestEl, dateEl, trendEl) {
        const entries = Object.entries(values);
        if (entries.length === 0) {
            latestEl.textContent = "N/A";
            dateEl.textContent   = "No data available";
            trendEl.textContent  = "";
            return;
        }
        /* Entries are already date-sorted (backend sends sorted dict) */
        const last   = entries[entries.length - 1];
        const latest = last[1];
        latestEl.textContent = formatValue(latest) + unit;
        dateEl.textContent   = "as of " + last[0];

        /* Trend: compare latest to 3 days prior (if available) */
        if (entries.length >= 3) {
            const prior  = entries[entries.length - 3][1];
            const diff   = latest - prior;
            const arrow  = diff > 0.5 ? "▲ Rising" :
                           diff < -0.5 ? "▼ Falling" : "→ Stable";
            trendEl.textContent = arrow + " (vs 3 days ago)";
        } else {
            trendEl.textContent = "";
        }
    }

    function formatValue(v) {
        return Number(v).toFixed(2);
    }

    /* ============================================================
       CHART.JS HELPERS
    ============================================================ */
    function drawChart(canvasId, values, label, bgColor, borderColor) {
        const ctx = document.getElementById(canvasId);
        if (!ctx) return;

        /* Destroy existing instance */
        if (charts[canvasId]) {
            charts[canvasId].destroy();
        }

        const entries = Object.entries(values);
        if (entries.length === 0) {
            ctx.getContext("2d").clearRect(0, 0, ctx.width, ctx.height);
            return;
        }

        const labels  = entries.map(function (e) { return e[0]; });
        const dataArr = entries.map(function (e) { return e[1]; });

        charts[canvasId] = new Chart(ctx, {
            type: "line",
            data: {
                labels: labels,
                datasets: [{
                    label: label,
                    data: dataArr,
                    backgroundColor: bgColor,
                    borderColor: borderColor,
                    borderWidth: 2.5,
                    pointBackgroundColor: borderColor,
                    pointRadius: 4,
                    pointHoverRadius: 6,
                    fill: true,
                    tension: 0.35
                }]
            },
            options: {
                responsive: true,
                maintainAspectRatio: true,
                plugins: {
                    legend: { display: false },
                    tooltip: {
                        callbacks: {
                            label: function (ctx) {
                                return " " + ctx.parsed.y + " " + label.split("(")[1].replace(")", "");
                            }
                        }
                    }
                },
                scales: {
                    x: {
                        ticks: {
                            font: { size: 10 },
                            maxRotation: 45,
                            minRotation: 30
                        },
                        grid: { color: "rgba(0,0,0,0.05)" }
                    },
                    y: {
                        ticks: { font: { size: 11 } },
                        grid: { color: "rgba(0,0,0,0.07)" }
                    }
                }
            }
        });
    }

    /* ============================================================
       TABLE
    ============================================================ */
    function buildTable(temp, rain, hum, wind) {
        const tbody = document.getElementById("tableBody");
        tbody.innerHTML = "";

        /* Collect all unique dates */
        const allDates = new Set([
            ...Object.keys(temp),
            ...Object.keys(rain),
            ...Object.keys(hum),
            ...Object.keys(wind)
        ]);

        /* Sort dates (they are "DD Mon YYYY" strings – sort by value using lookup) */
        const sortedDates = Array.from(allDates).sort(function (a, b) {
            return new Date(a) - new Date(b);
        });

        if (sortedDates.length === 0) {
            const tr = document.createElement("tr");
            tr.innerHTML = "<td colspan='5' style='text-align:center;color:#888'>No data available.</td>";
            tbody.appendChild(tr);
            return;
        }

        sortedDates.forEach(function (date) {
            const tr = document.createElement("tr");
            tr.innerHTML =
                "<td>" + date + "</td>" +
                "<td>" + cell(temp[date], "°C") + "</td>" +
                "<td>" + cell(rain[date], " mm/day") + "</td>" +
                "<td>" + cell(hum[date], "%") + "</td>" +
                "<td>" + cell(wind[date], " m/s") + "</td>";
            tbody.appendChild(tr);
        });
    }

    function cell(val, unit) {
        if (val === undefined || val === null) return "—";
        return Number(val).toFixed(2) + unit;
    }

    /* ============================================================
       UTILITY
    ============================================================ */
    function setButtonsEnabled(enabled) {
        locationBtn.disabled = !enabled;
        searchBtn.disabled   = !enabled;
    }

});
