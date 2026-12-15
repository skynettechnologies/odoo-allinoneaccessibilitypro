/** @odoo-module **/
/**
 * ---------------------------------------------------------------------------
 * All in One Accessibility - configuration
 * ---------------------------------------------------------------------------
 * Every fixed value of the settings page, with the same names as the
 * reference code (aioa/config.py, app/config.php: AIOA_*). Used by the API
 * router (aioa_router.js), the page controller (aioa_page.js) and the OWL
 * template (aioa_settings_action.xml).
 *
 * This is a data module (no Python), so the Skynet Technologies APIs are
 * called from the admin's browser, like the HTML version of the reference
 * code. Every Skynet endpoint answers browsers with
 * Access-Control-Allow-Origin: *.
 */

// ---------- Skynet Technologies API ----------

// Base URL of the API that stores widget registrations and settings
export const AIOA_API_BASE = "https://ada.skynettechnologies.us/api/";

// Platform sent to the API when a website is registered
export const AIOA_PLATFORM = "OdooPro";

// Plan sent to add-user-domain when a new website is registered. These are the paid-plan
// values of the Odoo paid module (package_type "small-site", price "250", is_free_widget "0").
export const AIOA_PACKAGE_TYPE = "large-site";
export const AIOA_PACKAGE_PRICE = "999";
export const AIOA_IS_FREE_WIDGET = "0";

// Plan details of a website (paid plans). Its "manage_domain" is the dashboard sign-in
// link opened by the "Dashboard" and "Renew Plan" buttons. POST "domain" (plain, not base64).
export const AIOA_CHECK_WEBSITE_API = "https://ada.skynettechnologies.us/check-website";

// EU check: the browser calls it once, only before a new website is registered. Its "in_eu"
// sets no_required_eu for add-user-domain: in_eu true -> 0 (EU), otherwise 1 (not EU).
export const AIOA_GEO_API = "https://ipapi.co/json";

// Saving: widget-setting-update-platform, called straight from the browser
export const AIOA_UPDATE_API = AIOA_API_BASE + "widget-setting-update-platform";

// "Renew Plan" destination for an expired or cancelled paid plan. Payment of this paid module is
// handled by Odoo, so the button opens the module's Odoo Apps page (not the Skynet dashboard),
// where "Add to Cart" is. Odoo 20.0 is not published yet, so this points to 19.0 for now:
// change 19.0 to 20.0 in the URL once the 20.0 version is live.
export const AIOA_RENEW_URL = "https://apps.odoo.com/apps/modules/19.0/Odoo-allinoneaccessibilitypro";

// "Upgrade to Paid Plan" destination
export const AIOA_UPGRADE_URL = "https://ada.skynettechnologies.us/trial-subscription";

// Seconds before a Skynet API call gives up
export const AIOA_HTTP_TIMEOUT = 30;

// ---------- SkynetAccessibility Scanner API (Accessibility Score tab) ----------

// Scan results of a domain. No trailing slash: ".../details/" answers with a 301 redirect.
export const AIOA_SCAN_API = "https://skynetaccessibilityscan.com/api/ada-scanner/domain/details";

// Language of the scan texts
export const AIOA_SCAN_LANG = "en";

// Score label by minimum score (checked from the top): [minimum score, level, label]
export const AIOA_SCORE_LEVELS = [
    [85, "compliant", "Compliant"],
    [50, "semi", "Semi Compliant"],
    [0, "not", "Not Compliant"],
];

// ---------- Widget options ----------

// Folder that holds the widget icons (aioa-icon-type-1.svg ... aioa-icon-type-29.svg)
export const AIOA_ICON_BASE = "/odoo_allinoneaccessibilitypro/static/src/img/icons/";

// Number of icon types offered in the "Icon type" section
export const AIOA_ICON_TYPE_COUNT = 29;

// Default widget color (hex without "#")
export const AIOA_DEFAULT_COLOR = "420083";

// Widget positions laid out as a 3 x 3 grid:
// [value sent to the API, label, horizontal 0 / .5 / 1, vertical 0 / .5 / 1].
// null is the center cell that shows the "Your website" / "Mobile view" preview.
// Older saves may hold "middel_left" / "middel_right"; they load as the same cell.
export const AIOA_POSITIONS = [
    ["top_left", "Top left", 0, 0],
    ["top_center", "Top center", 0.5, 0],
    ["top_right", "Top right", 1, 0],
    ["middle_left", "Middle left", 0, 0.5],
    null,
    ["middle_right", "Middle right", 1, 0.5],
    ["bottom_left", "Bottom left", 0, 1],
    ["bottom_center", "Bottom center", 0.5, 1],
    ["bottom_right", "Bottom right", 1, 1],
];

