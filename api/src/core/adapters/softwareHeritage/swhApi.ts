// SPDX-FileCopyrightText: 2021-2026 DINUM <floss@numerique.gouv.fr>
// SPDX-FileCopyrightText: 2024-2026 Université Grenoble Alpes
// SPDX-License-Identifier: MIT

import { userAgentHeaders } from "../checkHttpConnection";

const SWH_API_BASE = "https://archive.softwareheritage.org/api/1";

type OriginSearchResult = {
    id: number;
    url: string;
};

type ExtrinsicMetadata = {
    format: string;
    metadata: Record<string, unknown>;
};

/**
 * Search SWH origins by URL pattern (exact match preferred).
 */
export const searchOriginByUrl = async (url: string, signal?: AbortSignal): Promise<OriginSearchResult[]> => {
    const params = new URLSearchParams({ url_pattern: url, limit: "5" });
    const response = await fetch(`${SWH_API_BASE}/origin/search/?${params}`, {
        headers: userAgentHeaders,
        signal
    });
    if (!response.ok) throw new Error(`SWH origin search failed with status ${response.status}`);
    return (await response.json()) as OriginSearchResult[];
};

/**
 * Fetch extrinsic metadata (CodeMeta JSON-LD) for an origin URL.
 * Returns the raw CodeMeta object if present, undefined otherwise.
 */
export const getExtrinsicMetadata = async (
    originUrl: string,
    signal?: AbortSignal
): Promise<Record<string, unknown> | undefined> => {
    const encoded = encodeURIComponent(originUrl);
    const response = await fetch(`${SWH_API_BASE}/extrinsic-metadata/origin/${encoded}/?format=json`, {
        headers: { ...userAgentHeaders, Accept: "application/json" },
        signal
    });
    if (response.status === 404) return undefined;
    if (!response.ok) throw new Error(`SWH extrinsic metadata failed with status ${response.status}`);

    const results = (await response.json()) as ExtrinsicMetadata[];
    // Prefer CodeMeta format; fall back to the first entry.
    const codemeta = results.find(r => r.format.includes("codemeta")) ?? results[0];
    return codemeta?.metadata;
};

/**
 * Get the latest visit of an origin — gives the snapshot and last archival date.
 */
export const getLatestOriginVisit = async (
    originUrl: string,
    signal?: AbortSignal
): Promise<{ date: string; snapshot: string } | undefined> => {
    const encoded = encodeURIComponent(originUrl);
    const response = await fetch(`${SWH_API_BASE}/origin/${encoded}/visit/latest/`, {
        headers: userAgentHeaders,
        signal
    });
    if (response.status === 404) return undefined;
    if (!response.ok) throw new Error(`SWH latest visit failed with status ${response.status}`);

    const visit = (await response.json()) as { date?: string; snapshot?: string };
    if (!visit.date || !visit.snapshot) return undefined;
    return { date: visit.date, snapshot: visit.snapshot };
};
