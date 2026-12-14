/* ==========================================================
                FAREWISE ESTIMATE PAGE
========================================================== */
const $ = id => document.getElementById(id);

// ---------------------------
// Selected Vehicle
// ---------------------------
let selectedVehicle = "auto";

// ---------------------------
// Fare Rates
// ---------------------------
const fareRates = {
    auto: { base: 40,  perKm: 13, peak: 1.3, night: 1.2, latenight: 1.4, high: 1.2  },
    cab:  { base: 100, perKm: 15, peak: 1.4, night: 1.3, latenight: 1.5, high: 1.25 },
    bike: { base: 15,  perKm: 10, peak: 1.2, night: 1.5, latenight: 1.3, high: 1.15 }
};

// ---------------------------
// Map Variables
// ---------------------------
let map;
let pickupMarker;
let destinationMarker;
let routeLine;
let pickupLat = null;
let pickupLng = null;
let destinationLat = null;
let destinationLng = null;
let distanceKm = 0;
let durationMin = 0;

/* ==========================================================
            VEHICLE SELECTION
========================================================== */
function initializeVehicleCards(){
    const cards = document.querySelectorAll(".vehicle-card");
    cards.forEach(card => {
        card.addEventListener("click", () => {
            cards.forEach(c => c.classList.remove("active"));
            card.classList.add("active");
            const name = card.querySelector("h3").innerText.toLowerCase();
            if(name.includes("auto"))      selectedVehicle = "auto";
            else if(name.includes("cab"))  selectedVehicle = "cab";
            else                           selectedVehicle = "bike";
        });
    });
}

/* ==========================================================
            MAP INITIALIZATION
========================================================== */
function initializeMap(){
    map = L.map("map").setView([13.0827, 80.2707], 12);
    L.tileLayer(
        "https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png",
        { attribution: "© OpenStreetMap" }
    ).addTo(map);

    // The layout can settle after the map is created, so re-measure it
    setTimeout(() => map.invalidateSize(), 300);
    window.addEventListener("load", () => map.invalidateSize());
}

/* ==========================================================
            ROUTE RESET
   (called when a location is edited, so an old route
    can't be used to price a different trip)
========================================================== */
function resetRoute(){
    distanceKm = 0;
    durationMin = 0;
    $("distanceDisplay").textContent = "-- km";
    $("timeDisplay").textContent = "-- mins";
    $("trafficDisplay").textContent = "--";
    if(routeLine){
        map.removeLayer(routeLine);
        routeLine = null;
    }
}

/* ==========================================================
            SEARCH BOXES
========================================================== */
function initializeSearchBoxes(){
    const pickupInput = $("pickup");
    const destinationInput = $("destination");
    const pickupSuggestions = $("pickupSuggestions");
    const destinationSuggestions = $("destinationSuggestions");

    let pickupTimer;
    let destinationTimer;

    pickupInput.addEventListener("input", () => {
        // Typing again means the earlier selection is no longer valid
        pickupLat = null;
        pickupLng = null;
        resetRoute();
        clearTimeout(pickupTimer);
        pickupTimer = setTimeout(() => {
            searchLocation(pickupInput.value, pickupSuggestions, "pickup");
        }, 500);
    });

    destinationInput.addEventListener("input", () => {
        destinationLat = null;
        destinationLng = null;
        resetRoute();
        clearTimeout(destinationTimer);
        destinationTimer = setTimeout(() => {
            searchLocation(destinationInput.value, destinationSuggestions, "destination");
        }, 500);
    });

    // Close the suggestion lists when clicking elsewhere
    document.addEventListener("click", e => {
        if(!pickupInput.parentElement.contains(e.target)){
            pickupSuggestions.style.display = "none";
        }
        if(!destinationInput.parentElement.contains(e.target)){
            destinationSuggestions.style.display = "none";
        }
    });
}

/* ==========================================================
            PHOTON SEARCH
========================================================== */
const searchTokens = { pickup: 0, destination: 0 };

