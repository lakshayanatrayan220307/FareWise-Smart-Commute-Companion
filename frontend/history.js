/* ==========================================================
                FareWise history.js
==========================================================*/
let rides = [];

/* ==========================================================
                SMALL HELPERS
==========================================================*/
function $(id){
    return document.getElementById(id);
}

function setText(id, value){
    const el = $(id);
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

function emojiOf(vehicle){
    return vehicleEmoji[vehicle] || "🚖";
}
function labelOf(vehicle){
    return vehicleLabel[vehicle] || vehicle || "Ride";
}

/* ==========================================================
        SAVINGS STATUS (Saved / Overpaid / Fair)
==========================================================*/
function statusBadge(saved){
    saved = Number(saved) || 0;
    if(saved > 0){
        return `<span class="savings-badge saved">✅ Saved ${formatCurrency(saved)}</span>`;
    }
    if(saved < 0){
        return `<span class="savings-badge overpaid">🔴 Overpaid ${formatCurrency(Math.abs(saved))}</span>`;
    }
    return `<span class="savings-badge fair">Fair price</span>`;
}

/* ==========================================================
        LOAD MY RIDES FROM FLASK DATABASE
==========================================================*/
async function loadRidesFromDatabase() {
    try {
        const response = await apiFetch('/api/rides');
        if (!response.ok) {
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
    }
    catch(error) {
        if (isAuthError(error)) return;
        console.error('Error loading rides:', error);
        alert('Unable to load rides from database.');
    }
}

/* ==========================================================
        UPDATE DASHBOARD STATISTICS
==========================================================*/
function updateStatistics(){
    let totalFare = 0;
    let totalSaved = 0;
    const vehicleCount = { auto: 0, cab: 0, bike: 0 };

    rides.forEach(ride => {
        totalFare += Number(ride.fare) || 0;
        // Only rides where you paid less than expected count as savings
        if(Number(ride.saved) > 0){
            totalSaved += Number(ride.saved);
        }
        if (vehicleCount[ride.vehicle] !== undefined) {
            vehicleCount[ride.vehicle]++;
        }
    });

    setText("totalRides", rides.length);
    setText("moneySaved", formatCurrency(totalSaved));
    setText(
        "averageFare",
        rides.length ? formatCurrency(Math.round(totalFare / rides.length)) : "₹0"
    );

    let favourite = "--";
    let max = 0;
    Object.keys(vehicleCount).forEach(vehicle => {
        if(vehicleCount[vehicle] > max){
            max = vehicleCount[vehicle];
            favourite = vehicleLabel[vehicle];
        }
    });
    setText("favoriteVehicle", favourite);
}

/* ==========================================================
            RENDER RIDE CARDS
==========================================================*/
function renderRides(list){
    const ridesGrid = $("ridesGrid");
    const emptyState = $("emptyState");

    ridesGrid.innerHTML = "";

    if(list.length === 0){
        emptyState.style.display = "block";
        setText("resultsCount", "Showing 0 rides");
        return;
    }

    emptyState.style.display = "none";
    setText(
        "resultsCount",
        `Showing ${list.length} Ride${list.length > 1 ? "s" : ""}`
    );

    list.forEach(ride => {
        const card = document.createElement("div");
        card.className = "ride-card";
        card.innerHTML = `
<div class="ride-card-header">
  <div class="vehicle-badge">
    <span class="vehicle-icon ${escHtml(ride.vehicle)}">${emojiOf(ride.vehicle)}</span>
    <span>${escHtml(labelOf(ride.vehicle))}</span>
  </div>
  <div class="ride-date">
    <div>${escHtml(ride.date)}</div>
    <div>${escHtml(ride.time)}</div>
  </div>
</div>

<div class="ride-card-body">
  <div class="route">
    <div class="route-point">
      <div class="route-dot from"></div>
      <div>
        <div class="route-label">PICKUP</div>
        <div class="route-place">${escHtml(ride.from)}</div>
      </div>
    </div>
    <div class="route-line"></div>
    <div class="route-point">
      <div class="route-dot to"></div>
      <div>
        <div class="route-label">DROP</div>
        <div class="route-place">${escHtml(ride.to)}</div>
      </div>
    </div>
  </div>

  <div class="ride-meta">
    <div class="meta-item">
      <div class="meta-label">DISTANCE</div>
      <div class="meta-value">${escHtml(ride.distance)}</div>
    </div>
    <div class="meta-item">
      <div class="meta-label">DURATION</div>
      <div class="meta-value">${escHtml(ride.duration)}</div>
    </div>
  </div>

  <div class="fare-row">
    <div>
      <div class="fare-label">Estimated Fare</div>
      <div class="fare-amount">${formatCurrency(ride.fare)}</div>
    </div>
    <div>
      <div class="fare-label">Quoted Fare</div>
      <div class="fare-amount">${Number(ride.quotedFare) ? formatCurrency(ride.quotedFare) : "--"}</div>
    </div>
  </div>

  <div class="ride-status">${statusBadge(ride.saved)}</div>
</div>

<div class="ride-card-footer">
  <button type="button" class="btn-view" onclick="viewRide(${ride.id})">📋 View Details</button>
  <button type="button" class="btn-delete" onclick="deleteRide(${ride.id})">🗑 Delete</button>
</div>
`;
        ridesGrid.appendChild(card);
    });
}

/* ==========================================================
        SEARCH • FILTER • SORT RIDES
==========================================================*/
function filterRides(){
    const search = $("searchInput").value.toLowerCase().trim();
    const vehicle = $("vehicleFilter").value;
    const sort = $("sortFilter").value;

    let filtered = rides.filter(ride => {
        const matchVehicle = vehicle === "all" || ride.vehicle === vehicle;
        const matchSearch =
            String(ride.from).toLowerCase().includes(search) ||
            String(ride.to).toLowerCase().includes(search) ||
            labelOf(ride.vehicle).toLowerCase().includes(search);
        return matchVehicle && matchSearch;
    });

    // Ride ids always increase, so the id is the reliable "newest" order
    // (saved dates are in the browser's local format and are unreliable to parse).
    switch(sort){
        case "oldest":
            filtered.sort((a, b) => a.id - b.id);
            break;
        case "fare-high":
            filtered.sort((a, b) => Number(b.fare) - Number(a.fare));
            break;
        case "fare-low":
            filtered.sort((a, b) => Number(a.fare) - Number(b.fare));
            break;
        default:
            filtered.sort((a, b) => b.id - a.id);
    }

    renderRides(filtered);
}

/* ==========================================================
        VIEW RIDE DETAILS (popup)
==========================================================*/
function viewRide(id){
    const ride = rides.find(r => r.id === id);
    if(!ride){
        alert("Ride not found.");
        return;
    }

    $("rmIcon").textContent = emojiOf(ride.vehicle);
    setText("rmTitle", labelOf(ride.vehicle));
    setText("rmDate", `${ride.date}  •  ${ride.time}`);
    setText("rmFrom", ride.from);
    setText("rmTo", ride.to);
    setText("rmDistance", ride.distance);
    setText("rmDuration", ride.duration);
    setText("rmFare", formatCurrency(ride.fare));
    setText("rmQuoted", Number(ride.quotedFare) ? formatCurrency(ride.quotedFare) : "--");
    $("rmStatus").innerHTML = statusBadge(ride.saved);

    $("rideModal").hidden = false;
}

function closeRideModal(){
    $("rideModal").hidden = true;
}

/* ==========================================================
        DELETE RIDE
==========================================================*/
async function deleteRide(id){
    if(!confirm("Delete this ride permanently?"))
        return;
    try{
        const response = await apiFetch(
            `/api/rides/${id}`,
            { method: "DELETE" }
        );
        if(response.ok){
            rides = rides.filter(r => r.id !== id);
            updateStatistics();
            filterRides();
        }else{
            alert("Failed to delete ride from database.");
        }
    }catch(error){
        if (isAuthError(error)) return;
        console.error(error);
        alert("Backend connection failed.");
    }
}

/* ==========================================================
        LOGIN PROTECTION + INITIALIZE PAGE
==========================================================*/
function setupEventListeners(){
    $("searchInput").addEventListener("input", filterRides);
    $("vehicleFilter").addEventListener("change", filterRides);
    $("sortFilter").addEventListener("change", filterRides);

    // Popup: close button, click outside, Escape key
    $("rmClose").addEventListener("click", closeRideModal);
    $("rideModal").addEventListener("click", e => {
        if(e.target === $("rideModal")) closeRideModal();
    });
    document.addEventListener("keydown", e => {
        if(e.key === "Escape") closeRideModal();