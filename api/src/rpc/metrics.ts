// SPDX-FileCopyrightText: 2021-2026 DINUM <floss@numerique.gouv.fr>
// SPDX-FileCopyrightText: 2024-2026 Université Grenoble Alpes
// SPDX-License-Identifier: MIT

import type { Handler } from "express";
import client from "prom-client";

const register = client.register;
client.collectDefaultMetrics({ register });

const httpRequestDuration = new client.Histogram({
    name: "http_request_duration_seconds",
    help: "Duration of HTTP requests in seconds",
    labelNames: ["method", "route", "status_code"],
    buckets: [0.005, 0.01, 0.025, 0.05, 0.1, 0.25, 0.5, 1, 2.5, 5, 10],
    registers: [register]
});

const httpRequestTotal = new client.Counter({
    name: "http_requests_total",
    help: "Total number of HTTP requests",
    labelNames: ["method", "route", "status_code"],
    registers: [register]
});

// Normalize route paths to avoid high cardinality (e.g. /software/123 → /software/:id).
const normalizeRoute = (path: string): string => {
    return path.replace(/\/[0-9a-f]{8,}/gi, "/:id").replace(/\/\d+/g, "/:id");
};

export const httpMetricsMiddleware: Handler = (req, res, next) => {
    const end = httpRequestDuration.startTimer();
    res.on("finish", () => {
        const route = normalizeRoute(req.path);
        const labels = { method: req.method, route, status_code: String(res.statusCode) };
        end(labels);
        httpRequestTotal.inc(labels);
    });
    next();
};

export const metricsHandler: Handler = async (_req, res) => {
    res.set("Content-Type", register.contentType);
    res.send(await register.metrics());
};
