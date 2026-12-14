// ==========================================================
// FAREWISE LOGIN JS (Firebase: Email/Password + Google)
// ==========================================================
const GOOGLE_CLIENT_ID =
    "291070063906-jhebm55mvb5vquuc99hjlps8ifurc4nh.apps.googleusercontent.com";

const loginForm = document.getElementById("loginForm");
const emailInput = document.getElementById("email");
const passwordInput = document.getElementById("password");
const togglePassword = document.getElementById("togglePassword");
const loginMessage = document.getElementById("loginMessage");
const rememberMe = document.getElementById("rememberMe");
const forgotPassword = document.getElementById("forgotPassword");
const loginSubmitBtn = document.getElementById("loginSubmitBtn");
const loginBtnText = document.getElementById("loginBtnText");
const modeText = document.getElementById("modeText");
const modeToggle = document.getElementById("modeToggle");

let isSignUp = false;

// ---------- helpers ----------
function showMsg(text, type) {
    loginMessage.style.color =
        type === "success" ? "#16803c" :
        type === "info" ? "#0f3460" : "#d64545";
    loginMessage.textContent = text;
}

function friendlyError(error) {
    const messages = {
        "auth/invalid-credential": "Incorrect email or password.",
        "auth/wrong-password": "Incorrect email or password.",
        "auth/user-not-found": "No account found with this email. Try creating one.",
        "auth/email-already-in-use": "This email already has an account. Try logging in.",
        "auth/weak-password": "Password must be at least 6 characters.",
        "auth/invalid-email": "Please enter a valid email address.",
        "auth/too-many-requests": "Too many attempts. Please try again later.",
        "auth/network-request-failed": "Network error. Check your internet connection.",
        "auth/unauthorized-domain": "This domain isn't authorized in Firebase.",
        "auth/operation-not-allowed": "This sign-in method isn't enabled in Firebase.",
        "auth/invalid-credential-audience": "Google client ID isn't whitelisted in Firebase."
    };
    return messages[error.code] || `Something went wrong (${error.code || "unknown"}).`;
}

function finishLogin(user, method) {
    const userEmail = (user.email || "").toLowerCase();

    sessionStorage.setItem("farewiseLoggedIn", "true");
    sessionStorage.setItem("farewiseLoginMethod", method);
    sessionStorage.setItem("farewiseUserId", user.uid);
    sessionStorage.setItem("farewiseUserEmail", userEmail);
    sessionStorage.setItem(
        "farewiseUserName",
        user.displayName || (userEmail ? userEmail.split("@")[0] : "FareWise User")
    );
    sessionStorage.setItem("farewiseUserPicture", user.photoURL || "");
    if (method === "google") {
        sessionStorage.setItem("farewiseGoogleLogin", "true");
    }
    setTimeout(() => { window.location.href = "index.html"; }, 1000);
}

// ---------- show / hide password ----------
if (togglePassword && passwordInput) {
    togglePassword.addEventListener("click", function () {
        const hidden = passwordInput.type === "password";
        passwordInput.type = hidden ? "text" : "password";
        togglePassword.innerHTML = hidden
            ? '<i class="fa-solid fa-eye-slash"></i>'
            : '<i class="fa-solid fa-eye"></i>';
        togglePassword.setAttribute("aria-label", hidden ? "Hide password" : "Show password");
    });
}

// ---------- login <-> sign up toggle ----------
modeToggle.addEventListener("click", (e) => {
    e.preventDefault();
    isSignUp = !isSignUp;
    loginBtnText.textContent = isSignUp ? "Create Account" : "Login";
    modeText.textContent = isSignUp ? "Already have an account?" : "New to FareWise?";
    modeToggle.textContent = isSignUp ? "Login" : "Create account";
    passwordInput.autocomplete = isSignUp ? "new-password" : "current-password";
    loginMessage.textContent = "";
});

