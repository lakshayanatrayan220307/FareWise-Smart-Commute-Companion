/* ==========================================================
                FAREWISE PROFILE PAGE
==========================================================*/
const $ = id => document.getElementById(id);

const VEHICLE_LABEL = {
    auto: "Auto Rickshaw",
    cab: "Cab",
    bike: "Bike Taxi"
};
const PHONE_PATTERN = /^[0-9+()\-\s]{7,20}$/;

let currentUser = null;
let profile = {};
let customPhoto = "";        // uploaded photo (data URL), "" = none
let profileLoaded = false;   // blocks saving if the profile could not be loaded
let toastTimer = null;

/* ==========================================================
                HELPERS
==========================================================*/
function signInMethod(user) {
    const info = user.providerData && user.providerData[0];
    const id = info ? info.providerId : "";
    if (id === "google.com") return "google";
    if (id === "phone") return "phone";
    if (id === "password") return "email";
    return "other";
}

function toast(message, type) {
    const el = $("pfToast");
    el.textContent = message;
    el.className = "pf-toast show " + (type || "success");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.classList.remove("show"), 3800);
}

function formatCurrency(amount) {
    return "₹" + Number(amount || 0).toLocaleString("en-IN");
}

function displayName() {
    return (
        profile.full_name ||
        currentUser.displayName ||
        (currentUser.email ? currentUser.email.split("@")[0] : "") ||
        "FareWise User"
    );
}

function initialsOf(name) {
    const parts = String(name || "").trim().split(/\s+/).filter(Boolean);
    if (parts.length === 0) return "";
    if (parts.length === 1) return parts[0][0].toUpperCase();
    return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}

async function readJson(response) {
    try {
        return await response.json();
    } catch (e) {
        return {};
    }
}

/* ==========================================================
                CONFIRM DIALOG
==========================================================*/
function confirmDialog(options) {
    return new Promise(resolve => {
        const modal = $("pfModal");
        const input = $("pfModalInput");
        const ok = $("pfModalOk");
        const cancel = $("pfModalCancel");
        const wrap = $("pfModalInputWrap");

        $("pfModalTitle").textContent = options.title;
        $("pfModalText").textContent = options.text;
        ok.textContent = options.okLabel || "Confirm";
        ok.className = "pf-btn " + (options.danger ? "pf-btn-danger-solid" : "pf-btn-primary");

        wrap.hidden = !options.requireText;
        input.value = "";
        ok.disabled = !!options.requireText;

        function onInput() {
            ok.disabled = input.value.trim() !== options.requireText;
        }
        function onKey(e) {
            if (e.key === "Escape") finish(false);
        }
        function onBackdrop(e) {
            if (e.target === modal) finish(false);
        }
        function finish(result) {
            modal.hidden = true;
            input.removeEventListener("input", onInput);
            document.removeEventListener("keydown", onKey);
            modal.removeEventListener("click", onBackdrop);
            ok.onclick = null;
            cancel.onclick = null;
            resolve(result);
        }

        input.addEventListener("input", onInput);
        document.addEventListener("keydown", onKey);
        modal.addEventListener("click", onBackdrop);
        ok.onclick = () => finish(true);
        cancel.onclick = () => finish(false);

        modal.hidden = false;
        (options.requireText ? input : ok).focus();
    });
}

/* ==========================================================
                RENDERING
==========================================================*/
function renderAvatar() {
    const img = $("pfAvatarImg");
    const fallback = $("pfAvatarFallback");
    const src = customPhoto || currentUser.photoURL || "";

    if (src) {
        img.onerror = () => {
            img.hidden = true;
            fallback.hidden = false;
        };
        img.src = src;
        img.hidden = false;
        fallback.hidden = true;
    } else {
        img.hidden = true;
        img.removeAttribute("src");
        fallback.hidden = false;
        fallback.textContent = initialsOf(displayName()) || "👤";
    }

    $("pfRemovePhotoBtn").hidden = !customPhoto;
}

function renderHeader() {
    const method = signInMethod(currentUser);

    $("pfDisplayName").textContent = displayName();
    $("pfDisplayContact").textContent =
        currentUser.email || currentUser.phoneNumber || "";

    const labels = {
        email: "✉️ Email sign-in",
        google: "🔵 Google sign-in",
        phone: "📱 Phone sign-in",
        other: "Signed in"
    };
    $("pfMethodBadge").textContent = labels[method];

    const created = currentUser.metadata && currentUser.metadata.creationTime;
    if (created) {
        const date = new Date(created);
        $("pfSinceBadge").textContent =
            "Member since " +
            date.toLocaleString("default", { month: "long", year: "numeric" });
    } else {
        $("pfSinceBadge").hidden = true;
    }

    renderAvatar();
}

