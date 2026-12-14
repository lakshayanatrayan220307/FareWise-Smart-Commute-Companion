/* ==========================================================
            FAREWISE AUTHENTICATION (Firebase-backed)
========================================================== */

// ==========================================================
// HELPERS
// ==========================================================
function escapeHtml(value) {
    return String(value || "").replace(/[&<>"']/g, function (c) {
        return {
            "&": "&amp;",
            "<": "&lt;",
            ">": "&gt;",
            '"': "&quot;",
            "'": "&#39;"
        }[c];
    });
}

// True only when Firebase has been loaded on this page
function hasFirebase() {
    return typeof auth !== "undefined" && auth;
}

// ==========================================================
// CHECK LOGIN STATUS
// ==========================================================
function isUserLoggedIn() {
    return sessionStorage.getItem("farewiseLoggedIn") === "true";
}

function updateLoginLock() {
    const loginLock = document.getElementById("loginLock");
    const protectedContent = document.getElementById("protectedContent");

    const loggedIn = isUserLoggedIn();

    // Show the login box only when logged out
    if (loginLock) {
        loginLock.hidden = loggedIn;
    }

    // Hide protected content when logged out
    if (protectedContent) {
        protectedContent.hidden = !loggedIn;
    }
}

// ==========================================================
// REQUIRE LOGIN
// ==========================================================
function requireLogin() {
    if (!isUserLoggedIn()) {
        alert("🔐 Please login to use this feature.");
        window.location.href = "login.html";
        return false;
    }
    return true;
}

// ==========================================================
// SESSION HELPERS (keep sessionStorage in sync with Firebase)
// ==========================================================
function saveUserToSession(user) {
    sessionStorage.setItem("farewiseLoggedIn", "true");
    sessionStorage.setItem("farewiseUserId", user.uid);
    sessionStorage.setItem("farewiseUserEmail", user.email || "");
    sessionStorage.setItem("farewiseUserPhone", user.phoneNumber || "");
    sessionStorage.setItem(
        "farewiseUserName",
        user.displayName ||
        (user.email ? user.email.split("@")[0] : "FareWise User")
    );
    sessionStorage.setItem("farewiseUserPicture", user.photoURL || "");
}

function clearUserSession() {
    Object.keys(sessionStorage)
        .filter(function (key) { return key.startsWith("farewise"); })
        .forEach(function (key) { sessionStorage.removeItem(key); });
}

// ==========================================================
// GET USER INFORMATION
// ==========================================================
function getCurrentUser() {
    return {
        name: sessionStorage.getItem("farewiseUserName") || "FareWise User",
        email: sessionStorage.getItem("farewiseUserEmail") || "",
        phone: sessionStorage.getItem("farewiseUserPhone") || "",
        picture: sessionStorage.getItem("farewiseUserPicture") || ""
    };
}

// Stable unique ID of the logged-in account
function getFareWiseUserId() {
    if (hasFirebase() && auth.currentUser) {
        return auth.currentUser.uid;
    }
    return sessionStorage.getItem("farewiseUserId") || "";
}

// ==========================================================
// LOGOUT
// ==========================================================
async function logoutUser() {
    // Clear FareWise login information
    clearUserSession();

    // Sign out of Firebase (wait for it before leaving the page)
    try {
        if (hasFirebase()) {
            await auth.signOut();
        }
    } catch (error) {
        console.error("Sign out error:", error);
    }

    // Go back to home page
    window.location.href = "index.html";
}

// ==========================================================
// NAVBAR PROFILE BUTTON
// ==========================================================
let outsideClickHandler = null;

function removeProfileDropdown() {
    const oldDropdown = document.querySelector(".profile-dropdown");
    if (oldDropdown) {
        oldDropdown.remove();
    }
    if (outsideClickHandler) {
        document.removeEventListener("click", outsideClickHandler);
        outsideClickHandler = null;
    }
}

