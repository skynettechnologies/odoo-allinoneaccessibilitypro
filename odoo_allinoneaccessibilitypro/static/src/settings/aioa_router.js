/** @odoo-module **/
/**
 * ---------------------------------------------------------------------------
 * aioa_router.js - the route actions, in the browser
 * ---------------------------------------------------------------------------
 * The PHP / Python versions of the reference code answer these actions on
 * their server (route.php, app.py -> aioa/skynet_widget.py). This module is a
 * data module (no Python code, so it also installs on Odoo Online), so the
 * same actions run in the admin's browser and call the Skynet APIs directly
 * (they allow it: Access-Control-Allow-Origin *). The answers are the same
 * JSON objects the servers send (docs/API.md of the reference code):
 *
 *   fetchWidgetSettings  settings, or {not_registered: true} for a new website (never registers).
 *                        On a paid plan also check-website: plan_expired (true / false)
 *   registerDomain       registers the free widget for a new website (once), with no_required_eu
 *                        and the widget icon defaults (icon type 1, Medium size)
 *   getDashboardLink     {link}: manage_domain from check-website (paid plans and expired paid
 *                        plans), asked for only when the Dashboard or Renew Plan button is clicked
 *   fetchScanDetails     score summary, or {no_scan, in_progress, message}
 *
 * The browser receives the whole check-website answer (it also holds the
 * widget api_key and a second sign-in link). Only manage_domain and alt_count
 * are used; nothing is stored or logged. The page is only open to Odoo
 * Settings administrators (base.group_system).
 */

import {
    AIOA_API_BASE,
    AIOA_CHECK_WEBSITE_API,
    AIOA_HTTP_TIMEOUT,
    AIOA_IS_FREE_WIDGET,
    AIOA_PACKAGE_PRICE,
    AIOA_PACKAGE_TYPE,
    AIOA_PLATFORM,
    AIOA_SCAN_API,
    AIOA_SCAN_LANG,
    AIOA_SCORE_LEVELS,
    DOMAIN_RE,
    normalizeDomain,
} from "./aioa_config";

