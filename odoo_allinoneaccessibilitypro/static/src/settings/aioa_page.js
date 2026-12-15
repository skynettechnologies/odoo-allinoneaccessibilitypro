/** @odoo-module **/
/**
 * ---------------------------------------------------------------------------
 * aioa_page.js - behavior of the settings page
 * ---------------------------------------------------------------------------
 * The browser scripts of the reference code (core.js, ui.js, tabs.js,
 * plan.js, paid-features.js, score.js, settings-form.js, save.js,
 * dashboard.js, app.js) as one class that works on the page rendered by the
 * Owl template (aioa_settings_action.xml). Every lookup is scoped to that
 * root element, so nothing else in Odoo is touched.
 *
 * Differences from the reference, for Odoo:
 *   - the route actions run in the browser (aioa_router.js), Odoo has no
 *     server code in this data module;
 *   - notifications use Odoo's notification service instead of own toasts;
 *   - the light / dark theme follows Odoo (no toggle on the page);
 *   - the website comes from Odoo (website domains), with a picker when
 *     several websites have their own domain;
 *   - paid module: new websites are registered on the paid plan, the widget token
 *     Skynet issues is kept in ir.config_parameter (syncToken) and sent with every save
 *     (widget_token), and the website template appends it to the widget script URL;
 *   - after the settings load, no_required_eu is copied to
 *     ir.config_parameter, so the website template loads the EU or the
 *     non-EU widget script.
 *
 *   const page = new AioaSettingsPage(rootEl, { domain, admin, orm, notification });
 *   page.start();      wire the page and load the settings
 *   page.destroy();    when the client action is closed
 */

import {
    AIOA_DEFAULT_COLOR,
    AIOA_GEO_API,
    AIOA_UPDATE_API,
    AIOA_RENEW_URL,
    AIOA_UPGRADE_URL,
    DOMAIN_RE,
    ICP_NO_REQUIRED_EU,
    ICP_TOKEN,
    ICP_WIDGET_QUERY,
    buildWidgetQuery,
    iconUrl,
    normalizeDomain,
} from "./aioa_config";
import { EMAIL_RE, extractToken, route } from "./aioa_router";

const STORAGE_TAB = "aioa-tab-picked"; // tab the admin last picked
const STORAGE_REGISTERED = "aioa-registered:"; // + website: when it was sent for registration
const REGISTER_AGAIN_AFTER = 10 * 60 * 1000; // ms: no second registration of a website before this
const GEO_TIMEOUT = 8000; // ms to wait for ipapi.co
const OFFSET_MAX = 500; // exact position: 0 - 500 px
const SIZE_MIN = 24; // exact icon size: 24 - 150 px
const SIZE_MAX = 150;
const LINK_NAMES = {
    statement_link: "Accessibility statement link",
    report_problem_link: "Report a problem link",
};

const TAB_ORDER = {
    paid: ["score", "paid", "appearance"],
    free: ["appearance", "paid", "score"],
};
const VIEWS = ["aioa-load", "aioa-error-block", "aioa-settings-block"];
const SCORE_VIEWS = ["score-loading", "score-error", "score-empty", "score-card"];
const SCORE_LEVELS = ["compliant", "semi", "not"];
const LINKS = ["statement_link", "report_problem_link"];
const SWITCHES = ["widget_leave_page", "is_sound_disabled"];

/**
 * Texts of an expired paid plan on the upgrade banner and the lock cards [selector, html].
 * The free plan texts come from the markup and are kept in data-free-text.
 * An expired plan also shows "Renew Plan" ([data-renew]) instead of the trial links ([data-upgrade-link]).
 */
const EXPIRED_TEXTS = [
    ["#free_plan_upgrade_block .aioa-upgrade-tag", '<i aria-hidden="true"></i>Paid plan expired'],
    ["#upgrade-title", "Your paid plan has expired"],
    [
        "#free_plan_upgrade_block .aioa-upgrade-intro > p:not(.aioa-upgrade-tag)",
        "Renew your plan to unlock <strong>100+ Premium Accessibility Features</strong> again. Paid Features and Accessibility Score are locked until then.",
    ],
    ["#free_plan_upgrade_block .aioa-upgrade-cta small", "Renew from your Odoo account"],
    [".aioa-lock-text", "Your paid plan has expired. Renew it to view all 100+ features again."],
];

// Used until the settings of a registered website are loaded
const DEFAULTS = {
    widget_position: "bottom_right",
    widget_color_code: "#" + AIOA_DEFAULT_COLOR,
    widget_icon_type: "aioa-icon-type-1",
    widget_icon_size: "aioa-default-icon",
    widget_size: 0,
};

/* =========================================================================
 * Small helpers (core.js)
 * ======================================================================= */

