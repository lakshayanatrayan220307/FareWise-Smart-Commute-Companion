/* ==========================================================
                FareWise EXPENSE TRACKER
==========================================================*/
let rides = [];
let currentUid = null;     // logged-in user's ID (used for the budget key)
let vehicleChart = null;

/* ==========================================================
                SMALL HELPERS
==========================================================*/
function on(id, eventName, handler){
    const el = document.getElementById(id);
    if(el) el.addEventListener(eventName, handler);
}

function setText(id, value){
    const el = document.getElementById(id);
    if(el) el.textContent = value;
}

function escHtml(value){
    return String(value == null ? "" : value).replace(/[&<>"']/g, c => ({
        "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
    }[c]));
}

function formatCurrency(amount){
    return "₹" + Number(amount || 0).toLocaleString("en-IN");
}

/* ----------------------------------------------------------
   DATE PARSING
   Rides are saved with toLocaleDateString(), whose order
   (dd/mm/yyyy or mm/dd/yyyy) depends on the browser locale.
   We learn this browser's order and read the dates with it.
---------------------------------------------------------- */
const DATE_ORDER = (() => {
    const sample = new Date(2001, 10, 25).toLocaleDateString(); // 25 Nov 2001
    const parts = sample.split(/\D+/).filter(Boolean).map(Number);
    return {
        d: parts.indexOf(25),
        m: parts.indexOf(11),
        y: parts.indexOf(2001)
    };
})();

function parseRideDate(text){
    if(!text) return new Date(NaN);
    const parts = String(text).split(/\D+/).filter(Boolean).map(Number);
    if(parts.length === 3 && DATE_ORDER.d >= 0 && DATE_ORDER.m >= 0 && DATE_ORDER.y >= 0){
        const date = new Date(
            parts[DATE_ORDER.y],
            parts[DATE_ORDER.m] - 1,
            parts[DATE_ORDER.d]
        );
        if(!isNaN(date)) return date;
    }
    return new Date(text);
}

function monthLabelOf(ride){
    const date = parseRideDate(ride.date);
    if(isNaN(date)) return "Unknown";
    return date.toLocaleString("default", { month: "long", year: "numeric" });
}

/* ==========================================================
            LOAD MY RIDES FROM FLASK DATABASE
========================================================== */
async function fetchRidesFromAPI(){
    try{
        const response = await apiFetch('/api/rides');
        if(!response.ok){
            throw new Error('Server error ' + response.status);
        }
        const data = await response.json();
        rides = data.map(ride => ({
            id: ride.id,
            vehicle: ride.vehicle,
            from: ride.pickup,
            to: ride.destination,
            distance: ride.distance + ' km',
            duration: ride.duration + ' mins',
            fare: ride.estimated_fare,
            quotedFare: ride.quoted_fare,
            saved: ride.money_saved,
            date: ride.ride_date,
            time: ride.ride_time
        }));
    }catch(error){
        if (isAuthError(error)) return;
        console.error('Error loading rides:', error);
        alert('Unable to load rides from database.');
    }
}

/* ==========================================================
                VEHICLE DETAILS
==========================================================*/
const vehicleEmoji = {
    auto: "🛺",
    cab: "🚕",
    bike: "🏍️"
};
const vehicleLabel = {
    auto: "Auto Rickshaw",
    cab: "Cab",
    bike: "Bike Taxi"
};

/* ==========================================================
                PAGE LOAD
==========================================================*/
document.addEventListener("DOMContentLoaded", async () => {
    const loginLock = document.getElementById("loginLock");
    const protectedContent = document.getElementById("protectedContent");

    const user = await requireUser();

    // Not logged in
    if (!user) {
        loginLock.hidden = false;
        protectedContent.hidden = true;
        return;
    }

    // Logged in
    currentUid = user.uid;
    loginLock.hidden = true;
    protectedContent.hidden = false;

    setupEventListeners();
    loadBudget();

    await fetchRidesFromAPI();
    refreshTrackerUI();
});

