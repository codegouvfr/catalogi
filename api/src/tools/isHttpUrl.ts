// SPDX-FileCopyrightText: 2026 DINUM <floss@numerique.gouv.fr>
// SPDX-License-Identifier: MIT

import { z } from "zod";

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

const emailAddress = z.string().email();

/** Links of a card attribute: a web page or one or more email addresses, never a script */
export function isCardLinkUrl(value: unknown): value is string {
    if (typeof value !== "string") return false;
    try {
        const url = new URL(value);
        if (url.protocol === "https:") return true;
        if (url.protocol !== "mailto:") return false;
        // `mailto:a@b.fr,c@d.fr?subject=…`: the addresses are the path
        const addresses = decodeURIComponent(url.pathname).split(",");
        return addresses.every(address => emailAddress.safeParse(address.trim()).success);
    } catch {
        return false;
    }
}