/** "#abc" / "aabbcc" -> "AABBCC", or null when the value is not a hex color */
function parseHex(value) {
    let hex = String(value || "").trim().replace(/^#/, "");
    if (/^[0-9a-f]{3}$/i.test(hex)) {
        hex = hex
            .split("")
            .map((c) => c + c)
            .join("");
    }
    return /^[0-9a-f]{6}$/i.test(hex) ? hex.toUpperCase() : null;
}

/** Saved position -> grid value ("middel_left" in older saves -> "middle_left") */
function positionValue(value) {
    return String(value || "").replace(/^middel_/, "middle_");
}

/**
 * Side of one axis an exact offset was saved on: true for the first side (right / bottom),
 * false for the second (left / top). The API keeps a saved 0 as 0 and stores the side that
 * was not chosen as null, so "To the left, 0 px" is told apart from nothing saved:
 * a value above 0 wins first (the first side when both have one), then a side saved as 0.
 * Nothing saved: the first side.
 */
function firstSide(first, second) {
    const a = wholeNumber(first, null);
    const b = wholeNumber(second, null);
    if (a > 0) {
        return true;
    }
    if (b > 0) {
        return false;
    }
    if (a === 0) {
        return true;
    }
    return b !== 0;
}

/** Whole number from a field or API value ("40", 40.7, "0.500" -> 40, 40, 0); fallback when empty or not a number */
function wholeNumber(value, fallback) {
    if (value === null || value === undefined || String(value).trim() === "") {
        return fallback;
    }
    const number = Math.trunc(Number(value));
    return Number.isFinite(number) ? number : fallback;
}

const isSet = (value) => value !== null && value !== undefined && value !== "";
const isOn = (value) => Number(value) === 1;
const num = (value) => wholeNumber(value, 0);

/** localStorage that never throws */
const storage = {
    get(key) {
        try {
            return window.localStorage.getItem(key) || "";
        } catch {
            return "";
        }
    },
    set(key, value) {
        try {
            window.localStorage.setItem(key, value);
        } catch {
            /* storage blocked */
        }
    },
    remove(key) {
        try {
            window.localStorage.removeItem(key);
        } catch {
            /* storage blocked */
        }
    },
};

/**
 * POST form fields straight to a URL (saving: widget-setting-update-platform).
 * null / undefined values are sent as empty strings. Rejects on a non-2xx answer.
 */
async function postForm(url, data) {
    const body = new URLSearchParams();
    for (const [key, value] of Object.entries(data)) {
        body.append(key, value === null || value === undefined ? "" : value);
    }
    const res = await window.fetch(url, { method: "POST", body, credentials: "omit" });
    const text = await res.text();
    if (!res.ok) {
        throw new Error("Request failed (" + res.status + ")");
    }
    try {
        return JSON.parse(text);
    } catch {
        return text;
    }
}

export class AioaSettingsPage {
    /**
     * @param {HTMLElement} root   the .o_aioa_settings element of the client action
     * @param {Object} options
     * @param {string} options.domain        website to load (any format, normalized here)
     * @param {string} [options.primaryDomain] main website: its EU flag is also the fallback
     *                                       for hosts without a flag of their own
     * @param {{name: string, email: string}} options.admin   signed-in Odoo user
     * @param {Object} options.orm           Odoo ORM plugin
     * @param {Object} options.notification  Odoo notification plugin
     */
    constructor(root, { domain, primaryDomain, admin, orm, notification }) {
        this.root = root;
        this.primaryDomain = normalizeDomain(primaryDomain);
        this.admin = admin || { name: "", email: "" };
        this.orm = orm;
        this.notification = notification;
        this.destroyed = false;

        this.state = {
            activeDomain: "", // website whose settings are shown ('' = none found)
            isPaid: false, // paid plan: Paid Features and Accessibility Score are unlocked
            planExpired: false, // paid plan that expired: shown like the free plan (plan.js)
            customPosition: 0, // 1 = exact offsets instead of the preset positions
            customSize: 0, // 1 = exact icon size instead of the preset sizes
        };
        this.setDomain(domain);

        // app.js: ipapi.co once per page, registerDomain once per website and page
        this.euRequest = null;
        this.registerSent = new Set();
        this.loadToken = 0; // ignores answers of an older load (website switched meanwhile)

        // tabs.js
        this.tabList = this.$(".aioa-tabs");
        this.tabs = this.$$(".aioa-tab");
        this.currentTab = this.tabs[0].dataset.tab;
        this.paidPlan = false;

        // score.js
        this.scoreLocked = true;
        this.scoreLoaded = false;

        // dashboard.js
        this.resetDashboard();
    }

    /* =========================================================================
     * DOM helpers, scoped to the page
     * ======================================================================= */

    $(selector) {
        return this.root.querySelector(selector);
    }

    $$(selector) {
        return Array.from(this.root.querySelectorAll(selector));
    }

    byId(id) {
        return this.root.querySelector("#" + CSS.escape(id));
    }

    /** Value of the checked radio button in a group, or '' */
    checkedValue(name) {
        const input = this.$('input[name="' + name + '"]:checked');
        return input ? input.value : "";
    }

    /** Check the radio button with the given value (ignored when it doesn't exist) */
    checkRadio(name, value) {
        const input = this.$('input[name="' + name + '"][value="' + CSS.escape(String(value)) + '"]');
        if (input) {
            input.checked = true;
        }
    }

    /**
     * Whole numbers only in a number field: ".", ",", "e", "+" and "-" can't be typed, and a
     * pasted value such as "0.500" becomes a whole number (0). With max, the value is also kept
     * between 0 and max while typing.
     */
    wholeNumberField(input, max) {
        input.addEventListener("keydown", (e) => {
            if (!e.ctrlKey && !e.metaKey && [".", ",", "e", "E", "+", "-"].includes(e.key)) {
                e.preventDefault();
            }
        });
        const normalize = () => {
            let number = wholeNumber(input.value, null);
            if (number === null) {
                return; // empty
            }
            if (max !== undefined) {
                number = Math.min(Math.max(number, 0), max);
            }
            if (String(number) !== input.value) {
                input.value = number;
            }
        };
        input.addEventListener("input", normalize);
        input.addEventListener("change", normalize);
    }

    /**
     * Fields that must hold a valid value before saving, such as an exact position ("0" is a
     * value, an empty field is not) or an exact icon size. isValid(input) is the rule; without
     * it a field only has to be filled in. Returns { check, reset }:
     *   check()  marks each invalid field (red border, aria-invalid), puts message in the
     *            error element under them and returns the first invalid field, or null
     *   reset()  clears the marks and the message
     * Once the message is shown, the marks follow what the admin types.
     */
    requiredFields(inputs, error, message, isValid) {
        const valid = isValid || ((input) => input.value.trim() !== "");
        const mark = (input, empty) => {
            input.setAttribute("aria-invalid", empty ? "true" : "false");
            const box = this.$('[data-for="' + input.id + '"]');
            if (box) {
                box.classList.toggle("is-invalid", empty);
            }
        };
        // The error element stays empty while hidden, so screen readers never read a stale message
        const show = (text) => {
            error.textContent = text;
            error.hidden = !text;
        };
        const check = () => {
            const invalid = inputs.filter((input) => !valid(input));
            inputs.forEach((input) => mark(input, invalid.includes(input)));
            show(invalid.length ? message : "");
            return invalid[0] || null;
        };
        const reset = () => {
            inputs.forEach((input) => mark(input, false));
            show("");
        };
        inputs.forEach((input) => {
            input.addEventListener("input", () => {
                if (!error.hidden) {
                    check();
                }
            });
        });
        return { check, reset };
    }

    /* =========================================================================
     * ui.js: views, busy buttons, notifications
     * ======================================================================= */

    /** Show one view: "aioa-load", "aioa-error-block" or "aioa-settings-block" */
    setView(id) {
        for (const view of VIEWS) {
            this.byId(view).hidden = view !== id;
        }
    }

    /** Swap a button's content for a spinner + label while busy, and restore it afterwards */
    setBusy(button, busy, label) {
        if (busy) {
            button.dataset.html = button.innerHTML;
            button.disabled = true;
            button.setAttribute("aria-busy", "true");
            button.replaceChildren();
            const spinner = document.createElement("span");
            spinner.className = "aioa-spinner";
            spinner.setAttribute("aria-hidden", "true");
            const text = document.createElement("span");
            text.textContent = label;
            button.append(spinner, text);
            return;
        }
        button.disabled = false;
        button.removeAttribute("aria-busy");
        if (button.dataset.html) {
            button.innerHTML = button.dataset.html;
            delete button.dataset.html;
        }
    }

    /**
     * Notification (Odoo's notification service).
     * @param {"success"|"error"} type
     * @param {string} title
     * @param {string} [message]
     * @param {{href: string, label: string}} [action] optional link (opens in a new tab)
     */
    toast(type, title, message, action) {
        if (this.destroyed || !this.notification) {
            return;
        }
        const options = {
            // Odoo prints "<title>. <message>": drop the title's own final "." / "!"
            title: String(title || "").replace(/[.!]+$/, ""),
            type: type === "error" ? "danger" : "success",
            // Odoo 17 has no "autocloseDelay" (the notification component rejects it): it closes a
            // notification by itself after a few seconds, so a toast with a link stays until closed
            sticky: Boolean(action),
        };
        let close = null;
        if (action) {
            options.buttons = [
                {
                    name: action.label,
                    primary: true,
                    onClick: () => {
                        const win = window.open(action.href, "_blank", "noopener");
                        if (win) {
                            win.opener = null;
                        }
                        close?.();
                    },
                },
            ];
        }
        close = this.notification.add(message || "", options);
    }

    /* =========================================================================
     * Start / stop
     * ======================================================================= */

    start() {
        this.bindForm();
        this.bindPaid();
        this.bindTabs();
        this.bindScore();
        this.bindDashboard();

        // The reference's markup defaults (radios checked before any settings load)
        this.checkRadio("position", "bottom_right");
        this.checkRadio("widget_size", "0");
        this.checkRadio("aioa_icon_type", "aioa-icon-type-1");
        this.checkRadio("aioa_icon_size", "aioa-medium-icon");
        this.checkRadio("position_mobile", "bottom_right");

        this.byId("aioa-submit").addEventListener("click", () => this.save());
        this.byId("retry-btn").addEventListener("click", () => this.loadSettings());

        const picker = this.byId("aioa-site-select");
        if (picker) {
            picker.value = this.state.activeDomain;
            picker.addEventListener("change", () => this.switchWebsite(picker));
        }

        this.loadSettings();
    }

    destroy() {
        this.destroyed = true;
    }

    /** Website to load: normalized, and only when it is a domain or localhost */
    setDomain(domain) {
        const normalized = normalizeDomain(domain);
        this.state.activeDomain = DOMAIN_RE.test(normalized) ? normalized : "";
    }

    /** Odoo: another website picked in the header */
    switchWebsite(picker) {
        if (
            this.byId("savebar").classList.contains("is-dirty") &&
            !window.confirm("You have unsaved changes. Switch to another website anyway?")
        ) {
            picker.value = this.state.activeDomain;
            return;
        }
        storage.set("aioa-website-picked", picker.value);
        this.setDomain(picker.value);
        this.resetDashboard();
        this.scoreLoaded = false;
        this.loadSettings();
    }

    /* =========================================================================
     * app.js: load the settings, register a new website once
     * ======================================================================= */

    /** Show the error view; Try again only helps when there is a website to load */
    showError(message, title) {
        this.byId("error-title").textContent = title || "We couldn't load your widget settings";
        this.byId("error-message").textContent = message;
        this.byId("retry-btn").hidden = !this.state.activeDomain;
        this.setView("aioa-error-block");
    }

    /** Route answer -> result, or an error (err.pending: the website is still being set up) */
    checkResult(result) {
        if (!result || typeof result !== "object") {
            throw new Error("Unexpected response from the server.");
        }
        if (result.error) {
            const err = new Error(result.error);
            err.pending = result.pending === true;
            throw err;
        }
        return result;
    }

    /** Load state.activeDomain, registering it first when it is not registered yet */
    loadSettings() {
        const token = ++this.loadToken;
        const domain = this.state.activeDomain;
        if (!domain) {
            this.showError(
                "No valid website domain was found. Set your website's domain in Website > Configuration > Settings (Domain), or open Odoo on your website domain or on localhost (not an IP address).",
                "A valid domain is required"
            );
            return;
        }

        this.setView("aioa-load");

        route("fetchWidgetSettings", { url: domain })
            .then((result) => this.checkResult(result))
            .then((result) => (result.not_registered ? this.registerWebsite(domain) : result))
            .then((result) => {
                if (token === this.loadToken && !this.destroyed) {
                    this.applyResult(domain, result);
                }
            })
            .catch((err) => {
                if (token !== this.loadToken || this.destroyed) {
                    return;
                }
                console.error("AIOA:", err);
                if (err.pending) {
                    this.showError(err.message, "Your widget is being set up");
                } else {
                    this.showError(
                        err instanceof TypeError
                            ? "Please check your connection and try again."
                            : err.message || "Please try again."
                    );
                }
            });
    }

    registeredRecently(domain) {
        const sentAt = Number(storage.get(STORAGE_REGISTERED + domain)) || 0;
        return sentAt > 0 && Date.now() - sentAt < REGISTER_AGAIN_AFTER;
    }

    /** Register the free widget for a website and resolve with its settings */
    async registerWebsite(domain) {
        if (this.registerSent.has(domain) || this.registeredRecently(domain)) {
            const err = new Error(
                "Your website was just registered, and its settings are not ready yet. Please try again in a moment."
            );
            err.pending = true;
            throw err;
        }
        this.registerSent.add(domain);
        storage.set(STORAGE_REGISTERED + domain, String(Date.now()));

        const noRequiredEu = await this.noRequiredEu();
        const result = await route("registerDomain", {
            url: domain,
            username: this.admin.name,
            email: this.admin.email,
            no_required_eu: noRequiredEu,
        });
        return this.checkResult(result);
    }

    /**
     * Is the admin in the EU? ipapi.co, at most once per page.
     * Resolves with no_required_eu: 0 when in_eu is true, otherwise 1 (also when ipapi.co fails).
     */
    noRequiredEu() {
        if (!this.euRequest) {
            const controller = new AbortController();
            const timer = window.setTimeout(() => controller.abort(), GEO_TIMEOUT);
            this.euRequest = window
                .fetch(AIOA_GEO_API, { credentials: "omit", signal: controller.signal })
                .then((res) => res.json())
                .then((data) => (data && data.in_eu === true ? 0 : 1))
                .catch(() => 1)
                .finally(() => window.clearTimeout(timer));
        }
        return this.euRequest;
    }

    /** Show the saved settings, the plan (notice, tab order and locks) and the site line */
    applyResult(domain, result) {
        storage.remove(STORAGE_REGISTERED + domain); // registered: nothing left to wait for

        this.state.customPosition = Number(result.is_widget_custom_position) === 1 ? 1 : 0;
        this.state.customSize = Number(result.is_widget_custom_size) === 1 ? 1 : 0;

        this.fillForm(this.settingsFrom(result));
        this.fillPaid(result);
        this.renderPlan(result.is_free_widget, result.plan_expired);
        this.setDirty(false);
        this.setView("aioa-settings-block");
        // The Dashboard sign-in link is asked for only when the button is clicked (openDashboard)

        // Odoo: the website template picks the EU / non-EU widget script from this flag
        this.syncEuFlag(domain, result.no_required_eu);

        // Paid module: keep the widget token for the website template and for saving
        this.syncToken(domain, extractToken(result));

        // Odoo: the website template calls the widget loader with this query string
        this.syncWidgetQuery(domain, result, extractToken(result));
    }

    /**
     * Copy the paid widget token of the website to ir.config_parameter:
     *   odoo_allinoneaccessibilitypro.token.<domain>   read for that website's host
     *   odoo_allinoneaccessibilitypro.token            fallback for any other host,
     *                                                  from the primary website only
     * Only written when it changed, never cleared by an answer without a token.
     * Never breaks the page.
     */
    async syncToken(domain, token) {
        if (!this.orm || !token) {
            return;
        }
        const keys = [ICP_TOKEN + "." + domain];
        if (!this.primaryDomain || domain === this.primaryDomain) {
            keys.push(ICP_TOKEN);
        }
        try {
            for (const key of keys) {
                const current = await this.orm.call("ir.config_parameter", "get_param", [key, ""]);
                if (current !== token) {
                    await this.orm.call("ir.config_parameter", "set_param", [key, token]);
                }
            }
        } catch (err) {
            console.warn("AIOA: could not store the widget token of the website", err);
        }
    }

    /**
     * Store the widget settings, with the paid widget token, as the query string of the widget
     * loader URL (see buildWidgetQuery), per website host and, for the primary website, as the
     * fallback key. The website template appends it to the script URL, so the loader gets every
     * value (colorcode, token, position, size, icontype, iconsize) and none is "undefined".
     * Written after the settings load and after every save. Never breaks the page.
     */
    async syncWidgetQuery(domain, settings, token) {
        if (!this.orm || !domain || !settings) {
            return;
        }
        try {
            const query = buildWidgetQuery(settings, token || (await this.storedToken(domain)));
            const keys = [ICP_WIDGET_QUERY + "." + domain];
            if (!this.primaryDomain || domain === this.primaryDomain) {
                keys.push(ICP_WIDGET_QUERY);
            }
            for (const key of keys) {
                const current = await this.orm.call("ir.config_parameter", "get_param", [key, ""]);
                if (current !== query) {
                    await this.orm.call("ir.config_parameter", "set_param", [key, query]);
                }
            }
        } catch (err) {
            console.warn("AIOA: could not store the widget settings of the website", err);
        }
    }

    /** Stored widget token of the website shown ('' when none yet) */
    async storedToken(domain) {
        if (!this.orm) {
            return "";
        }
        try {
            for (const key of [ICP_TOKEN + "." + domain, ICP_TOKEN]) {
                const value = await this.orm.call("ir.config_parameter", "get_param", [key, ""]);
                if (value) {
                    return String(value).trim();
                }
            }
        } catch (err) {
            console.warn("AIOA: could not read the widget token of the website", err);
        }
        return "";
    }

    /**
     * Copy no_required_eu (0 = EU, 1 = not EU) of the website to ir.config_parameter:
     *   odoo_allinoneaccessibilitypro.no_required_eu.<domain>   read for that website's host
     *   odoo_allinoneaccessibilitypro.no_required_eu            fallback for any other host,
     *                                                        from the primary website only
     * Only written when it changed. Never breaks the page.
     */
    async syncEuFlag(domain, value) {
        if (!this.orm || !isSet(value) || !/^[01]$/.test(String(value).trim())) {
            return;
        }
        const flag = String(value).trim();
        const keys = [ICP_NO_REQUIRED_EU + "." + domain];
        if (!this.primaryDomain || domain === this.primaryDomain) {
            keys.push(ICP_NO_REQUIRED_EU);
        }
        try {
            for (const key of keys) {
                const current = await this.orm.call("ir.config_parameter", "get_param", [key, ""]);
                if (current !== flag) {
                    await this.orm.call("ir.config_parameter", "set_param", [key, flag]);
                }
            }
        } catch (err) {
            console.warn("AIOA: could not store the EU flag of the website", err);
        }
    }

    /* =========================================================================
     * plan.js: notice above the settings, tabs for the plan
     * ======================================================================= */

    /**
     * "Upgrade to Paid Plan" links (the banner and the lock overlays, [data-upgrade-link]):
     * add what the trial form can fill in, for example
     *   .../trial-subscription?website=example.com&email=dev@example.com&first_name=Jane&last_name=Doe
     * website is the website shown, email the admin's email (only a valid one), first_name the
     * first word of the admin's name and last_name the rest. Empty values are left out. The link
     * is built from AIOA_UPGRADE_URL every time, so a website switch never stacks parameters.
     */
    upgradeLinks() {
        const name = String(this.admin.name || "").trim().split(/\s+/).filter(Boolean);
        const email = String(this.admin.email || "").trim();
        const query = [
            ["website", this.state.activeDomain],
            ["email", EMAIL_RE.test(email) ? email : ""],
            ["first_name", name[0] || ""],
            ["last_name", name.slice(1).join(" ")],
        ]
            .filter((pair) => pair[1] !== "")
            .map((pair) => pair[0] + "=" + encodeURIComponent(pair[1]).replace(/%40/g, "@"))
            .join("&");

        const href = query ? AIOA_UPGRADE_URL + (AIOA_UPGRADE_URL.includes("?") ? "&" : "?") + query : AIOA_UPGRADE_URL;
        this.$$("a[data-upgrade-link]").forEach((link) => link.setAttribute("href", href));
    }

    /**
     * Expired paid plan texts on (true) or the free plan texts back (false) on the upgrade
     * banner and the lock cards. The free plan texts are kept in data-free-text. An expired plan
     * shows "Renew Plan" ([data-renew]) instead of the trial links ([data-upgrade-link]).
     */
    expiredTexts(expired) {
        EXPIRED_TEXTS.forEach(([selector, html]) => {
            this.$$(selector).forEach((element) => {
                if (element.dataset.freeText === undefined) {
                    element.dataset.freeText = element.innerHTML;
                }
                element.innerHTML = expired ? html : element.dataset.freeText;
            });
        });
        this.$$("#free_plan_upgrade_block .aioa-upgrade-tag").forEach((element) => {
            element.classList.toggle("is-expired", expired);
        });
        this.$$("[data-upgrade-link]").forEach((element) => {
            element.hidden = expired;
        });
        this.$$("[data-renew]").forEach((element) => {
            element.hidden = !expired;
        });
    }

    /**
     * @param {number|string} isFreeWidget 1 = free plan, anything else = paid plan
     * @param {boolean} planExpired from fetchWidgetSettings: true when check-website says the paid
     *   plan expired. widget-settings still sends is_free_widget = 0 then, so an expired plan is
     *   shown like the free plan (upgrade banner, paid tabs locked, Paid Features not saved),
     *   with the expired texts.
     */
    renderPlan(isFreeWidget, planExpired) {
        this.state.planExpired = [true, 1, "1", "true"].includes(planExpired);
        this.state.isPaid = parseInt(isFreeWidget, 10) !== 1 && !this.state.planExpired;

        this.byId("free_plan_upgrade_block").hidden = this.state.isPaid;
        this.byId("paid_plan_block").hidden = !this.state.isPaid;
        this.expiredTexts(this.state.planExpired);
        this.upgradeLinks();
        this.setPlan(this.state.isPaid);

        const domain = document.createElement("strong");
        domain.textContent = this.state.activeDomain;
        this.byId("site-text").replaceChildren("Widget installed on ", domain);
    }

    /* =========================================================================
     * tabs.js: Appearance Design / Paid Features / Accessibility Score
     * ======================================================================= */

    bindTabs() {
        this.tabs.forEach((tab) => {
            tab.addEventListener("click", () => this.selectTab(tab.dataset.tab));
            tab.addEventListener("keydown", (e) => {
                const index = this.tabs.indexOf(tab);
                const target = { ArrowRight: index + 1, ArrowLeft: index - 1, Home: 0, End: this.tabs.length - 1 }[
                    e.key
                ];
                if (target === undefined) {
                    return;
                }
                e.preventDefault();
                this.selectTab(this.tabs[(target + this.tabs.length) % this.tabs.length].dataset.tab, true);
            });
        });
    }

    /** Show one tab and its panel */
    showTab(name) {
        const tab = this.tabs.find((t) => t.dataset.tab === name) || this.tabs[0];
        this.currentTab = tab.dataset.tab;

        for (const t of this.tabs) {
            const on = t === tab;
            t.setAttribute("aria-selected", String(on));
            t.tabIndex = on ? 0 : -1;
            this.byId(t.getAttribute("aria-controls")).hidden = !on;
        }

        // Nothing to save on the score tab, nor on the locked Paid Features tab (free plan)
        this.byId("save-area").hidden = !(
            this.currentTab === "appearance" ||
            (this.currentTab === "paid" && this.paidPlan)
        );

        if (this.currentTab === "score") {
            this.loadScore();
        }
        return tab;
    }

    /** Show a tab chosen by the admin, and remember it for the next visit */
    selectTab(name, focus) {
        const tab = this.showTab(name);
        storage.set(STORAGE_TAB, this.currentTab);
        if (focus) {
            tab.focus();
        }
    }

    /** Lock (free plan) or unlock (paid plan) the paid tabs */
    setLocked(locked) {
        this.$$("[data-tab-lock]").forEach((el) => {
            el.hidden = !locked;
        });
        this.$$(".aioa-lockable").forEach((box) => {
            box.classList.toggle("is-locked", locked);
            box.querySelector(".aioa-lock").hidden = !locked;
            box.querySelector(".aioa-lock-content").inert = locked; // not focusable, not read out
        });
        this.onLockChange(locked);
    }

    /** Order and lock the tabs for the plan, then open the remembered (or first) tab */
    setPlan(paid) {
        this.paidPlan = paid;
        const order = paid ? TAB_ORDER.paid : TAB_ORDER.free;
        this.tabs.sort((a, b) => order.indexOf(a.dataset.tab) - order.indexOf(b.dataset.tab));
        this.tabList.append(...this.tabs);

        this.setLocked(!paid);
        this.showTab(storage.get(STORAGE_TAB) || this.tabs[0].dataset.tab);
    }

    /* =========================================================================
     * score.js: Accessibility Score tab
     * ======================================================================= */

    bindScore() {
        this.scoreCard = this.byId("score-card");
        this.byId("score-retry").addEventListener("click", () => this.loadScore(true));
    }

    showScore(id) {
        for (const view of SCORE_VIEWS) {
            this.byId(view).hidden = view !== id;
        }
    }

    /** Free plan: sample card under the overlay; paid plan: the real results */
    onLockChange(locked) {
        this.scoreLocked = locked;
        this.byId("score-sample").hidden = !locked;
        this.byId("score-live").hidden = locked;
        if (!locked && this.currentTab === "score") {
            this.loadScore();
        }
    }

    scoreField(name) {
        return this.scoreCard.querySelector('[data-field="' + name + '"]');
    }

    /** Fill the score card from the fetchScanDetails summary */
    renderScore(summary) {
        const percent = (value) => Math.round((Number(value) || 0) * 100) / 100 + "%";
        const count = (value) => Number(value) || 0;
        /** "2026-06-27 05:24:30" (UTC) -> "Jun 27, 2026" */
        const formatDate = (value) => {
            const date = new Date(String(value).replace(" ", "T") + "Z");
            return isNaN(date)
                ? ""
                : date.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" });
        };

        // Up to 99, never 100 (the router caps it the same way)
        const score = Math.max(0, Math.min(99, Math.round(Number(summary.score) || 0)));
        const violations = summary.violations || {};
        const altText = summary.alt_text || {};
        const pages = summary.pages || {};
        const card = this.scoreCard;

        card.dataset.level = SCORE_LEVELS.includes(summary.level) ? summary.level : "not";
        this.scoreField("status").textContent = summary.status || "";

        const donut = card.querySelector(".aioa-donut");
        donut.style.setProperty("--p", score);
        donut.setAttribute(
            "aria-label",
            "Accessibility score " + score + "%" + (summary.status ? ", " + summary.status : "")
        );
        this.scoreField("score").textContent = score;

        this.scoreField("violations-pct").textContent = percent(violations.percentage);
        this.scoreField("violations-count").textContent = count(violations.fixed) + " / " + count(violations.total);
        this.scoreField("alt-pct").textContent = percent(altText.percentage);
        this.scoreField("alt-count").textContent = count(altText.fixed) + " / " + count(altText.total);
        this.scoreField("pages").textContent = count(pages.scanned);
        this.scoreField("pages-count").textContent = count(pages.scanned) + " / " + count(pages.total);

        const date = formatDate(summary.last_scan);
        this.scoreField("last-scan").textContent = date ? "Last scan: " + date : "";

        // Only https report links are offered
        const report = this.scoreField("report");
        report.hidden = !/^https:\/\//i.test(summary.report_url || "");
        report.href = report.hidden ? "#" : summary.report_url;

        this.showScore("score-card");
    }

    /** Load the score of the website (once, unless forced by Try again) */
    loadScore(force) {
        if (this.scoreLocked || (this.scoreLoaded && !force)) {
            return;
        }
        this.scoreLoaded = true;
        this.showScore("score-loading");
        const domain = this.state.activeDomain;

        route("fetchScanDetails", { url: domain })
            .then((result) => {
                if (this.destroyed || domain !== this.state.activeDomain) {
                    return;
                }
                if (!result || typeof result !== "object") {
                    throw new Error("Unexpected response from the server.");
                }
                if (result.error) {
                    throw new Error(result.error);
                }
                if (result.no_scan) {
                    this.showScore("score-empty"); // not scanned yet, or the scan is still running
                    return;
                }
                this.renderScore(result);
            })
            .catch((err) => {
                if (this.destroyed || domain !== this.state.activeDomain) {
                    return;
                }
                this.scoreLoaded = false; // try again the next time the tab opens
                this.byId("score-error-text").textContent =
                    err instanceof TypeError ? "Please check your connection and try again." : err.message || "Please try again.";
                this.showScore("score-error");
            });
    }

    /* =========================================================================
     * paid-features.js: Paid Features tab
     * ======================================================================= */

    bindPaid() {
        // Exact mobile position: both values are required while it is in use
        this.mobileFields = this.requiredFields(
            [this.byId("mobile_x_value"), this.byId("mobile_y_value")],
            this.byId("mobile-pos-error"),
            "Enter a horizontal and a vertical position from 0 to 500 px."
        );

        for (const name of LINKS) {
            this.byId(name).addEventListener("blur", () => this.checkLink(name));
            this.byId(name).addEventListener("input", () => this.setLinkError(name, ""));
        }

        this.byId("is_mobile_position").addEventListener("change", () => this.syncMobile());
        this.byId("custom-position-mobile-switcher").addEventListener("change", () => this.syncMobile());
        this.$$('input[name="position_mobile"]').forEach((radio) => {
            radio.addEventListener("change", () => this.updateMobilePreview());
        });

        // Whole pixels only, kept within 0 - 500 px while typing
        for (const axis of ["x", "y"]) {
            this.wholeNumberField(this.byId("mobile_" + axis + "_value"), OFFSET_MAX);
        }
    }

    mobileExact() {
        return this.byId("is_mobile_position").checked && this.byId("custom-position-mobile-switcher").checked;
    }

    /** "www.example.com/page" -> "https://www.example.com/page" (links typed without a scheme) */
    withScheme(value) {
        const text = String(value || "").trim();
        if (text && !/^[a-z][a-z0-9+.-]*:/i.test(text) && /^[^\s/]+\.[^\s/]+/.test(text)) {
            return "https://" + text;
        }
        return text;
    }

    /** Empty, or an http(s) link to a real domain */
    isValidLink(value) {
        if (!value) {
            return true;
        }
        try {
            const url = new URL(value);
            return (url.protocol === "https:" || url.protocol === "http:") && url.hostname.includes(".");
        } catch {
            return false;
        }
    }

    setLinkError(name, message) {
        const error = this.byId(name + "-error");
        error.textContent = message || "";
        error.hidden = !message;
        this.byId(name).setAttribute("aria-invalid", message ? "true" : "false");
        this.$('[data-for="' + name + '"]').classList.toggle("is-invalid", !!message);
    }

    /** Add the scheme if needed and show an error under an invalid link; true when valid */
    checkLink(name) {
        const input = this.byId(name);
        input.value = this.withScheme(input.value);
        const valid = this.isValidLink(input.value);
        this.setLinkError(name, valid ? "" : "Enter a full link that starts with https://, for example " + input.placeholder);
        return valid;
    }

    /** Switch on/off, preset grid <-> exact offsets */
    syncMobile() {
        this.byId("mobile-position-body").hidden = !this.byId("is_mobile_position").checked;
        const custom = this.byId("custom-position-mobile-switcher").checked;
        this.byId("mobile-preset").hidden = custom;
        this.byId("mobile-custom").hidden = !custom;
        if (!this.mobileExact()) {
            this.mobileFields.reset();
        }
    }

    /** Move the icon in the "Mobile view" preview to the selected position */
    updateMobilePreview() {
        const input = this.$('input[name="position_mobile"]:checked');
        if (input) {
            this.byId("mini-widget-mobile").style.setProperty("--gx", input.dataset.gx);
            this.byId("mini-widget-mobile").style.setProperty("--gy", input.dataset.gy);
        }
    }

    /** Set one axis of the exact offsets (a whole number, 0 - 500 px) */
    setAxis(axis, direction, value) {
        this.byId("mobile_" + axis + "_dir").value = direction;
        this.byId("mobile_" + axis + "_value").value = Math.min(Math.max(num(value), 0), OFFSET_MAX);
    }

    /** { direction, value } of one axis of the exact offsets */
    readAxis(axis) {
        return {
            direction: this.byId("mobile_" + axis + "_dir").value,
            value: num(this.byId("mobile_" + axis + "_value").value),
        };
    }

    /** Saved values -> Paid Features tab */
    fillPaid(result) {
        const r = result || {};
        this.mobileFields.reset();

        for (const name of LINKS) {
            this.byId(name).value = r[name] || "";
            this.setLinkError(name, "");
        }
        for (const name of SWITCHES) {
            this.byId(name).checked = isOn(r[name]);
        }

        this.byId("is_mobile_position").checked = isOn(r.is_mobile_position);
        this.byId("custom-position-mobile-switcher").checked = isOn(r.is_widget_custom_position_mobile);
        this.checkRadio("position_mobile", "bottom_right");
        this.checkRadio("position_mobile", positionValue(r.widget_position_mobile));
        this.updateMobilePreview();

        // Horizontal: center offset first, then the saved side, also when it was saved as 0
        // (firstSide: right wins over left, as on desktop)
        if (isSet(r.widget_position_horizontal_center_offset_mobile)) {
            this.setAxis("x", "center", r.widget_position_horizontal_center_offset_mobile);
        } else if (firstSide(r.widget_position_right_mobile, r.widget_position_left_mobile)) {
            this.setAxis("x", "right", r.widget_position_right_mobile);
        } else {
            this.setAxis("x", "left", r.widget_position_left_mobile);
        }

        // Vertical: the saved side, also when it was saved as 0 (bottom wins over top, as on desktop)
        if (firstSide(r.widget_position_bottom_mobile, r.widget_position_top_mobile)) {
            this.setAxis("y", "bottom", r.widget_position_bottom_mobile);
        } else {
            this.setAxis("y", "top", r.widget_position_top_mobile);
        }

        this.syncMobile();
    }

    /**
     * Check the tab before saving. Every invalid field is marked at the same time; returns the
     * problems in page order, in the same shape as validateForm's.
     */
    validatePaid() {
        const problems = [];

        // Exact mobile position: an empty field is never saved as 0
        const emptyOffset = this.mobileExact() ? this.mobileFields.check() : null;
        if (emptyOffset) {
            problems.push({
                field: emptyOffset,
                tab: "paid",
                name: "Widget position for mobile (Paid Features)",
                title: "Mobile position missing",
                text: "Enter the exact mobile position (0 - 500 px) on the Paid Features tab.",
            });
        }

        for (const name of LINKS) {
            if (!this.checkLink(name)) {
                problems.push({
                    field: this.byId(name),
                    tab: "paid",
                    name: LINK_NAMES[name] + " (Paid Features)",
                    title: "Invalid link",
                    text: "Check the links on the Paid Features tab.",
                });
            }
        }

        return problems;
    }

    /** Read the Paid Features tab as API parameters (after validatePaid) */
    collectPaid() {
        const x = this.readAxis("x");
        const y = this.readAxis("y");
        const offset = (axis, direction) => (axis.direction === direction ? axis.value : "");

        return {
            statement_link: this.byId("statement_link").value,
            report_problem_link: this.byId("report_problem_link").value,
            widget_leave_page: this.byId("widget_leave_page").checked ? 1 : 0,
            is_sound_disabled: this.byId("is_sound_disabled").checked ? 1 : 0,
            is_mobile_position: this.byId("is_mobile_position").checked ? 1 : 0,
            is_widget_custom_position_mobile: this.byId("custom-position-mobile-switcher").checked ? 1 : 0,
            widget_position_mobile: this.checkedValue("position_mobile"),
            widget_position_right_mobile: offset(x, "right"),
            widget_position_left_mobile: offset(x, "left"),
            widget_position_horizontal_center_offset_mobile: offset(x, "center"),
            widget_position_bottom_mobile: offset(y, "bottom"),
            widget_position_top_mobile: offset(y, "top"),
            widget_position_vertical_center_offset_mobile: "", // no vertical center option: always cleared
        };
    }

    /* =========================================================================
     * settings-form.js: the widget settings form
     * ======================================================================= */

    bindForm() {
        // Exact position: both values are required while "Set an exact position in pixels" is on
        this.positionFields = this.requiredFields(
            [this.byId("custom_position_x_value"), this.byId("custom_position_y_value")],
            this.byId("pos-error"),
            "Enter a horizontal and a vertical position from 0 to 500 px."
        );

        // Exact icon size: a whole number from 24 to 150 px while "Set an exact size in pixels" is on
        this.sizeField = this.requiredFields(
            [this.byId("widget_icon_size_custom")],
            this.byId("size-error"),
            "Enter an exact icon size from " + SIZE_MIN + " to " + SIZE_MAX + " px.",
            (input) => {
                const size = wholeNumber(input.value, null);
                return size !== null && size >= SIZE_MIN && size <= SIZE_MAX;
            }
        );

        const colorcode = this.byId("colorcode");

        // Color picker, hex field, presets, reset
        this.byId("colorpicker").addEventListener("input", (e) => this.setColor(e.target.value));

        colorcode.addEventListener("input", (e) => {
            const clean = e.target.value.replace(/[^0-9a-f]/gi, "").slice(0, 6).toUpperCase();
            if (clean !== e.target.value) {
                e.target.value = clean;
            }
            if (clean.length === 6) {
                this.setColor(clean, true);
            }
        });

        colorcode.addEventListener("blur", (e) => {
            const hex = parseHex(e.target.value);
            if (hex) {
                this.setColor(hex);
            } else {
                this.setColorError(true);
            }
        });

        this.$$(".aioa-preset").forEach((btn) => {
            btn.addEventListener("click", () => {
                this.setColor(btn.dataset.color);
                this.setDirty(true);
            });
        });

        this.byId("color-reset").addEventListener("click", () => {
            this.setColor(AIOA_DEFAULT_COLOR);
            this.setDirty(true);
        });

        // Any change marks the form as unsaved; Enter must not submit the form
        const form = this.byId("widget-form");
        form.addEventListener("input", () => this.setDirty(true));
        form.addEventListener("change", () => this.setDirty(true));
        form.addEventListener("submit", (e) => e.preventDefault());

        // Preset / custom switches
        this.byId("custom-position-switcher").addEventListener("change", () => this.syncCustomPosition());
        this.byId("custom-size-switcher").addEventListener("change", () => this.syncCustomSize());

        // Whole pixels only: exact offsets kept within 0 - 500 px while typing,
        // the exact icon size (24 - 150 px) is checked when saving
        for (const id of ["custom_position_x_value", "custom_position_y_value"]) {
            this.wholeNumberField(this.byId(id), OFFSET_MAX);
        }
        this.wholeNumberField(this.byId("widget_icon_size_custom"));

        // Live previews
        this.$$('input[name="position"]').forEach((radio) => {
            radio.addEventListener("change", () => this.updateMiniWidget());
        });
        this.$$('input[name="aioa_icon_type"]').forEach((radio) => {
            radio.addEventListener("change", () => this.updateIconImages(radio.value));
        });
    }

    /** Normalize a widget settings response; anything missing falls back to the defaults */
    settingsFrom(result) {
        return {
            widget_position: positionValue(result.widget_position) || DEFAULTS.widget_position,
            widget_color_code: result.widget_color_code || DEFAULTS.widget_color_code,
            widget_icon_type: result.widget_icon_type || DEFAULTS.widget_icon_type,
            widget_icon_size: result.widget_icon_size || DEFAULTS.widget_icon_size,
            widget_size: result.widget_size || DEFAULTS.widget_size,
            widget_icon_size_custom: wholeNumber(result.widget_icon_size_custom, "") || "",
            // null: that side was not saved (a saved 0 stays 0, see fillForm)
            widget_position_top: wholeNumber(result.widget_position_top, null),
            widget_position_bottom: wholeNumber(result.widget_position_bottom, null),
            widget_position_left: wholeNumber(result.widget_position_left, null),
            widget_position_right: wholeNumber(result.widget_position_right, null),
        };
    }

    /** Put settings into the form. state.customPosition / customSize must be set first. */
    fillForm(settings) {
        this.positionFields.reset();
        this.sizeField.reset();
        this.byId("custom-position-switcher").checked = this.state.customPosition === 1;
        this.byId("custom-size-switcher").checked = this.state.customSize === 1;
        this.syncCustomPosition();
        this.syncCustomSize();

        this.setColor(settings.widget_color_code);

        this.checkRadio("position", settings.widget_position);
        this.updateMiniWidget();
        this.checkRadio("widget_size", settings.widget_size);
        this.checkRadio("aioa_icon_type", settings.widget_icon_type);
        this.checkRadio("aioa_icon_size", settings.widget_icon_size);
        this.updateIconImages(this.checkedValue("aioa_icon_type") || settings.widget_icon_type);

        this.byId("widget_icon_size_custom").value = settings.widget_icon_size_custom;
        if (this.state.customSize === 1) {
            this.defaultCustomSize();
        }

        // Exact offsets: the saved side of each axis, also when it was saved as 0 (firstSide).
        // Right wins over left and bottom over top; nothing saved: To the right / To the bottom, 0 px.
        const right = firstSide(settings.widget_position_right, settings.widget_position_left);
        this.byId("custom_position_x_value").value = Math.max(
            (right ? settings.widget_position_right : settings.widget_position_left) || 0,
            0
        );
        this.byId("custom_position_x_dir").value = right ? "cust-pos-to-the-right" : "cust-pos-to-the-left";

        const bottom = firstSide(settings.widget_position_bottom, settings.widget_position_top);
        this.byId("custom_position_y_value").value = Math.max(
            (bottom ? settings.widget_position_bottom : settings.widget_position_top) || 0,
            0
        );
        this.byId("custom_position_y_dir").value = bottom ? "cust-pos-to-the-lower" : "cust-pos-to-the-upper";
    }

    /**
     * Check every field before saving. Every invalid field is marked in red with its message
     * at the same time, not only the first one. Returns the problems in page order:
     * { field, tab, name, title, text } (title and text: the toast when it is the only problem).
     */
    validateForm() {
        const problems = [];

        if (!parseHex(this.byId("colorcode").value)) {
            this.setColorError(true);
            problems.push({
                field: this.byId("colorcode"),
                tab: "appearance",
                name: "Widget color",
                title: "Invalid color",
                text: "Enter a valid hex color code, for example FF5733.",
            });
        }

        // Exact position: an empty field is never saved as 0
        const emptyOffset = this.state.customPosition === 1 ? this.positionFields.check() : null;
        if (emptyOffset) {
            problems.push({
                field: emptyOffset,
                tab: "appearance",
                name: "Widget position",
                title: "Position missing",
                text: 'Enter the exact position (0 - 500 px), or turn off "Set an exact position in pixels".',
            });
        }

        const badSize = this.state.customSize === 1 ? this.sizeField.check() : null;
        if (badSize) {
            problems.push({
                field: badSize,
                tab: "appearance",
                name: "Icon size for desktop",
                title: "Invalid icon size",
                text: "Enter an exact icon size from " + SIZE_MIN + " to " + SIZE_MAX + " px.",
            });
        }

        // Paid Features: paid plans only
        return this.state.isPaid ? problems.concat(this.validatePaid()) : problems;
    }

    /** "A", "A and B", "A, B and C" */
    joinNames(names) {
        return names.length > 1 ? names.slice(0, -1).join(", ") + " and " + names[names.length - 1] : names[0];
    }

    /** Point the admin at what needs a fix: the first problem's tab and field, and one toast for all of them */
    reportProblems(problems) {
        const first = problems[0];
        this.selectTab(first.tab);
        first.field.focus();
        if (problems.length === 1) {
            this.toast("error", first.title, first.text);
        } else {
            this.toast(
                "error",
                "Check the fields marked in red",
                this.joinNames(problems.map((p) => p.name)) + " need a fix before you can save."
            );
        }
    }

    /**
     * Validate the form and build the parameters for widget-setting-update-platform.
     * Shows what is wrong (every problem at once) and returns null when the form is invalid.
     */
    collectForm() {
        const problems = this.validateForm();
        if (problems.length) {
            this.reportProblems(problems);
            return null;
        }

        const hex = parseHex(this.byId("colorcode").value);

        // Whole pixels only (the fields never hold decimals, see wholeNumberField)
        const iconSizeCustom = String(wholeNumber(this.byId("widget_icon_size_custom").value, ""));

        // Exact offsets: only the chosen direction of each axis is sent
        const customX = wholeNumber(this.byId("custom_position_x_value").value, 0);
        const customY = wholeNumber(this.byId("custom_position_y_value").value, 0);
        const xDirection = this.byId("custom_position_x_dir").value;
        const yDirection = this.byId("custom_position_y_dir").value;

        const params = {
            u: this.state.activeDomain,
            widget_position: this.checkedValue("position"),
            is_widget_custom_position: this.state.customPosition,
            is_widget_custom_size: this.state.customSize,
            widget_color_code: "#" + hex,
            widget_icon_type: this.checkedValue("aioa_icon_type"),
            widget_icon_size: this.checkedValue("aioa_icon_size"),
            widget_size: this.checkedValue("widget_size"),
            widget_icon_size_custom: iconSizeCustom,
            widget_position_right: xDirection === "cust-pos-to-the-right" ? customX : null,
            widget_position_left: xDirection === "cust-pos-to-the-left" ? customX : null,
            widget_position_top: yDirection === "cust-pos-to-the-upper" ? customY : null,
            widget_position_bottom: yDirection === "cust-pos-to-the-lower" ? customY : null,
        };

        // Paid Features: paid plans only (the tab holds the saved values by then;
        // it was checked in validateForm)
        if (this.state.isPaid) {
            Object.assign(params, this.collectPaid());
        }

        return params;
    }

    /** Show the selected icon type in every preview image (.iconimg) */
    updateIconImages(iconType) {
        const src = iconUrl(iconType);
        this.$$(".iconimg").forEach((img) => {
            img.src = src;
        });
    }

    /** Move the icon in the "Your website" preview to the selected position */
    updateMiniWidget() {
        const input = this.$('input[name="position"]:checked');
        if (input) {
            this.byId("mini-widget").style.setProperty("--gx", input.dataset.gx);
            this.byId("mini-widget").style.setProperty("--gy", input.dataset.gy);
        }
    }

    /** Preset position grid <-> exact offsets */
    syncCustomPosition() {
        const on = this.byId("custom-position-switcher").checked;
        this.state.customPosition = on ? 1 : 0;
        this.byId("custom-position-controls").hidden = !on;
        this.byId("position_html").hidden = on;
        if (!on) {
            this.positionFields.reset();
        }
    }

    /** Preset icon sizes <-> exact size */
    syncCustomSize() {
        const on = this.byId("custom-size-switcher").checked;
        this.state.customSize = on ? 1 : 0;
        this.byId("custom-size-controls").hidden = !on;
        this.byId("select_icon_size").hidden = on;
        if (!on) {
            this.sizeField.reset();
        } else {
            this.defaultCustomSize();
        }
    }

    /** With the exact size on, an empty or too small value starts at the minimum (24 px) */
    defaultCustomSize() {
        const input = this.byId("widget_icon_size_custom");
        const size = wholeNumber(input.value, null);
        if (size === null || size < SIZE_MIN) {
            input.value = SIZE_MIN;
        }
    }

    setColorError(show) {
        this.byId("colorcode-error").hidden = !show;
        this.byId("colorcode").setAttribute("aria-invalid", show ? "true" : "false");
        this.$('[data-for="colorcode"]').classList.toggle("is-invalid", show);
    }

    /**
     * Apply a color to the picker, the presets and the live preview (--widget-color).
     * @param {string} value     any hex format; invalid values fall back to the default color
     * @param {boolean} keepText leave the hex field as typed (while the admin is typing)
     */
    setColor(value, keepText) {
        const hex = parseHex(value) || AIOA_DEFAULT_COLOR;
        if (!keepText) {
            this.byId("colorcode").value = hex;
        }
        this.byId("colorpicker").value = "#" + hex.toLowerCase();
        // On the page root, so Odoo's own variables stay untouched
        this.root.style.setProperty("--widget-color", "#" + hex);
        this.setColorError(false);
        this.$$(".aioa-preset").forEach((btn) => {
            btn.setAttribute("aria-pressed", String(btn.dataset.color === hex));
        });
    }

    /** "You have unsaved changes" indicator */
    setDirty(dirty) {
        this.byId("savebar").classList.toggle("is-dirty", dirty);
        this.byId("save-state-text").textContent = dirty ? "You have unsaved changes" : "All changes saved";
    }

    /* =========================================================================
     * save.js: "Save Changes"
     * ======================================================================= */

    save() {
        const params = this.collectForm();
        if (!params) {
            return; // invalid form, the problem is already shown
        }

        const button = this.byId("aioa-submit");
        this.setBusy(button, true, "Saving…");

        // Paid module: widget_token goes with every save (empty when none was issued yet)
        let widgetToken = "";
        this.storedToken(params.u)
            .then((token) => {
                widgetToken = token;
                return postForm(AIOA_UPDATE_API, { ...params, widget_token: token });
            })
            .then(() => {
                if (this.destroyed) {
                    return;
                }
                this.setDirty(false);
                this.syncWidgetQuery(params.u, params, widgetToken);
                this.toast(
                    "success",
                    "Settings saved successfully!",
                    "It may take a few seconds for changes to appear on your website."
                );
            })
            .catch((err) => {
                console.error("AIOA: save failed", err);
                this.toast("error", "Something went wrong.", "Your settings were not saved. Please try again.");
            })
            .finally(() => {
                if (!this.destroyed) {
                    this.setBusy(button, false);
                }
            });
    }

    /* =========================================================================
     * dashboard.js: "Dashboard" (paid plan) and "Renew Plan" (expired paid plan) buttons
     * ======================================================================= */

    bindDashboard() {
        this.$$("[data-aioa-dashboard]").forEach((button) => {
            button.addEventListener("click", () => {
                // Expired / cancelled plan: payment is handled by Odoo, so "Renew Plan" opens the
                // Odoo page instead of the Skynet dashboard. Paid plan: "Dashboard" is unchanged.
                if (button.hasAttribute("data-renew")) {
                    this.openRenew();
                } else {
                    this.openDashboard(button);
                }
            });
        });
    }

    resetDashboard() {
        // Nothing is kept between clicks: the sign-in link is never stored, not even in memory
    }

    /** Point a tab at the link; when the browser blocked the tab, offer the link in a notification */
    openIn(win, url) {
        if (win && !win.closed) {
            win.opener = null;
            win.location.href = url;
        } else {
            this.toast("success", "Your dashboard is ready to open", "Your browser blocked the new tab.", {
                href: url,
                label: "Open dashboard",
            });
        }
    }

    /** Renew Plan (expired or cancelled paid plan): open the Odoo page, where the payment is made */
    openRenew() {
        const win = window.open(AIOA_RENEW_URL, "_blank", "noopener");
        if (!win) {
            this.toast("success", "Your renewal page is ready to open", "Your browser blocked the new tab.", {
                href: AIOA_RENEW_URL,
                label: "Open Odoo page",
            });
        }
    }

    showDashboardError(err) {
        const reason = err instanceof TypeError ? "Please check your connection." : (err && err.message) || "";
        this.toast("error", "Could not open the dashboard", (reason ? reason + " " : "") + "Please try again.");
    }

    /**
     * The dashboard sign-in link ("manage_domain" from check-website) is asked for only when the
     * Dashboard or Renew Plan button is clicked, never when the page loads. A new tab is opened inside the click, so
     * popup blockers allow it; it shows "Opening…" while the link is requested, then goes there.
     */
    openDashboard(button) {
        const win = window.open("", "_blank");
        if (win) {
            try {
                win.document.title = "Opening dashboard…";
                win.document.body.style.cssText =
                    "font-family:system-ui,sans-serif;display:grid;place-items:center;min-height:90vh;color:#420083";
                win.document.body.textContent = "Opening your All in One Accessibility dashboard…";
            } catch {
                /* the new tab is not scriptable, the link still works */
            }
        }
        this.setBusy(button, true, "Opening…");

        route("getDashboardLink", { url: this.state.activeDomain })
            .then((result) => {
                const link = result && result.link;
                // Only ever open an https link
                if (!link || !/^https:\/\//i.test(link)) {
                    throw new Error((result && result.error) || "Unable to load the dashboard link.");
                }
                this.openIn(win, link);
            })
            .catch((err) => {
                if (win && !win.closed) {
                    win.close();
                }
                this.showDashboardError(err);
            })
            .finally(() => {
                if (!this.destroyed) {
                    this.setBusy(button, false);
                }
            });
    }
}