/* ==========================================================
        REFRESH EVERYTHING ON THE PAGE
        (each step is isolated so one failure can't
         stop the others, for example the chart)
==========================================================*/
function refreshTrackerUI(){
    const steps = [
        updateSummaryCards,
        renderMonthlyOverview,
        loadMonthFilter,
        filterRides,
        updateInsights,
        updateBudgetCard,
        renderVehicleChart
    ];
    steps.forEach(step => {
        try{
            step();
        }catch(error){
            console.error(step.name + " failed:", error);
        }
    });
}

/* ==========================================================
                PART 2
            SUMMARY DASHBOARD
==========================================================*/
function updateSummaryCards() {
    let totalSpent = 0;
    let totalDistance = 0;
    let totalDuration = 0;
    const vehicleCount = { auto: 0, cab: 0, bike: 0 };

    rides.forEach(ride => {
        totalSpent += Number(ride.fare) || 0;
        totalDistance += parseFloat(ride.distance) || 0;
        totalDuration += parseFloat(ride.duration) || 0;
        if(vehicleCount[ride.vehicle] !== undefined){
            vehicleCount[ride.vehicle]++;
        }
    });

    setText("totalSpent", formatCurrency(totalSpent));
    setText("totalRides", rides.length);
    setText(
        "avgCostPerRide",
        rides.length > 0
            ? formatCurrency(Math.round(totalSpent / rides.length))
            : "₹0"
    );

    let favourite = "--";
    let highest = 0;
    for(const vehicle in vehicleCount){
        if(vehicleCount[vehicle] > highest){
            highest = vehicleCount[vehicle];
            favourite = vehicleLabel[vehicle];
        }
    }
    setText("mostUsedVehicle", favourite);
    setText("totalDistance", totalDistance.toFixed(1) + " km");

    const hours = Math.floor(totalDuration / 60);
    const minutes = Math.round(totalDuration % 60);
    setText(
        "totalTravelTime",
        hours > 0 ? `${hours} hr ${minutes} min` : `${minutes} min`
    );
}

/* ==========================================================
                PART 3
        MONTHLY EXPENSE OVERVIEW
==========================================================*/
function renderMonthlyOverview(){
    const container =
        document.getElementById("monthlyOverviewContainer");
    if(!container) return;
    container.innerHTML = "";

    if(rides.length === 0){
        container.innerHTML = `
        <div class="no-data-card">
            <div class="no-data-icon">📊</div>
            <h3>No Expense Data Yet</h3>
            <p>
                Estimate your first ride to start
                tracking your monthly
                transportation expenses.
            </p>
            <a href="estimate.html" class="start-btn">
                Estimate Your First Ride
            </a>
        </div>
        `;
        return;
    }

    const monthlyData = {};
    rides.forEach(ride => {
        const month = monthLabelOf(ride);
        if(!monthlyData[month]){
            monthlyData[month] = { fare: 0, rides: 0 };
        }
        monthlyData[month].fare += Number(ride.fare) || 0;
        monthlyData[month].rides++;
    });

    for(const month in monthlyData){
        const card = document.createElement("div");
        card.className = "month-card";
        card.innerHTML = `
        <h3>${escHtml(month)}</h3>
        <div class="month-amount">
            ${formatCurrency(monthlyData[month].fare)}
        </div>
        <p>
            ${monthlyData[month].rides}
            Ride${monthlyData[month].rides > 1 ? "s" : ""}
        </p>
        `;
        container.appendChild(card);
    }
}

/* ==========================================================
                PART 4
        EXPENSE TABLE RENDERING
==========================================================*/
function getStatusBadge(saved){
    if(saved > 0){
        return `<span class="status-badge saved">Saved</span>`;
    }
    if(saved < 0){
        return `<span class="status-badge overpaid">Overpaid</span>`;
    }
    return `<span class="status-badge fair">Fair</span>`;
}