async function searchLocation(query, suggestionBox, type){
    query = query.trim();
    if(query.length < 3){
        suggestionBox.innerHTML = "";
        suggestionBox.style.display = "none";
        return;
    }

    // Ignore answers that arrive after a newer search was started
    const token = ++searchTokens[type];

    try{
        const response = await fetch(
            `https://photon.komoot.io/api/?q=${encodeURIComponent(query)}` +
            `&limit=5&lat=13.0827&lon=80.2707`
        );
        const data = await response.json();
        if(token !== searchTokens[type]) return;
        showSuggestions(data.features || [], suggestionBox, type);
    }
    catch(error){
        console.error("Location search failed:", error);
    }
}

function placeLabel(place){
    const p = place.properties || {};
    return [p.name || p.street, p.city || p.district || p.state]
        .filter(Boolean)
        .join(", ");
}

function showSuggestions(features, suggestionBox, type){
    suggestionBox.innerHTML = "";

    if(features.length === 0){
        suggestionBox.style.display = "none";
        return;
    }

    suggestionBox.style.display = "block";

    features.forEach(place => {
        const label = placeLabel(place);
        if(!label) return;

        const item = document.createElement("div");
        item.className = "suggestion-item";
        item.textContent = label;

        item.addEventListener("click", () => {
            const lat = place.geometry.coordinates[1];
            const lng = place.geometry.coordinates[0];

            if(type === "pickup"){
                $("pickup").value = label;
                pickupLat = lat;
                pickupLng = lng;
                if(pickupMarker) map.removeLayer(pickupMarker);
                pickupMarker = L.marker([lat, lng]).addTo(map);
            }
            else{
                $("destination").value = label;
                destinationLat = lat;
                destinationLng = lng;
                if(destinationMarker) map.removeLayer(destinationMarker);
                destinationMarker = L.marker([lat, lng]).addTo(map);
            }

            resetRoute();
            map.setView([lat, lng], 14);
            suggestionBox.innerHTML = "";
            suggestionBox.style.display = "none";
        });

        suggestionBox.appendChild(item);
    });
}

/* ==========================================================
            OSRM ROUTE CALCULATION
========================================================== */
async function calculateDistance() {
    if (pickupLat === null || destinationLat === null) {
        alert("Please select both Pickup and Destination from the suggestions.");
        return;
    }

    const button = $("calculateDistanceBtn");
    button.disabled = true;
    button.textContent = "Calculating...";

    try {
        const url =
            `https://router.project-osrm.org/route/v1/driving/` +
            `${pickupLng},${pickupLat};${destinationLng},${destinationLat}` +
            `?overview=full&geometries=geojson`;

        const response = await fetch(url);
        const data = await response.json();

        if (data.code !== "Ok") {
            alert("Unable to calculate route.");
            return;
        }

        const route = data.routes[0];

        distanceKm = Number((route.distance / 1000).toFixed(2));
        durationMin = Math.ceil(route.duration / 60);

        $("distanceDisplay").textContent = distanceKm + " km";
        $("timeDisplay").textContent = durationMin + " mins";
        showTrafficLabel();

        if (routeLine) {
            map.removeLayer(routeLine);
        }

        routeLine = L.geoJSON(route.geometry, {
            style: { color: "#0A3D91", weight: 6, opacity: 0.9 }
        }).addTo(map);

        map.fitBounds(routeLine.getBounds(), { padding: [40, 40] });
    }
    catch (error) {
        console.error(error);
        alert("Failed to calculate distance.");
    }
    finally {
        button.disabled = false;
        button.textContent = "📍 Calculate Distance";
    }
}

function showTrafficLabel(){
    const labels = { low: "Low", moderate: "Moderate", high: "High" };
    $("trafficDisplay").textContent = labels[$("traffic").value] || "--";
}

