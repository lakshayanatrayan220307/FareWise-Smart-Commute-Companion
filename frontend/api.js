/* ==========================================================
        FAREWISE API HELPER (attaches the Firebase token)
========================================================== */
const API_BASE = 'https://farewise-backend.onrender.com';

// Firebase restores the logged-in user asynchronously on page load,
// so we wait for it once.
function waitForFirebaseUser() {
    return new Promise(resolve => {
        const unsubscribe = auth.onAuthStateChanged(user => {
            unsubscribe();
            resolve(user);
        });
    });
}

// Returns the signed-in Firebase user, or null.
async function requireUser() {
    const user = await waitForFirebaseUser();
    if (user) {
        sessionStorage.setItem('farewiseLoggedIn', 'true');
    } else {
        sessionStorage.removeItem('farewiseLoggedIn');
    }
    return user;
}

function goToLogin() {
    window.location.href = 'login.html';
}

function isAuthError(error) {
    return error && (
        error.message === 'NOT_SIGNED_IN' ||
        error.message === 'UNAUTHORIZED'
    );
}

// Same as fetch(), but adds the login token to the request.
async function apiFetch(path, options = {}) {
    const user = await waitForFirebaseUser();
    if (!user) {
        sessionStorage.removeItem('farewiseLoggedIn');
        goToLogin();
        throw new Error('NOT_SIGNED_IN');
    }

    const token = await user.getIdToken();   // auto-refreshes when expired
    const headers = Object.assign({}, options.headers, {
        Authorization: 'Bearer ' + token
    });

    const response = await fetch(API_BASE + path, Object.assign({}, options, { headers }));

    if (response.status === 401) {
        sessionStorage.removeItem('farewiseLoggedIn');
        goToLogin();
        throw new Error('UNAUTHORIZED');
    }
    return response;
}