function renderExpenseTable(list){
    const tableBody = document.getElementById("expenseTableBody");
    const tableContainer = document.getElementById("expenseTableContainer");
    const emptyState = document.getElementById("emptyState");
    tableBody.innerHTML = "";

    if(list.length === 0){
        tableContainer.style.display = "none";
        emptyState.style.display = "block";
        setText("resultsCount", "0 rides found");
        return;
    }

    tableContainer.style.display = "block";
    emptyState.style.display = "none";
    setText("resultsCount", list.length + " rides found");

    list.forEach(ride => {
        const saved = Number(ride.saved) || 0;
        const row = document.createElement("tr");
        row.innerHTML = `
<td>${escHtml(ride.date)}</td>
<td>${vehicleLabel[ride.vehicle] || escHtml(ride.vehicle)}</td>
<td>${escHtml(ride.from)}</td>
<td>${escHtml(ride.to)}</td>
<td>${escHtml(ride.distance)}</td>
<td>${escHtml(ride.duration)}</td>
<td class="fare-cell">${formatCurrency(ride.fare)}</td>
<td>${formatCurrency(ride.quotedFare)}</td>
<td>${formatCurrency(Math.abs(saved))}</td>
<td>${getStatusBadge(saved)}</td>
<td>
<div class="table-actions">
<button class="btn-view" onclick="viewRide(${ride.id})">View</button>
<button class="btn-delete" onclick="deleteRide(${ride.id})">Delete</button>
</div>
</td>
`;
        tableBody.appendChild(row);
    });
}

/* ==========================================================
                PART 5
        SEARCH • FILTER • SORT
==========================================================*/
function filterRides(){
    let filtered = [...rides];

    // Search
    const search =
        document.getElementById("searchRide").value.toLowerCase().trim();
    if(search){
        filtered = filtered.filter(ride =>
            String(ride.from).toLowerCase().includes(search) ||
            String(ride.to).toLowerCase().includes(search)
        );
    }

    // Vehicle filter
    const vehicle = document.getElementById("vehicleFilter").value;
    if(vehicle !== "all"){
        filtered = filtered.filter(ride => ride.vehicle === vehicle);
    }

    // Month filter
    const month = document.getElementById("monthFilter").value;
    if(month !== "all"){
        filtered = filtered.filter(ride => monthLabelOf(ride) === month);
    }

    // Sorting (ride id breaks ties between rides on the same day)
    const sort = document.getElementById("sortFilter").value;
    const dateOf = ride => parseRideDate(ride.date);

    switch(sort){
        case "oldest":
            filtered.sort((a, b) => (dateOf(a) - dateOf(b)) || (a.id - b.id));
            break;
        case "highest":
            filtered.sort((a, b) => b.fare - a.fare);
            break;
        case "lowest":
            filtered.sort((a, b) => a.fare - b.fare);
            break;
        default:
            filtered.sort((a, b) => (dateOf(b) - dateOf(a)) || (b.id - a.id));
    }

    renderExpenseTable(filtered);
}

/* ==========================================================
        LOAD MONTH FILTER
==========================================================*/
function loadMonthFilter(){
    const monthFilter = document.getElementById("monthFilter");
    const previous = monthFilter.value;

    const months = [];
    rides.forEach(ride => {
        const month = monthLabelOf(ride);
        if(!months.includes(month)){
            months.push(month);
        }
    });

    monthFilter.innerHTML =
        `<option value="all">All Months</option>` +
        months.map(month =>
            `<option value="${escHtml(month)}">${escHtml(month)}</option>`
        ).join("");

    // Keep the user's selection if it still exists
    monthFilter.value = months.includes(previous) ? previous : "all";
}

/* ==========================================================
                PART 6
            TRAVEL INSIGHTS
==========================================================*/
function updateInsights(){
    if(rides.length === 0){
        setText("mostExpensiveRide", "--");
        setText("cheapestRide", "--");
        setText("longestTrip", "--");
        setText("shortestTrip", "--");
        setText("moneySavedThisMonth", "₹0");
        setText("avgDailySpending", "₹0");
        return;
    }

    const expensive = rides.reduce((a, b) => a.fare > b.fare ? a : b);
    setText("mostExpensiveRide", "₹" + expensive.fare);

    const cheap = rides.reduce((a, b) => a.fare < b.fare ? a : b);
    setText("cheapestRide", "₹" + cheap.fare);

    const longest = rides.reduce((a, b) =>
        parseFloat(a.distance) > parseFloat(b.distance) ? a : b
    );
    setText("longestTrip", longest.distance);

    const shortest = rides.reduce((a, b) =>
        parseFloat(a.distance) < parseFloat(b.distance) ? a : b
    );
    setText("shortestTrip", shortest.distance);

    // Money saved this month
    const now = new Date();
    let saved = 0;
    rides.forEach(ride => {
        const d = parseRideDate(ride.date);
        if(
            !isNaN(d) &&
            d.getMonth() === now.getMonth() &&
            d.getFullYear() === now.getFullYear() &&
            Number(ride.saved) > 0
        ){
            saved += Number(ride.saved);
        }
    });
    setText("moneySavedThisMonth", "₹" + saved);

    // Average daily spending
    const totalFare = rides.reduce((sum, ride) => sum + (Number(ride.fare) || 0), 0);
    const days = new Date().getDate();
    setText("avgDailySpending", "₹" + Math.round(totalFare / days));
}