// Icon sizes for desktop: [value sent to the API, label, preview circle diameter in px]
export const AIOA_ICON_SIZES = [
    ["aioa-big-icon", "Big", 84],
    ["aioa-medium-icon", "Medium", 74],
    ["aioa-default-icon", "Default", 64],
    ["aioa-small-icon", "Small", 54],
    ["aioa-extra-small-icon", "Extra small", 44],
];

// Quick color presets shown under the color picker: [hex, name]
export const AIOA_PRESET_COLORS = [
    ["420083", "Purple (default)"],
    ["1D4ED8", "Blue"],
    ["0E7490", "Teal"],
    ["15803D", "Green"],
    ["B91C1C", "Red"],
    ["C2410C", "Orange"],
    ["BE185D", "Pink"],
    ["111827", "Charcoal"],
];

// ---------- Artwork ----------

// Accessibility figure used by the header logo and the upgrade banner (SVG path, 69 x 69 view box)
export const AIOA_LOGO_PATH =
    "M34.38,0A34.394,34.394,0,1,1,10.072,10.073,34.394,34.394,0,0,1,34.38,0Zm-.218,41.511-5,13.839a2.752,2.752,0,0,1-1.443,1.583A2.8,2.8,0,0,1,24,55.59a2.832,2.832,0,0,1-.1-2.149l3.491-9.667a14.235,14.235,0,0,0,.654-2.239,23.446,23.446,0,0,0,.3-2.361c.134-1.416.229-2.949.3-4.421s.125-2.9.163-4.08c.05-1.472-.346-1.567-1.527-1.846l-.25-.056-10.073-1.9a2.8,2.8,0,1,1,1.018-5.484L28.8,23.421c.431.039.85.09,1.293.14a32.187,32.187,0,0,0,4.017.3,45.275,45.275,0,0,0,5-.353c.5-.056.979-.118,1.455-.163l10.212-1.914a2.764,2.764,0,0,1,2.848,4.281v.034a2.8,2.8,0,0,1-1.8,1.169l-9.782,1.836c-.325.073-.615.125-.875.163-1.018.174-1.522.263-1.461,1.712.045,1.058.174,2.323.341,3.643.2,1.55.453,3.2.722,4.7a22.945,22.945,0,0,0,.559,2.546c.224.76.441,1.538.778,2.474l3.409,9.457a2.8,2.8,0,1,1-5.253,1.909l-5.02-13.814-.559-1.024-.559,1Zm.218-29.949a4.942,4.942,0,1,1-3.487,1.446,4.942,4.942,0,0,1,3.487-1.446ZM54.722,14.04a28.774,28.774,0,1,0,8.393,20.341A28.774,28.774,0,0,0,54.722,14.04Z";

// ---------- Odoo ----------

// ir.config_parameter keys written by the settings page and read by the website
// template (views/website_templates.xml) to pick the EU or the non-EU widget script:
// "<key>.<domain>" for each website and "<key>" as the fallback for any other host.
// The flag is no_required_eu from widget-settings: 0 = EU, 1 = not EU. Created at
// runtime (no XML record), so a module upgrade never resets them.
export const ICP_NO_REQUIRED_EU = "odoo_allinoneaccessibilitypro.no_required_eu";

// Widget token of the paid plan (returned by add-user-domain / widget-settings). Same
// per-website + fallback scheme as the EU flag; the website template appends it to the widget
// script URL as "&token=", which is what loads the paid widget instead of the free one.
export const ICP_TOKEN = "odoo_allinoneaccessibilitypro.token";

// Same key scheme: the query string of the widget loader (accessibility-loader.js) built from the
// saved settings, see buildWidgetQuery(). Read by the website template.
export const ICP_WIDGET_QUERY = "odoo_allinoneaccessibilitypro.widget_loader_query";

const LOADER_POSITIONS = [
    "top_left", "top_center", "top_right",
    "middle_left", "middle_right",
    "bottom_left", "bottom_center", "bottom_right",
];
const LOADER_ICON_SIZES = [
    "aioa-big-icon", "aioa-medium-icon", "aioa-default-icon", "aioa-small-icon", "aioa-extra-small-icon",
];

function loaderInt(value) {
    const number = Math.trunc(Number(String(value === null || value === undefined ? "" : value).trim()));
    return Number.isFinite(number) ? number : 0;
}

const loaderHas = (value) => value !== null && value !== undefined && String(value).trim() !== "";
const loaderPx = (value) => Math.min(Math.max(loaderInt(value), 0), 500); // exact position: 0 - 500 px