function updateNavbar() {
    const oldButton = document.querySelector(".login-nav-btn");
    if (!oldButton) {
        return;
    }

    // Replace the button with a clean copy so old click listeners
    // are dropped. This keeps updateNavbar() safe to call many times.
    const loginNavButton = oldButton.cloneNode(false);
    oldButton.replaceWith(loginNavButton);
    removeProfileDropdown();

    // ------------------------------------------------------
    // USER NOT LOGGED IN
    // ------------------------------------------------------
    if (!isUserLoggedIn()) {
        loginNavButton.textContent = "Login";
        loginNavButton.href = "login.html";
        loginNavButton.classList.remove("profile-nav-btn");
        return;
    }

    // ------------------------------------------------------
    // USER IS LOGGED IN
    // ------------------------------------------------------
    const user = getCurrentUser();

    loginNavButton.classList.add("profile-nav-btn");
    loginNavButton.href = "#";
    loginNavButton.innerHTML = "";

    if (user.picture) {
        const profileImage = document.createElement("img");
        profileImage.src = user.picture;
        profileImage.alt = "Profile";
        profileImage.className = "navbar-profile-image";
        loginNavButton.appendChild(profileImage);
    } else {
        const icon = document.createElement("i");
        icon.className = "fa-solid fa-user";
        loginNavButton.appendChild(icon);
    }

    createProfileDropdown(loginNavButton, user);
}

// ==========================================================
// CREATE PROFILE DROPDOWN
// ==========================================================
function createProfileDropdown(profileButton, user) {
    const dropdown = document.createElement("div");
    dropdown.className = "profile-dropdown";

    // Email for email/Google users, phone number for phone users
    const subtitle = user.email || user.phone;

    // ------------------------------------------------------
    // PROFILE HEADER
    // ------------------------------------------------------
    const profileHeader = document.createElement("div");
    profileHeader.className = "profile-header";

    if (user.picture) {
        profileHeader.innerHTML = `
            <img
                src="${escapeHtml(user.picture)}"
                class="dropdown-profile-image"
                alt="Profile Picture"
            >
            <div class="profile-details">
                <h3>${escapeHtml(user.name)}</h3>
                <p>${escapeHtml(subtitle)}</p>
            </div>
        `;
    } else {
        profileHeader.innerHTML = `
            <div class="dropdown-profile-icon">
                <i class="fa-solid fa-user"></i>
            </div>
            <div class="profile-details">
                <h3>${escapeHtml(user.name)}</h3>
                <p>${escapeHtml(subtitle)}</p>
            </div>
        `;
    }

    // ------------------------------------------------------
    // DIVIDER
    // ------------------------------------------------------
    const divider = document.createElement("div");
    divider.className = "profile-divider";

    // ------------------------------------------------------
    // MY PROFILE BUTTON
    // ------------------------------------------------------
    const profileLink = document.createElement("a");
    profileLink.href = "profile.html";
    profileLink.className = "profile-menu-item";
    profileLink.innerHTML = `
        <i class="fa-solid fa-user"></i>
        <span>My Profile</span>
    `;

    // ------------------------------------------------------
    // LOGOUT BUTTON
    // ------------------------------------------------------
    const logoutButton = document.createElement("button");
    logoutButton.className = "profile-menu-item logout-item";
    logoutButton.innerHTML = `
        <i class="fa-solid fa-right-from-bracket"></i>
        <span>Logout</span>
    `;
    logoutButton.addEventListener("click", function () {
        logoutUser();
    });

    // ------------------------------------------------------
    // ADD ELEMENTS
    // ------------------------------------------------------
    dropdown.appendChild(profileHeader);
    dropdown.appendChild(divider);
    dropdown.appendChild(profileLink);
    dropdown.appendChild(logoutButton);

    const nav = document.querySelector("nav");
    if (nav) {
        nav.appendChild(dropdown);
    }

    // ------------------------------------------------------
    // PROFILE BUTTON CLICK
    // ------------------------------------------------------
    profileButton.addEventListener("click", function (event) {
        event.preventDefault();
        event.stopPropagation();
        dropdown.classList.toggle("show");
    });

    // ------------------------------------------------------
    // CLOSE WHEN CLICKING OUTSIDE
    // ------------------------------------------------------
    outsideClickHandler = function (event) {
        if (
            !dropdown.contains(event.target) &&
            !profileButton.contains(event.target)
        ) {
            dropdown.classList.remove("show");
        }
    };
    document.addEventListener("click", outsideClickHandler);
}

// ==========================================================
// START UP
// ==========================================================
document.addEventListener("DOMContentLoaded", function () {
    // First paint using whatever sessionStorage says
    updateNavbar();
    updateLoginLock();

    // Then keep everything in sync with the real Firebase login.
    // If Firebase says "not logged in", stale fake logins are cleared.
    if (hasFirebase()) {
        auth.onAuthStateChanged(function (user) {
            if (user) {
                saveUserToSession(user);
            } else {
                clearUserSession();
            }
            updateNavbar();
            updateLoginLock();
        });
    }
});