/* ==========================================================
                PART 7
            MONTHLY BUDGET
            (saved separately for each user)
==========================================================*/
function budgetKey(){
    return "fareBudget_" + currentUid;
}

function loadBudget(){
    const budget = Number(localStorage.getItem(budgetKey())) || 0;
    document.getElementById("monthlyBudget").value = budget || "";
}

function saveBudget(){
    const budget = Number(document.getElementById("monthlyBudget").value);
    if(!budget || budget <= 0){
        alert("Please enter a valid monthly budget.");
        return;
    }
    localStorage.setItem(budgetKey(), budget);
    updateBudgetCard();
    alert("✅ Monthly budget saved successfully!");
}

function spentThisMonth(){
    const now = new Date();
    return rides.reduce((sum, ride) => {
        const d = parseRideDate(ride.date);
        const sameMonth =
            !isNaN(d) &&
            d.getMonth() === now.getMonth() &&
            d.getFullYear() === now.getFullYear();
        return sameMonth ? sum + (Number(ride.fare) || 0) : sum;
    }, 0);
}

function updateBudgetCard(){
    const budget = Number(localStorage.getItem(budgetKey())) || 0;
    const spent = spentThisMonth();
    const remaining = budget - spent;

    setText("budgetAmount", formatCurrency(budget));
    setText("budgetSpent", formatCurrency(spent));

    const remainingEl = document.getElementById("budgetRemaining");
    if(remainingEl){
        remainingEl.textContent =
            (remaining < 0 ? "-" : "") + formatCurrency(Math.abs(remaining));
        remainingEl.classList.toggle("negative", remaining < 0);
    }

    const rawPercent = budget > 0 ? (spent / budget) * 100 : 0;
    const progress = Math.min(rawPercent, 100);

    setText("budgetPercent", Math.round(rawPercent) + "%");

    if(budget <= 0){
        setText("budgetNote", "Set a monthly budget above to start tracking.");
    }else if(spent > budget){
        setText("budgetNote", "Over budget by " + formatCurrency(spent - budget));
    }else{
        setText("budgetNote", Math.round(rawPercent) + "% of your budget used this month");
    }

    const bar = document.getElementById("budgetProgressFill");
    if(bar){
        bar.style.width = progress + "%";
        if(progress < 60){
            bar.style.background = "#27ae60";
        }else if(progress < 90){
            bar.style.background = "#f4a213";
        }else{
            bar.style.background = "#e74c3c";
        }
    }
}

/* ==========================================================
                PART 8
        ACTIONS • EXPORT • CLEAR HISTORY
==========================================================*/
// VIEW RIDE DETAILS
function viewRide(id){
    const ride = rides.find(r => r.id === id);
    if(!ride){
        alert("Ride not found.");
        return;
    }
    alert(
`🚖 FareWise Ride Details
Vehicle : ${vehicleLabel[ride.vehicle]}
Pickup : ${ride.from}
Destination : ${ride.to}
Distance : ${ride.distance}
Duration : ${ride.duration}
Estimated Fare : ₹${ride.fare}
Driver Fare : ₹${ride.quotedFare}
Money Saved : ₹${Math.abs(ride.saved)}
Status : ${ride.saved > 0 ? "Saved" : ride.saved < 0 ? "Overpaid" : "Fair"}
Date : ${ride.date}
Time : ${ride.time}`
    );
}

// DELETE ONE RIDE
async function deleteRide(id){
    if(!confirm("Delete this ride from Expense Tracker?")){
        return;
    }
    try{
        const response = await apiFetch(
            `/api/rides/${id}`,
            { method: "DELETE" }
        );
        if(!response.ok){
            throw new Error("Failed to delete ride");
        }
        rides = rides.filter(r => r.id !== id);
        refreshTrackerUI();
    }catch(error){
        if (isAuthError(error)) return;
        console.error("Delete error:", error);
        alert("Unable to delete ride from database.");
    }
}

