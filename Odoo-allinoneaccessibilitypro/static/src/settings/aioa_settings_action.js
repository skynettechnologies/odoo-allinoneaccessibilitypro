/** @odoo-module **/
/**
 * ---------------------------------------------------------------------------
 * All in One Accessibility - settings page (Odoo client action)
 * ---------------------------------------------------------------------------
 * Client action "odoo_allinoneaccessibilitypro.settings" (views/aioa_settings_action.xml),
 * opened from the "All in One Accessibility" app and from Website > Settings.
 *
 * Renders the settings page of the reference code (aioa_settings_action.xml)
 * and hands it to AioaSettingsPage (aioa_page.js), which loads the widget
 * settings of the website from Skynet Technologies, registers a new website
 * for the free widget once, and saves the changes.
 *
 * Which website: the domains of the Odoo websites (Website > Configuration >
 * Settings > Domain). With several, a picker shows in the header. Without any
 * domain set, the hostname Odoo is opened on is used (like the reference
 * code without ?url=).
 */

import { Component, onMounted, onWillStart, onWillUnmount, useRef } from "@odoo/owl";
import { cookie } from "@web/core/browser/cookie";
import { registry } from "@web/core/registry";
import { useService } from "@web/core/utils/hooks";
import { session } from "@web/session";
import {
    AIOA_DEFAULT_COLOR,
    AIOA_ICON_SIZES,
    AIOA_ICON_TYPE_COUNT,
    AIOA_LOGO_PATH,
    AIOA_POSITIONS,
    AIOA_PRESET_COLORS,
    AIOA_UPGRADE_URL,
    DOMAIN_RE,
    aioaSlug,
    iconUrl,
    normalizeDomain,
} from "./aioa_config";
import { AioaSettingsPage } from "./aioa_page";

const STORAGE_WEBSITE = "aioa-website-picked";

/** CSS value as plain text, never localized ("0.5", not "0,5") */
function cssNumber(value) {
    return String(Number(value));
}

export class AioaSettingsAction extends Component {
    static template = "odoo_allinoneaccessibilitypro.SettingsPage";

    // Odoo 17: action components get action, actionId, updateActionState, className, ...
    static props = ["*"];

    setup() {
        // Owl 2: services and refs are set up in setup()
        this.root = useRef("root");
        this.orm = useService("orm");
        this.notification = useService("notification");
        // Odoo 17: signed-in user from the "user" service (session as fallback)
        const userService = useService("user");
        this.userId = (userService && userService.userId) || session.uid || (session.user_id && session.user_id[0]) || false;
        this.userName = (userService && userService.name) || session.name || "";

        // Light / dark: follow Odoo
        this.theme = cookie.get("color_scheme") === "dark" ? "dark" : "light";

        this.cfg = {
            defaultColor: AIOA_DEFAULT_COLOR,
            logoPath: AIOA_LOGO_PATH,
            upgradeUrl: AIOA_UPGRADE_URL,
        };
        this.defaultIcon = iconUrl("aioa-icon-type-1");

        // (id, label, locked on the free plan) - printed in the free plan order
        this.tabs = [
            { id: "appearance", label: "Appearance Design", locked: false },
            { id: "paid", label: "Paid Features", locked: true },
            { id: "score", label: "Accessibility Score", locked: true },
        ];
        // Regular Size (0, 2 columns of tiles) / Oversize (1, desktop only, 3 columns)
        this.widgetSizes = [
            { value: "0", id: "edit-widget-size-regularsize", label: "Regular Size", mod: "is-regular", tiles: [1, 2, 3, 4, 5, 6], note: false },
            { value: "1", id: "edit-widget-size-oversize", label: "Oversize", mod: "is-over", tiles: [1, 2, 3, 4, 5, 6, 7, 8, 9], note: true },
        ];
        this.positions = AIOA_POSITIONS.map((pos) =>
            pos
                ? { value: pos[0], label: pos[1], gx: cssNumber(pos[2]), gy: cssNumber(pos[3]), slug: aioaSlug(pos[0]) }
                : null
        );
        this.iconTypes = Array.from({ length: AIOA_ICON_TYPE_COUNT }, (_, i) => ({
            n: i + 1,
            value: "aioa-icon-type-" + (i + 1),
            url: iconUrl("aioa-icon-type-" + (i + 1)),
        }));
        this.iconSizes = AIOA_ICON_SIZES.map(([value, label, diameter]) => ({
            value,
            label,
            diameter,
            slug: aioaSlug(value),
        }));
        this.presetColors = AIOA_PRESET_COLORS.map(([hex, name]) => ({ hex, name }));

        this.sites = []; // [{domain, label}] websites with a usable domain
        this.domain = ""; // website to load first
        this.admin = { name: this.userName, email: "" };

        onWillStart(() => this.loadOdooContext());
        onMounted(() => {
            this.page = new AioaSettingsPage(this.root.el, {
                domain: this.domain,
                // First website (by sequence) with a domain, or the host when none has one
                primaryDomain: this.sites.length ? this.sites[0].domain : this.domain,
                admin: this.admin,
                orm: this.orm,
                notification: this.notification,
            });
            this.page.start();
        });
        onWillUnmount(() => this.page?.destroy());
    }

    /**
     * Websites and the signed-in admin. Nothing here is required: on any error
     * the page falls back to the hostname Odoo is opened on and to
     * no-reply@<website> for a new registration.
     */
    async loadOdooContext() {
        const [websites, users] = await Promise.all([
            this.orm.searchRead("website", [], ["name", "domain"]).catch(() => []),
            this.userId ? this.orm.read("res.users", [this.userId], ["name", "email"]).catch(() => []) : [],
        ]);

        if (users.length) {
            this.admin = { name: users[0].name || this.admin.name, email: users[0].email || "" };
        }

        const seen = new Set();
        for (const website of websites) {
            const domain = normalizeDomain(website.domain);
            if (DOMAIN_RE.test(domain) && !seen.has(domain)) {
                seen.add(domain);
                this.sites.push({ domain, label: website.name ? website.name + " (" + domain + ")" : domain });
            }
        }

        const host = normalizeDomain(window.location.hostname);
        if (!this.sites.length) {
            // No website domain set in Odoo: the host Odoo runs on (may be invalid, e.g. an IP address;
            // the page then says that a valid domain is required)
            this.domain = host;
            return;
        }

        let picked = "";
        try {
            picked = window.localStorage.getItem(STORAGE_WEBSITE) || "";
        } catch {
            picked = "";
        }
        const has = (domain) => this.sites.some((site) => site.domain === domain);
        this.domain = has(picked) ? picked : has(host) ? host : this.sites[0].domain;
    }
}

registry.category("actions").add("odoo_allinoneaccessibilitypro.settings", AioaSettingsAction);