function fillForm() {
    const method = signInMethod(currentUser);

    $("pfName").value = profile.full_name || currentUser.displayName || "";
    $("pfGender").value = profile.gender || "";
    $("pfHome").value = profile.home_address || "";
    $("pfEmName").value = profile.emergency_name || "";
    $("pfEmPhone").value = profile.emergency_phone || "";
    $("pfEmRelation").value = profile.emergency_relation || "";

    // Email (always read-only)
    if (currentUser.email) {
        $("pfEmail").value = currentUser.email;
        $("pfEmailHint").textContent = "This is your sign-in email and can't be changed here.";
    } else {
        $("pfEmail").value = "";
        $("pfEmail").placeholder = "Not available";
        $("pfEmailHint").textContent = "You signed in with your phone number.";
    }

    // Phone (read-only for phone sign-in users)
    if (method === "phone") {
        $("pfPhone").value = currentUser.phoneNumber || "";
        $("pfPhone").readOnly = true;
        $("pfPhoneOptional").hidden = true;
        $("pfPhoneHint").textContent = "This is your verified sign-in number and can't be changed here.";
    } else {
        $("pfPhone").value = profile.phone || "";
        $("pfPhone").readOnly = false;
    }

    // Password section: only for email/password accounts
    if (method !== "email") {
        const name = method === "google" ? "Google" : "your phone number";
        $("pfPasswordDesc").textContent =
            "You sign in with " + name + ", so there is no password to change.";
        $("pfPwToggleBtn").hidden = true;
    }
}

/* ==========================================================
                LOAD DATA
==========================================================*/
async function loadProfile() {
    try {
        const response = await apiFetch("/api/profile");
        if (!response.ok) throw new Error("Server error " + response.status);
        profile = await response.json();
        customPhoto = profile.photo || "";
        profileLoaded = true;
        applyProfileToSession(profile);   // keeps the navbar avatar in sync
    } catch (error) {
        if (isAuthError(error)) return;
        console.error("Profile load error:", error);
        profile = {};
        profileLoaded = false;
        toast("Couldn't load your saved details. Refresh the page to try again.", "error");
    }
}

async function loadStats() {
    try {
        const response = await apiFetch("/api/rides");
        if (!response.ok) throw new Error("Server error " + response.status);
        const rides = await response.json();

        let spent = 0;
        let saved = 0;
        const count = { auto: 0, cab: 0, bike: 0 };

        rides.forEach(ride => {
            spent += Number(ride.estimated_fare) || 0;
            if (Number(ride.money_saved) > 0) saved += Number(ride.money_saved);
            if (count[ride.vehicle] !== undefined) count[ride.vehicle]++;
        });

        let favourite = "--";
        let top = 0;
        Object.keys(count).forEach(vehicle => {
            if (count[vehicle] > top) {
                top = count[vehicle];
                favourite = VEHICLE_LABEL[vehicle];
            }
        });

        $("pfStatRides").textContent = rides.length;
        $("pfStatSpent").textContent = formatCurrency(spent);
        $("pfStatSaved").textContent = formatCurrency(saved);
        $("pfStatVehicle").textContent = favourite;
    } catch (error) {
        if (isAuthError(error)) return;
        console.error("Stats load error:", error);
    }
}

/* ==========================================================
                SAVE PROFILE DETAILS
==========================================================*/
function setFormMessage(text, ok) {
    const el = $("pfFormMsg");
    el.textContent = text;
    el.className = "pf-form-msg" + (ok ? " ok" : "");
}

async function saveProfile(event) {
    event.preventDefault();
    setFormMessage("", false);

    if (!profileLoaded) {
        setFormMessage("Your saved details didn't load. Refresh the page before saving.", false);
        return;
    }

    const method = signInMethod(currentUser);
    const body = {
        full_name: $("pfName").value.trim(),
        gender: $("pfGender").value,
        home_address: $("pfHome").value.trim(),
        emergency_name: $("pfEmName").value.trim(),
        emergency_phone: $("pfEmPhone").value.trim(),
        emergency_relation: $("pfEmRelation").value.trim()
    };
    if (method !== "phone") {
        body.phone = $("pfPhone").value.trim();
    }

    if (!body.full_name) {
        setFormMessage("Please enter your full name.", false);
        $("pfName").focus();
        return;
    }
    if (body.phone && !PHONE_PATTERN.test(body.phone)) {
        setFormMessage("Please enter a valid phone number.", false);
        $("pfPhone").focus();
        return;
    }
    if (body.emergency_phone && !PHONE_PATTERN.test(body.emergency_phone)) {
        setFormMessage("Please enter a valid emergency contact number.", false);
        $("pfEmPhone").focus();
        return;
    }

    const button = $("pfSaveBtn");
    button.disabled = true;

    try {
        const response = await apiFetch("/api/profile", {
            method: "PUT",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(body)
        });
        const data = await readJson(response);
        if (!response.ok) throw new Error(data.error || "Could not save your profile.");

        profile = data;

        // Keep the Firebase display name in step with the profile name
        if (body.full_name !== currentUser.displayName) {
            try {
                await currentUser.updateProfile({ displayName: body.full_name });
            } catch (e) {
                console.warn("Could not update display name:", e);
            }
        }

        applyProfileToSession(profile);
        renderHeader();
        toast("Profile saved.", "success");
    } catch (error) {
        if (isAuthError(error)) return;
        console.error("Save error:", error);
        setFormMessage(error.message || "Could not save your profile.", false);
    } finally {
        button.disabled = false;
    }
}

