// ==========================================================
// FAREWISE PHONE OTP LOGIN (Firebase)
// ==========================================================
// Elements
const tabEmail = document.getElementById("tabEmail");
const tabPhone = document.getElementById("tabPhone");
const emailPanel = document.getElementById("emailPanel");
const phonePanel = document.getElementById("phonePanel");
const phoneStep = document.getElementById("phoneStep");
const otpStep = document.getElementById("otpStep");
const phoneInput = document.getElementById("phoneNumber");
const otpInputEl = document.getElementById("otpInput");
const sendOtpBtn = document.getElementById("sendOtpBtn");
const verifyOtpBtn = document.getElementById("verifyOtpBtn");
const otpPhoneLabel = document.getElementById("otpPhoneLabel");
const changeNumber = document.getElementById("changeNumber");
const resendOtp = document.getElementById("resendOtp");
const resendTimer = document.getElementById("resendTimer");

let confirmationResult = null;
let recaptchaVerifier = null;
let countdown = null;
let currentPhone = "";

// ---------- helpers ----------
function showMsg(text, type) {
    loginMessage.style.color =
        type === "success" ? "#16803c" :
        type === "info" ? "#0f3460" : "#d64545";
    loginMessage.textContent = text;
}

// ---------- tab switching ----------
function switchTab(tab) {
    const isPhone = tab === "phone";
    tabPhone.classList.toggle("active", isPhone);
    tabEmail.classList.toggle("active", !isPhone);
    phonePanel.classList.toggle("hidden", !isPhone);
    emailPanel.classList.toggle("hidden", isPhone);
    loginMessage.textContent = "";
}
tabEmail.addEventListener("click", () => switchTab("email"));
tabPhone.addEventListener("click", () => switchTab("phone"));

// Only digits in phone + otp fields
phoneInput.addEventListener("input", () => {
    phoneInput.value = phoneInput.value.replace(/\D/g, "");
});
otpInputEl.addEventListener("input", () => {
    otpInputEl.value = otpInputEl.value.replace(/\D/g, "");
});

// ---------- reCAPTCHA ----------
function resetRecaptcha() {
    if (recaptchaVerifier) {
        try { recaptchaVerifier.clear(); } catch (e) {}
        recaptchaVerifier = null;
    }
    // Recreate the container so Firebase gets a fresh, empty element
    const old = document.getElementById("recaptcha-container");
    if (old) {
        const fresh = document.createElement("div");
        fresh.id = "recaptcha-container";
        old.replaceWith(fresh);
    }
}

function getRecaptcha() {
    if (!recaptchaVerifier) {
        recaptchaVerifier = new firebase.auth.RecaptchaVerifier(
            "recaptcha-container", { size: "invisible" }
        );
    }
    return recaptchaVerifier;
}

// ---------- resend countdown ----------
function startCountdown(seconds = 30) {
    clearInterval(countdown);
    resendOtp.classList.add("hidden");
    resendTimer.classList.remove("hidden");
    let left = seconds;
    resendTimer.textContent = `Resend OTP in ${left}s`;
    countdown = setInterval(() => {
        left--;
        if (left <= 0) {
            clearInterval(countdown);
            resendTimer.classList.add("hidden");
            resendOtp.classList.remove("hidden");
        } else {
            resendTimer.textContent = `Resend OTP in ${left}s`;
        }
    }, 1000);
}

// ---------- send OTP ----------
async function sendOtp() {
    const digits = phoneInput.value.trim();

    if (!/^[6-9]\d{9}$/.test(digits)) {
        showMsg("Enter a valid 10-digit Indian mobile number.", "error");
        phoneInput.focus();
        return;
    }

    currentPhone = "+91" + digits;
    sendOtpBtn.disabled = true;
    showMsg("Sending OTP...", "info");

    try {
        confirmationResult = await auth.signInWithPhoneNumber(
            currentPhone, getRecaptcha()
        );
        phoneStep.classList.add("hidden");
        otpStep.classList.remove("hidden");
        otpPhoneLabel.textContent = "+91 " + digits;
        otpInputEl.value = "";
        otpInputEl.focus();
        showMsg("OTP sent! Check your messages.", "success");
        startCountdown(30);
    } catch (error) {
        console.error("OTP send error:", error);
        resetRecaptcha();
        const messages = {
            "auth/invalid-phone-number": "That phone number looks invalid.",
            "auth/too-many-requests": "Too many attempts. Please try again later.",
            "auth/quota-exceeded": "SMS limit reached. Please try again later."
        };
        showMsg(messages[error.code] || "Couldn't send OTP. Please try again.", "error");
    } finally {
        sendOtpBtn.disabled = false;
    }
}

// ---------- verify OTP ----------
async function verifyOtp() {
    const code = otpInputEl.value.trim();

    if (code.length !== 6) {
        showMsg("Enter the 6-digit OTP.", "error");
        otpInputEl.focus();
        return;
    }
    if (!confirmationResult) {
        showMsg("Please request an OTP first.", "error");
        return;
    }

    verifyOtpBtn.disabled = true;
    showMsg("Verifying...", "info");

    try {
        const result = await confirmationResult.confirm(code);
        const user = result.user;

        sessionStorage.setItem("farewiseLoggedIn", "true");
        sessionStorage.setItem("farewisePhoneLogin", "true");
        sessionStorage.setItem("farewiseUserPhone", user.phoneNumber || currentPhone);
        sessionStorage.setItem("farewiseUserName", "FareWise User");

        showMsg("Login successful!", "success");
        setTimeout(() => { window.location.href = "index.html"; }, 1000);
    } catch (error) {
        console.error("OTP verify error:", error);
        const messages = {
            "auth/invalid-verification-code": "Wrong OTP. Please check and try again.",
            "auth/code-expired": "OTP expired. Please request a new one."
        };
        showMsg(messages[error.code] || "Verification failed. Please try again.", "error");
        verifyOtpBtn.disabled = false;
    }
}

// ---------- events ----------
sendOtpBtn.addEventListener("click", sendOtp);
verifyOtpBtn.addEventListener("click", verifyOtp);

otpInputEl.addEventListener("keydown", (e) => { if (e.key === "Enter") verifyOtp(); });
phoneInput.addEventListener("keydown", (e) => { if (e.key === "Enter") sendOtp(); });

resendOtp.addEventListener("click", (e) => {
    e.preventDefault();
    resetRecaptcha();
    sendOtp();
});

changeNumber.addEventListener("click", (e) => {
    e.preventDefault();
    clearInterval(countdown);
    otpStep.classList.add("hidden");
    phoneStep.classList.remove("hidden");
    loginMessage.textContent = "";
    phoneInput.focus();
});