// ---------- email + password ----------
loginForm.addEventListener("submit", async (event) => {
    event.preventDefault();

    const email = emailInput.value.trim();
    const password = passwordInput.value.trim();
    loginMessage.textContent = "";

    if (email === "") {
        showMsg("Please enter your email address.", "error");
        emailInput.focus();
        return;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
        showMsg("Please enter a valid email address.", "error");
        emailInput.focus();
        return;
    }
    if (password === "") {
        showMsg("Please enter your password.", "error");
        passwordInput.focus();
        return;
    }
    if (password.length < 6) {
        showMsg("Password must contain at least 6 characters.", "error");
        passwordInput.focus();
        return;
    }

    loginSubmitBtn.disabled = true;
    showMsg(isSignUp ? "Creating your account..." : "Signing in...", "info");

    try {
        await auth.setPersistence(
            rememberMe.checked
                ? firebase.auth.Auth.Persistence.LOCAL
                : firebase.auth.Auth.Persistence.SESSION
        );

        const cred = isSignUp
            ? await auth.createUserWithEmailAndPassword(email, password)
            : await auth.signInWithEmailAndPassword(email, password);

        if (rememberMe.checked) {
            localStorage.setItem("farewiseRememberEmail", email);
        } else {
            localStorage.removeItem("farewiseRememberEmail");
        }

        showMsg(isSignUp ? "Account created! Welcome to FareWise." : "Login successful!", "success");
        finishLogin(cred.user, "email");
    } catch (error) {
        console.error("Email auth error:", error);
        showMsg(friendlyError(error), "error");
        loginSubmitBtn.disabled = false;
    }
});

// ---------- load remembered email ----------
const savedEmail = localStorage.getItem("farewiseRememberEmail");
if (savedEmail) {
    emailInput.value = savedEmail;
    rememberMe.checked = true;
}

// ---------- forgot password (real reset email) ----------
forgotPassword.addEventListener("click", async (event) => {
    event.preventDefault();
    const email = emailInput.value.trim();

    if (email === "") {
        showMsg("Enter your email address first.", "error");
        emailInput.focus();
        return;
    }

    try {
        await auth.sendPasswordResetEmail(email);
        showMsg("Password reset link sent. Check your inbox (and spam folder).", "success");
    } catch (error) {
        console.error("Reset error:", error);
        showMsg(friendlyError(error), "error");
    }
});

// ==========================================================
// GOOGLE SIGN-IN (Google button -> Firebase credential)
// ==========================================================
async function handleGoogleCredential(response) {
    if (!response || !response.credential) {
        showMsg("Google sign-in failed. Please try again.", "error");
        return;
    }

    showMsg("Signing you in...", "info");

    try {
        await auth.setPersistence(firebase.auth.Auth.Persistence.LOCAL);

        const credential =
            firebase.auth.GoogleAuthProvider.credential(response.credential);
        const result = await auth.signInWithCredential(credential);

        showMsg("Google sign-in successful!", "success");
        finishLogin(result.user, "google");
    } catch (error) {
        console.error("Google auth error:", error);
        showMsg(friendlyError(error), "error");
    }
}

function initGoogleButton() {
    // The Google script loads asynchronously, so wait for it
    if (!window.google || !google.accounts || !google.accounts.id) {
        setTimeout(initGoogleButton, 300);
        return;
    }

    const container = document.getElementById("googleBtnContainer");
    if (!container) return;

    google.accounts.id.initialize({
        client_id: GOOGLE_CLIENT_ID,
        callback: handleGoogleCredential,
        auto_select: false,
        cancel_on_tap_outside: true
    });

    // The button width must be in pixels (max 400)
    const width = Math.min(Math.max(container.offsetWidth || 340, 200), 400);

    google.accounts.id.renderButton(container, {
        type: "standard",
        theme: "outline",
        size: "large",
        text: "continue_with",
        shape: "rectangular",
        logo_alignment: "left",
        width: width
    });
}

initGoogleButton();