// An email address the registration accepts (the same cases as PHP's FILTER_VALIDATE_EMAIL)
export const EMAIL_RE =
    /^(?=.{1,254}$)(?=[^@]{1,64}@)[A-Za-z0-9!#$%&'*+/=?^_`{|}~-]+(?:\.[A-Za-z0-9!#$%&'*+/=?^_`{|}~-]+)*@(?:[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?\.)+(?![0-9]+$)[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?$/;

const INVALID_DOMAIN = "A valid domain is required, for example example.com or localhost.";
const UNREACHABLE = "Unable to load widget settings. Please try again.";

/* =======================================================================
 * Actions
 * ===================================================================== */

/** Load the widget settings of a domain; a domain that is not registered yet answers {not_registered: true} */
async function fetchWidgetSettings(req) {
    const url = normalizeDomain(req.url);
    if (!DOMAIN_RE.test(url)) {
        return { error: INVALID_DOMAIN };
    }

    const data = await getSettingsData(url);
    if (data === false) {
        return { error: UNREACHABLE };
    }
    if (data === null) {
        return { not_registered: true };
    }
    return data;
}

/**
 * Register the website on the paid plan (add-user-domain) and wait for the settings. The page calls it at most
 * once per website; widget-settings is checked again first, so a registered website is never
 * registered twice. no_required_eu: '0' EU (ipapi.co in_eu true), '1' not EU (anything else).
 */
async function registerDomain(req) {
    const url = normalizeDomain(req.url);
    if (!DOMAIN_RE.test(url)) {
        return { error: INVALID_DOMAIN };
    }

    let data = await getSettingsData(url);

    // API not reachable: never register a website that may already be registered
    if (data === false) {
        return { error: UNREACHABLE };
    }

    if (data === null) {
        const noRequiredEu = String(req.no_required_eu) === "0" ? "0" : "1";
        const registration = await register(url, req.username || "", req.email || "", noRequiredEu);
        data = await waitForSettings(url);
        // The paid widget token may only be in the add-user-domain answer
        if (data && !extractToken(data)) {
            const issued = extractToken(registration);
            if (issued) {
                data.token = issued;
            }
        }
    }

    // Registered, but the settings did not appear yet: the page waits instead of registering again
    if (data === null) {
        return {
            error: "Your website was registered, but its settings are not ready yet. Please try again in a moment.",
            pending: true,
        };
    }
    return data;
}

/**
 * Dashboard sign-in link of a paid or expired paid plan: "manage_domain" from check-website. Asked
 * for only when the Dashboard or Renew Plan button is clicked, never when the page loads (aioa_page.js, openDashboard).
 */
async function getDashboardLink(req) {
    const url = normalizeDomain(req.url);
    if (!DOMAIN_RE.test(url)) {
        return { error: INVALID_DOMAIN };
    }

    const res = await post(AIOA_CHECK_WEBSITE_API, { domain: url });
    if (res === null) {
        return { error: "Unable to load the dashboard link right now." };
    }

    const link = toStr(res.manage_domain);
    if (!/^https:\/\//i.test(link)) {
        return { error: "No dashboard link was found for " + url + "." };
    }
    return { link };
}

/**
 * Accessibility Score tab: the scan results of a domain, trimmed to what the score card shows,
 * with Alt Text Remediated from check-website's alt_count (asked only when there are scan results)
 */
async function fetchScanDetails(req) {
    const url = normalizeDomain(req.url);
    if (!DOMAIN_RE.test(url)) {
        return { error: "Enter a valid domain, for example example.com or localhost" };
    }

    const res = await post(AIOA_SCAN_API, { lang_code: AIOA_SCAN_LANG, website: window.btoa(url) });
    if (res === null) {
        return { error: "Unable to load the accessibility score right now. Please try again." };
    }

    const data = res.Data;
    const inProgress = toInt(res.status) === 201;
    if (inProgress || isEmpty(data) || typeof data !== "object") {
        return { no_scan: true, in_progress: inProgress, message: toStr(res.msg) };
    }

    // Alt Text Remediated comes from check-website (alt_count)
    const site = await post(AIOA_CHECK_WEBSITE_API, { domain: url });
    return scoreSummary(Array.isArray(data) ? {} : data, isObject(site) ? site.alt_count : null);
}

/* =======================================================================
 * Internal (same steps as the server versions)
 * ===================================================================== */

/** "2026-11-02T09:30:00+0000" (UTC), like PHP's date('Y-m-d\TH:i:sO') */
function startDate() {
    return new Date().toISOString().slice(0, 19) + "+0000";
}

/**
 * Register the website on the paid plan (add-user-domain): admin name or the website, admin email or
 * no-reply@<website>, no_required_eu ('0' EU, '1' not EU) and the widget icon defaults of a
 * new website (aioa_icon_type, aioa_icon_size, aioa_icon_size_mb)
 */
function register(url, name, email, noRequiredEu) {
    name = String(name).trim();
    email = String(email).trim();

    return post(AIOA_API_BASE + "add-user-domain", {
        name: name !== "" ? name : url,
        email: EMAIL_RE.test(email) ? email : "no-reply@" + url.replace(/^www\./, ""),
        company_name: "",
        website: window.btoa(url),
        package_type: AIOA_PACKAGE_TYPE,
        start_date: startDate(),
        end_date: "",
        price: AIOA_PACKAGE_PRICE,
        discount_price: "0",
        platform: AIOA_PLATFORM,
        api_key: "",
        is_trial_period: "",
        is_free_widget: AIOA_IS_FREE_WIDGET,
        no_required_eu: noRequiredEu,
        bill_address: "",
        country: "",
        state: "",
        city: "",
        post_code: "",
        transaction_id: "",
        subscr_id: "",
        payment_source: "",
        // Widget icon defaults for a new website: icon type 1, Medium size on desktop and mobile
        aioa_icon_type: "aioa-icon-type-1",
        aioa_icon_size: "aioa-medium-icon",
        aioa_icon_size_mb: "aioa-medium-icon",
    });
}

/** Settings of a registered domain, null when it is not registered, false when the API could not be reached */
async function getSettingsData(url) {
    const res = await post(AIOA_API_BASE + "widget-settings", { website_url: url });
    if (res === null) {
        return false;
    }
    const data = res.Data;
    if (isEmpty(data) || !isObject(data)) {
        return null;
    }
    return withPlanStatus(url, data);
}

/**
 * Add plan_expired (true / false) to the settings of a paid plan. widget-settings keeps
 * is_free_widget = 0 after a paid plan expires; check-website says plan_status "expired"
 * (status 3). The page then shows the website like the free plan. Only plan_expired is
 * passed on: check-website also holds the dashboard links and the api_key.
 * When check-website can't be reached or has no plan status, the plan stays paid.
 */
async function withPlanStatus(url, data) {
    if (toInt(data.is_free_widget) === 1) {
        return data;
    }
    const res = await post(AIOA_CHECK_WEBSITE_API, { domain: url });
    // An expired and a cancelled paid plan are handled the same way: locked page + "Renew Plan"
    const planStatus = isObject(res) ? toStr(res.plan_status).trim().toLowerCase() : "";
    data.plan_expired =
        isObject(res) &&
        (["expired", "cancelled", "canceled"].includes(planStatus) || toInt(res.status) === 3);
    return data;
}

/** Poll for the settings of a domain that was just registered (3 tries, 1 second apart) */
async function waitForSettings(url, attempts = 3) {
    for (let i = 0; i < attempts; i++) {
        await new Promise((resolve) => window.setTimeout(resolve, 1000));
        const data = await getSettingsData(url);
        if (data) {
            return data;
        }
    }
    return null;
}

/** Score card values from the scanner's "Data", alt text from check-website (see docs/API.md, fetchScanDetails) */
function scoreSummary(data, altCount) {
    // Up to 99, never 100: a scanner score of 100 is shown as 99
    const score = Math.max(0, Math.min(99, phpRound(toFloat(data.success_percentage))));

    let level = AIOA_SCORE_LEVELS[AIOA_SCORE_LEVELS.length - 1];
    for (const candidate of AIOA_SCORE_LEVELS) {
        if (score >= candidate[0]) {
            level = candidate;
            break;
        }
    }

    const groups = isObject(data.acessibility_voilation) ? data.acessibility_voilation : {}; // API spelling
    const checks = asList(groups.voilation_remediated).concat(asList(groups.require_manual_action));

    let fixed = 0;
    let total = 0;
    for (const check of checks) {
        if (!isObject(check)) {
            continue;
        }
        const checkFixed = toInt(check.total_fixed);
        fixed += checkFixed;
        total += checkFixed + toInt(check.total_error);
    }

    // The summary wins when the API sends it
    const summary = data.summary;
    if (isObject(summary) && summary.total_violations != null && summary.total_fixed != null) {
        fixed = toInt(summary.total_fixed);
        total = toInt(summary.total_violations);
    }

    const reportUrl = toStr(data.pdf_report_url);
    const pagesTotal = data.total_pages != null ? data.total_pages : data.total_selected_pages;

    return {
        domain: toStr(data.domain),
        score,
        level: level[1],
        status: level[2],
        violations: ratio(fixed, total),
        alt_text: altText(altCount),
        pages: { scanned: toInt(data.total_scan_pages), total: toInt(pagesTotal) },
        last_scan: toStr(data.last_scan),
        report_url: /^https:\/\//i.test(reportUrl) ? reportUrl : "",
    };
}

/**
 * Alt Text Remediated from check-website's alt_count, the same figure as the dashboard:
 *   fixed  total_decorative_images + total_update_alt_text (alt text remediated)
 *   total  fixed + total_missing_alt_tag (still missing)
 * total_other_images (images that already had alt text) is not counted.
 * No alt_count (check-website failed or sent none): 0 / 0.
 */
function altText(altCount) {
    const count = isObject(altCount) ? altCount : {};
    const images = (key) => Math.max(0, toInt(count[key]));

    const fixed = images("total_decorative_images") + images("total_update_alt_text");
    return ratio(fixed, fixed + images("total_missing_alt_tag"));
}

function ratio(fixed, total) {
    return { fixed, total, percentage: total > 0 ? phpRound((fixed / total) * 100, 2) : 0 };
}

/**
 * POST form fields and decode the JSON answer (also for 4xx answers with a JSON body).
 * null on a network error, a timeout, a redirect or an answer that is not JSON.
 * The body is form encoded (a "simple" CORS request, no preflight) and the browser
 * sends its own User-Agent, which the API firewall requires. No cookies are sent.
 */
async function post(url, fields) {
    const controller = new AbortController();
    const timer = window.setTimeout(() => controller.abort(), AIOA_HTTP_TIMEOUT * 1000);
    try {
        const response = await window.fetch(url, {
            method: "POST",
            headers: { Accept: "application/json" },
            body: new URLSearchParams(fields),
            redirect: "manual",
            credentials: "omit",
            signal: controller.signal,
        });
        const decoded = JSON.parse(await response.text());
        return isObject(decoded) ? decoded : null;
    } catch {
        return null;
    } finally {
        window.clearTimeout(timer);
    }
}

/**
 * Paid widget token from an API answer. Skynet returns it under one of several key names
 * (same list as the Odoo paid module), flat or nested under data / result.
 */
export function extractToken(body) {
    if (!isObject(body)) {
        return "";
    }
    const nested = (key) => (isObject(body[key]) ? body[key] : {});
    const candidate =
        body.token ?? body.widget_token ?? body.aioa_token ?? body.api_key ?? body.api_token ??
        body.access_token ?? body.license_key ?? nested("data").token ?? nested("result").token ?? "";
    return toStr(candidate).trim();
}

/* ---------- Small conversions (API values may be numbers, numeric strings or null) ---------- */

function toFloat(value) {
    if (typeof value === "boolean") {
        return value ? 1 : 0;
    }
    if (typeof value === "number") {
        return Number.isFinite(value) ? value : 0;
    }
    if (typeof value === "string") {
        const match = /^\s*[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?/.exec(value);
        return match ? parseFloat(match[0]) : 0;
    }
    return 0;
}

export function toInt(value) {
    const number = toFloat(value);
    return Number.isFinite(number) ? Math.trunc(number) : 0;
}

function toStr(value) {
    if (value === null || value === undefined || value === false || typeof value === "object") {
        return "";
    }
    return value === true ? "1" : String(value);
}

function isObject(value) {
    return value !== null && typeof value === "object" && !Array.isArray(value);
}

function asList(value) {
    return Array.isArray(value) ? value : [];
}

/** Empty like PHP's empty(): missing, null, false, 0, "", "0", [] or {} */
function isEmpty(value) {
    if (value === null || value === undefined || value === false || value === 0 || value === "" || value === "0") {
        return true;
    }
    return typeof value === "object" && Object.keys(value).length === 0;
}

/** Round half away from zero, like PHP's round() */
function phpRound(value, precision = 0) {
    const factor = Math.pow(10, precision);
    const shifted = Number((Math.abs(value) * factor).toPrecision(15));
    const result = Math.floor(shifted + 0.5) / factor;
    return value < 0 ? -result : result;
}

/* ---------- route(action, data) ---------- */

const ACTIONS = {
    fetchWidgetSettings,
    registerDomain,
    getDashboardLink,
    fetchScanDetails,
};

/** Same contract as the server route: resolves with the JSON answer of the action */
export function route(action, data) {
    if (!Object.hasOwn(ACTIONS, action)) {
        return Promise.resolve({ error: "Unknown action." });
    }
    return ACTIONS[action](data || {});
}