/**
 * Query string of the widget loader (accessibility-loader.js) for the settings `s` (widget-settings /
 * widget-setting-update-platform) and the paid-plan widget `token`. The loader reads these keys from its own <script src>, so every key
 * is sent, and exactly once:
 *   colorcode=%23420083&token=<paid token>&position=bottom_right&size=regular&icontype=aioa-icon-type-1&iconsize=aioa-default-icon
 * An exact position is sent as left|right + top|bottom and then no position:
 *   colorcode=%23420083&token=<paid token>&right=20&bottom=20&size=regular&...
 * Every value is checked and encoded, so only a harmless query string can come out of it.
 */
export function buildWidgetQuery(s, token) {
    s = s || {};

    // Color: 3 or 6 digit hex, sent as %23RRGGBB
    let color = String(s.widget_color_code || "").trim().replace(/^#/, "");
    if (/^[0-9a-f]{3}$/i.test(color)) {
        color = color.replace(/./g, (c) => c + c);
    }
    color = /^[0-9a-f]{6}$/i.test(color) ? color.toUpperCase() : AIOA_DEFAULT_COLOR;

    // Position: a preset, or exact offsets (right wins over left, bottom over top, as in the form)
    let position;
    if (loaderInt(s.is_widget_custom_position) === 1) {
        const right = loaderPx(s.widget_position_right);
        const left = loaderPx(s.widget_position_left);
        const bottom = loaderPx(s.widget_position_bottom);
        const top = loaderPx(s.widget_position_top);
        let x;
        if (right > 0) {
            x = ["right", right];
        } else if (left > 0) {
            x = ["left", left];
        } else if (loaderHas(s.widget_position_left) && !loaderHas(s.widget_position_right)) {
            x = ["left", 0];
        } else {
            x = ["right", 0];
        }
        let y;
        if (bottom > 0) {
            y = ["bottom", bottom];
        } else if (top > 0) {
            y = ["top", top];
        } else if (loaderHas(s.widget_position_top) && !loaderHas(s.widget_position_bottom)) {
            y = ["top", 0];
        } else {
            y = ["bottom", 0];
        }
        position = x[0] + "=" + x[1] + "&" + y[0] + "=" + y[1];
    } else {
        const preset = String(s.widget_position || "").trim().replace(/^middel_/, "middle_");
        position = "position=" + (LOADER_POSITIONS.includes(preset) ? preset : "bottom_right");
    }

    // Icon type: aioa-icon-type-1 ... aioa-icon-type-<count>
    let iconType = String(s.widget_icon_type || "").trim();
    const match = /^aioa-icon-type-(\d{1,3})$/.exec(iconType);
    if (!match || Number(match[1]) < 1 || Number(match[1]) > AIOA_ICON_TYPE_COUNT) {
        iconType = "aioa-icon-type-1";
    }

    // Icon size: an exact size in px (24 - 150), or a preset class
    const custom = loaderInt(s.widget_icon_size_custom);
    let iconSize;
    if (loaderInt(s.is_widget_custom_size) === 1 && custom >= 24 && custom <= 150) {
        iconSize = String(custom);
    } else {
        iconSize = String(s.widget_icon_size || "").trim();
        if (!LOADER_ICON_SIZES.includes(iconSize)) {
            iconSize = "aioa-default-icon";
        }
    }

    return (
        "colorcode=%23" + color +
        "&token=" + encodeURIComponent(String(token || "").trim()) +
        "&" + position +
        "&size=" + (loaderInt(s.widget_size) === 1 ? "oversize" : "regular") +
        "&icontype=" + encodeURIComponent(iconType) +
        "&iconsize=" + encodeURIComponent(iconSize)
    );
}

/** URL of the bundled icon file of an icon type, e.g. "aioa-icon-type-3" */
export function iconUrl(iconType) {
    return AIOA_ICON_BASE + (iconType || "aioa-icon-type-1") + ".svg";
}

/** Element id slug: "top_left" => "top-left", "aioa-extra-small-icon" => "extra-small" */
export function aioaSlug(value) {
    return String(value).replace("aioa-", "").replace("-icon", "").replace(/_/g, "-");
}

// ---------- Domain rules (the same as the reference's normalizeDomain / isValidDomain) ----------

// Website host: a domain name or "localhost", never an IP address
export const DOMAIN_RE =
    /^(?:localhost|(?=.{3,253}$)(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63})$/;

/** "https://www.Example.com/shop" -> "www.example.com" */
export function normalizeDomain(value) {
    return String(value || "")
        .trim()
        .toLowerCase()
        .replace(/^[a-z][a-z0-9+.-]*:\/\//, "") // scheme
        .replace(/[/?#].*$/, "") // path, query, hash
        .replace(/:\d+$/, "") // port
        .replace(/^\.+|\.+$/g, "");
}