/* ==========================================================
            FAIR FARE ESTIMATION
========================================================== */
async function estimateFare(event) {
    if (event) {
        event.preventDefault();
        event.stopPropagation();
    }

    // Must be logged in
    const user = await requireUser();
    if (!user) {
        $("loginLock").hidden = false;
        window.scrollTo({ top: 0, behavior: "smooth" });
        return;
    }

    if (!distanceKm) {
        alert("Please calculate the distance first.");
        return;
    }

    const traffic = $("traffic").value;
    const timeofday = $("timeofday").value;
    const quoted = parseFloat($("quotedFare").value);

    if (!traffic || !timeofday) {
        alert("Please select Traffic Level and Time of Day.");
        return;
    }

    const rate = fareRates[selectedVehicle];
    let fare = rate.base + (distanceKm * rate.perKm);

    // Time multiplier
    if (timeofday === "peak")      fare *= rate.peak;
    if (timeofday === "night")     fare *= rate.night;
    if (timeofday === "latenight") fare *= rate.latenight;

    // Traffic multiplier
    if (traffic === "moderate") fare *= 1.10;
    if (traffic === "high")     fare *= rate.high;

    const minFare = Math.round(fare * 0.90);
    const maxFare = Math.round(fare * 1.10);

    showTrafficLabel();

    // Show fare
    $("minFare").textContent = "₹" + minFare;
    $("maxFare").textContent = "₹" + maxFare;
    $("priceNote").textContent =
        `Estimated fair fare for a ${distanceKm} km ${selectedVehicle} ride.`;

    // Negotiation tips
    const tips = {
        auto: `Try negotiating between ₹${minFare} and ₹${maxFare}. Avoid paying more than ₹${maxFare}.`,
        cab:  `Offline cabs should stay within ₹${maxFare}. Compare with Ola or Uber before confirming.`,
        bike: `Bike taxis are economical. If quoted above ₹${maxFare}, consider booking through an app.`
    };
    $("negotiationTip").textContent = tips[selectedVehicle];

    // Overcharge analysis
    const card = $("overchargeCard");
    if (!isNaN(quoted) && quoted > 0) {
        card.style.display = "block";
        const status = $("overchargeStatus");
        const detail = $("overchargeDetail");

        if (quoted <= maxFare) {
            status.textContent = "✅ Fair Price";
            status.className = "overcharge-status fair";
            detail.textContent = "The quoted fare is within the expected range.";
        } else {
            const extra = quoted - maxFare;
            const percent = Math.round((extra / maxFare) * 100);
            status.textContent = "🔴 Overpriced";
            status.className = "overcharge-status overpaid";
            detail.textContent =
                `The driver is charging ₹${extra} extra (${percent}% higher than expected).`;
        }
    } else {
        card.style.display = "none";
    }

    // Show results
    $("resultContainer").style.display = "flex";
    $("resultContainer").scrollIntoView({ behavior: "smooth" });

    await saveRide({ maxFare, quoted: isNaN(quoted) ? 0 : quoted });
}

/* ==========================================================
        SAVE RIDE TO FLASK + SQLITE (per logged-in user)
========================================================== */
async function saveRide({ maxFare, quoted }) {
    // Positive = you paid less than the fair maximum (saved),
    // negative = you were asked for more than the fair maximum (overpaid).
    let moneySaved = 0;
    if (quoted > 0) {
        moneySaved = maxFare - quoted;
    }

    const ride = {
        vehicle: selectedVehicle,
        pickup: $("pickup").value,
        destination: $("destination").value,
        distance: distanceKm,
        duration: durationMin,
        estimated_fare: maxFare,
        quoted_fare: quoted,
        money_saved: moneySaved,
        traffic: $("traffic").value,
        time_of_day: $("timeofday").value,
        ride_date: new Date().toLocaleDateString(),
        ride_time: new Date().toLocaleTimeString()
    };

    const button = $("calculateFareBtn");
    button.disabled = true;
    button.textContent = "Saving...";

    try {
        const response = await apiFetch("/api/rides", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(ride)
        });
        const result = await response.json();
        if (!response.ok) {
            throw new Error(result.error || "Server error");
        }
        console.log("Ride saved to database:", result);
    }
    catch (error) {
        if (isAuthError(error)) return;
        console.error("Error saving ride:", error);
        alert("Could not save the ride. Make sure the backend server is running.");
    }
    finally {
        button.disabled = false;
        button.textContent = "✨ Calculate Fair Fare";
    }
}

/* ==========================================================
            START UP
========================================================== */
document.addEventListener("DOMContentLoaded", async () => {
    initializeVehicleCards();
    initializeMap();
    initializeSearchBoxes();

    $("calculateDistanceBtn").addEventListener("click", calculateDistance);
    $("calculateFareBtn").addEventListener("click", estimateFare);
    $("traffic").addEventListener("change", () => {
        if (distanceKm) showTrafficLabel();
    });

    // Login protection: show the lock only when logged out
    const user = await requireUser();
    $("loginLock").hidden = !!user;
});