// CLEAR HISTORY (only this user's rides)
async function clearHistory(){
    if(!confirm("Delete ALL ride history?")){
        return;
    }
    try{
        const response = await apiFetch(
            "/api/rides",
            { method: "DELETE" }
        );
        if(!response.ok){
            throw new Error("Failed to clear history");
        }
        rides = [];
        refreshTrackerUI();
        alert("History Cleared Successfully.");
    }catch(error){
        if (isAuthError(error)) return;
        console.error("Clear history error:", error);
        alert("Unable to clear ride history from database.");
    }
}

// EXPORT CSV
function exportCsv(){
    if(rides.length === 0){
        alert("No rides to export.");
        return;
    }
    const esc = value =>
        `"${String(value).replace(/"/g, '""')}"`;

    let csv =
"Date,Vehicle,Pickup,Destination,Distance,Duration,Estimated Fare,Driver Fare,Saved\n";

    rides.forEach(ride => {
        csv += [
            ride.date,
            vehicleLabel[ride.vehicle],
            ride.from,
            ride.to,
            ride.distance,
            ride.duration,
            ride.fare,
            ride.quotedFare,
            ride.saved
        ].map(esc).join(",") + "\n";
    });

    const blob = new Blob([csv], { type: "text/csv" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "FareWise_Expenses.csv";
    a.click();
    URL.revokeObjectURL(url);
}

// BUTTON + FILTER LISTENERS (attached once)
function setupEventListeners(){
    on("saveBudgetBtn", "click", saveBudget);
    on("monthlyBudget", "keydown", e => { if(e.key === "Enter") saveBudget(); });

    on("exportCsvBtn", "click", exportCsv);
    on("exportPdfBtn", "click", () => window.print());
    on("clearHistoryBtn", "click", clearHistory);

    // Search / filter / sort controls
    on("searchRide", "input", filterRides);
    ["vehicleFilter", "monthFilter", "sortFilter"].forEach(id =>
        on(id, "change", filterRides)
    );
}

/* ==========================================================
                VEHICLE USAGE GRAPH
==========================================================*/
function renderVehicleChart(){
    const canvas = document.getElementById("vehicleChart");
    const wrap = document.getElementById("chartWrap");
    const empty = document.getElementById("chartEmpty");
    if(!canvas || !wrap || !empty) return;

    const autoCount = rides.filter(r => r.vehicle === "auto").length;
    const cabCount  = rides.filter(r => r.vehicle === "cab").length;
    const bikeCount = rides.filter(r => r.vehicle === "bike").length;
    const total = autoCount + cabCount + bikeCount;

    // Destroy the old chart before drawing a new one
    if(vehicleChart){
        vehicleChart.destroy();
        vehicleChart = null;
    }

    // No rides yet
    if(total === 0){
        wrap.hidden = true;
        empty.hidden = false;
        setText("chartEmptyText",
            "Your vehicle usage chart will appear here after your first ride.");
        return;
    }

    // Chart.js failed to load (network, ad blocker...)
    if(typeof Chart === "undefined"){
        wrap.hidden = true;
        empty.hidden = false;
        setText("chartEmptyText",
            "The chart library couldn't be loaded. Check your internet connection and refresh.");
        return;
    }

    empty.hidden = true;
    wrap.hidden = false;

    Chart.defaults.font.family = "'Poppins', sans-serif";

    vehicleChart = new Chart(canvas, {
        type: "doughnut",
        data: {
            labels: ["🚕 Cab", "🛺 Auto", "🏍️ Bike Taxi"],
            datasets: [{
                data: [cabCount, autoCount, bikeCount],
                backgroundColor: ["#4F46E5", "#F59E0B", "#10B981"],
                borderColor: "#ffffff",
                borderWidth: 3
            }]
        },
        options: {
            responsive: true,
            maintainAspectRatio: false,
            cutout: "60%",
            plugins: {
                legend: {
                    position: "bottom",
                    labels: {
                        padding: 18,
                        usePointStyle: true
                    }
                }
            }
        }
    });
}