/* ==========================================================
                PROFILE PHOTO
==========================================================*/
function resizeImage(file, size) {
    return new Promise((resolve, reject) => {
        const url = URL.createObjectURL(file);
        const img = new Image();

        img.onload = () => {
            URL.revokeObjectURL(url);
            // Center-crop to a square, then scale down
            const side = Math.min(img.width, img.height);
            const sx = (img.width - side) / 2;
            const sy = (img.height - side) / 2;

            const canvas = document.createElement("canvas");
            canvas.width = size;
            canvas.height = size;
            const ctx = canvas.getContext("2d");
            ctx.fillStyle = "#ffffff";   // JPEG has no transparency
            ctx.fillRect(0, 0, size, size);
            ctx.drawImage(img, sx, sy, side, side, 0, 0, size, size);

            resolve(canvas.toDataURL("image/jpeg", 0.85));
        };
        img.onerror = () => {
            URL.revokeObjectURL(url);
            reject(new Error("Unreadable image"));
        };
        img.src = url;
    });
}

async function sendPhoto(dataUrl) {
    if (!profileLoaded) {
        toast("Your profile didn't load. Refresh the page and try again.", "error");
        return false;
    }
    try {
        const response = await apiFetch("/api/profile", {
            method: "PUT",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ photo: dataUrl })
        });
        const data = await readJson(response);
        if (!response.ok) throw new Error(data.error || "Could not save the photo.");

        profile = data;
        customPhoto = data.photo || "";
        applyProfileToSession(profile);
        renderAvatar();
        return true;
    } catch (error) {
        if (isAuthError(error)) return false;
        console.error("Photo save error:", error);
        toast(error.message || "Could not save the photo.", "error");
        return false;
    }
}

async function onPhotoChosen(event) {
    const file = event.target.files[0];
    event.target.value = "";   // lets the same file be chosen again later
    if (!file) return;

    if (!file.type.startsWith("image/")) {
        toast("Please choose an image file.", "error");
        return;
    }
    if (file.size > 10 * 1024 * 1024) {
        toast("That image is too large. Please choose one under 10 MB.", "error");
        return;
    }

    let dataUrl;
    try {
        dataUrl = await resizeImage(file, 256);
    } catch (error) {
        toast("Couldn't read that image. Try a JPG or PNG.", "error");
        return;
    }

    if (await sendPhoto(dataUrl)) {
        toast("Profile photo updated.", "success");
    }
}

async function removePhoto() {
    const ok = await confirmDialog({
        title: "Remove profile photo?",
        text: "Your uploaded photo will be removed.",
        okLabel: "Remove photo",
        danger: true
    });
    if (!ok) return;

    if (await sendPhoto("")) {
        toast("Profile photo removed.", "success");
    }
}

/* ==========================================================
                CHANGE PASSWORD (email accounts)
==========================================================*/
function setPwMessage(text, ok) {
    const el = $("pwMsg");
    el.textContent = text;
    el.className = "pf-form-msg" + (ok ? " ok" : "");
}

function closePasswordForm() {
    $("pfPwForm").hidden = true;
    $("pfPwForm").reset();
    setPwMessage("", false);
}

