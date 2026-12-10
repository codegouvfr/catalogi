// SPDX-FileCopyrightText: 2026 DINUM <floss@numerique.gouv.fr>
// SPDX-License-Identifier: MIT

/** Shared by RPC validation and rendering, including for legacy stored values. */
export function isHttpUrl(value: unknown): value is string {
    if (typeof value !== "string") return false;
    try {
        // No base: relative and protocol-relative URLs must not be accepted.
        const url = new URL(value);
        return url.protocol === "http:" || url.protocol === "https:";
    } catch {
        return false;
    }
}

const emailAddressPattern = /^[^\s@]+@[^\s@]+$/;

/** Links of a card attribute: a web page or one or more email addresses, never a script */
export function isCardLinkUrl(value: unknown): value is string {
    if (typeof value !== "string") return false;
    if (isHttpUrl(value)) return true;
    try {
        const url = new URL(value);
        if (url.protocol !== "mailto:") return false;
        // `mailto:a@b.fr,c@d.fr?subject=…`: the addresses are the path
        const addresses = decodeURIComponent(url.pathname).split(",");
        return addresses.every(address => emailAddressPattern.test(address.trim()));
    } catch {
        return false;
    }
}