async function changePassword(event) {
    event.preventDefault();
    setPwMessage("", false);

    const current = $("pwCurrent").value;
    const next = $("pwNew").value;
    const again = $("pwConfirm").value;

    if (!current) { setPwMessage("Enter your current password.", false); return; }
    if (next.length < 6) { setPwMessage("New password must be at least 6 characters.", false); return; }
    if (next !== again) { setPwMessage("The new passwords don't match.", false); return; }
    if (next === current) { setPwMessage("Choose a password different from the current one.", false); return; }

    const button = $("pwSubmitBtn");
    button.disabled = true;

    try {
        const credential = firebase.auth.EmailAuthProvider.credential(
            currentUser.email, current
        );
        await currentUser.reauthenticateWithCredential(credential);
        await currentUser.updatePassword(next);

        closePasswordForm();
        toast("Password updated.", "success");
    } catch (error) {
        console.error("Password change error:", error);
        const messages = {
            "auth/wrong-password": "Your current password is incorrect.",
            "auth/invalid-credential": "Your current password is incorrect.",
            "auth/weak-password": "That password is too weak.",
            "auth/too-many-requests": "Too many attempts. Please try again later.",
            "auth/requires-recent-login": "Please log out, log in again and retry."
        };
        setPwMessage(messages[error.code] || "Could not update the password.", false);
    } finally {
        button.disabled = false;
    }
}

/* ==========================================================
                CLEAR HISTORY / DELETE ACCOUNT
==========================================================*/
async function clearHistory() {
    const ok = await confirmDialog({
        title: "Clear ride history?",
        text: "All your saved rides will be deleted. Your account and profile stay.",
        okLabel: "Clear history",
        danger: true
    });
    if (!ok) return;

    try {
        const response = await apiFetch("/api/rides", { method: "DELETE" });
        if (!response.ok) throw new Error("Server error " + response.status);
        await loadStats();
        toast("Ride history cleared.", "success");
    } catch (error) {
        if (isAuthError(error)) return;
        console.error("Clear history error:", error);
        toast("Couldn't clear your ride history.", "error");
    }
}

async function deleteAccount() {
    const ok = await confirmDialog({
        title: "Delete your account?",
        text: "This permanently deletes your account, profile, photo and all your rides. This can't be undone.",
        okLabel: "Delete account",
        danger: true,
        requireText: "DELETE"
    });
    if (!ok) return;

    const button = $("pfDeleteBtn");
    button.disabled = true;
    const uid = currentUser.uid;

    try {
        // Grab a token first: once the account is gone we can't ask for one.
        const token = await currentUser.getIdToken();

        // Delete the login first. If Firebase wants a recent login this
        // throws, and nothing has been removed yet.
        await currentUser.delete();

        // Then remove the data stored on our server.
        try {
            const response = await fetch(API_BASE + "/api/profile", {
                method: "DELETE",
                headers: { Authorization: "Bearer " + token }
            });
            if (!response.ok) console.error("Server data delete failed:", response.status);
        } catch (e) {
            console.error("Server data delete failed:", e);
        }

        // Clean up this browser
        localStorage.removeItem("farewiseProfile_" + uid);
        localStorage.removeItem("fareBudget_" + uid);
        clearUserSession();

        window.location.href = "index.html";
    } catch (error) {
        console.error("Delete account error:", error);
        if (error.code === "auth/requires-recent-login") {
            toast("For your security, log out, log in again, then delete your account.", "error");
        } else {
            toast("Couldn't delete your account. Please try again.", "error");
        }
        button.disabled = false;
    }
}

/* ==========================================================
                START UP
==========================================================*/
function wireEvents() {
    const pickFile = () => $("pfPhotoInput").click();
    $("pfCameraBtn").addEventListener("click", pickFile);
    $("pfUploadBtn").addEventListener("click", pickFile);
    $("pfPhotoInput").addEventListener("change", onPhotoChosen);
    $("pfRemovePhotoBtn").addEventListener("click", removePhoto);

    $("pfForm").addEventListener("submit", saveProfile);

    $("pfPwToggleBtn").addEventListener("click", () => {
        $("pfPwForm").hidden = !$("pfPwForm").hidden;
        if (!$("pfPwForm").hidden) $("pwCurrent").focus();
    });
    $("pwCancelBtn").addEventListener("click", closePasswordForm);
    $("pfPwForm").addEventListener("submit", changePassword);

    $("pfLogoutBtn").addEventListener("click", () => logoutUser());
    $("pfClearBtn").addEventListener("click", clearHistory);
    $("pfDeleteBtn").addEventListener("click", deleteAccount);
}

document.addEventListener("DOMContentLoaded", async () => {
    const loginLock = $("loginLock");
    const protectedContent = $("protectedContent");

    const user = await requireUser();

    if (!user) {
        loginLock.hidden = false;
        protectedContent.hidden = true;
        return;
    }

    currentUser = user;
    loginLock.hidden = true;
    protectedContent.hidden = false;

    wireEvents();
    renderHeader();   // show what we already know straight away
    fillForm();

    await loadProfile();
    renderHeader();
    fillForm();
    $("pfLoading").hidden = true;

    loadStats();
});