// SPDX-FileCopyrightText: 2021-2026 DINUM <floss@numerique.gouv.fr>
// SPDX-FileCopyrightText: 2024-2026 Université Grenoble Alpes
// SPDX-License-Identifier: MIT

import { describe, expect, it, vi } from "vitest";
import type { Status } from "../adapters/dbApi/kysely/kysely.database";
import type { DbApiV2 } from "../ports/DbApiV2";
import type { StatusWorkflowScriptRunner } from "../ports/StatusWorkflowScriptRunner";
import type { SoftwareDetail } from "./readWriteSillData";
import {
    StatusWorkflowBatchError,
    StatusWorkflowScriptNotFoundError,
    makeStatusWorkflowScripts
} from "./statusWorkflowScripts";

const currentStatus: Status = {
    name: "published",
    changed: { time: "2026-01-01T00:00:00.000Z", changedByUserId: 7 }
};

const makeSoftwareDetails = (id: number): SoftwareDetail => ({
    id,
    lastFetch: undefined,
    name: { en: "Example software" },
    description: { en: "A software description" },
    image: undefined,
    url: undefined,
    codeRepositoryUrl: undefined,
    softwareHelp: undefined,
    license: "MIT",
    latestVersion: undefined,
    keywords: [],
    programmingLanguages: [],
    applicationCategories: [],
    authors: [],
    providers: [],
    operatingSystems: {},
    runtimePlatforms: [],
    isLibreSoftware: true,
    referencePublications: [],
    identifiers: [],
    addedTime: "2026-01-01T00:00:00.000Z",
    updateTime: "2026-01-01T00:00:00.000Z",
    status: currentStatus,
    statusHistory: [],
    customAttributes: undefined,
    protections: undefined,
    userAndReferentCountByOrganization: {},
    similarSoftwares: [],
    externalId: undefined,
    sourceSlug: undefined,
    dataBySource: []
});

describe("status workflow scripts use case", () => {
    it("passes CodeMeta and current status, stores the report as the change reason, and continues after failures", async () => {
        const runScript = vi.fn(async (_params: Parameters<StatusWorkflowScriptRunner["run"]>[0]) => ({
            nextStatus: "submitted" as const,
            report: "<p>Analysis complete</p>"
        }));
        const changingStatus: Parameters<DbApiV2["software"]["changeCatalogStatus"]>[0][] = [];
        const changeStatus: DbApiV2["software"]["changeCatalogStatus"] = async params => {
            changingStatus.push(params);
            return {
                name: params.statusName,
                changed: { time: params.time, changedByUserId: params.changedByUserId }
            };
        };
        const statusWorkflowScripts = makeStatusWorkflowScripts({
            getSoftwareDetails: async softwareId => (softwareId === 2 ? undefined : makeSoftwareDetails(softwareId)),
            changeCatalogStatus: changeStatus,
            scriptRunner: {
                listAvailableScripts: async () => ["evolve.js"],
                run: runScript
            }
        });

        const runPromise = statusWorkflowScripts.run({
            scriptName: "evolve.js",
            softwareIds: [1, 2, 3],
            userId: 42,
            isAdmin: true
        });
        await expect(runPromise).rejects.toBeInstanceOf(StatusWorkflowBatchError);
        await expect(runPromise).rejects.toMatchObject({
            message: "Status workflow failed for software IDs: 2"
        });

        expect(runScript).toHaveBeenCalledTimes(2);
        expect(runScript).toHaveBeenCalledWith({
            scriptName: "evolve.js",
            input: {
                codeMeta: expect.objectContaining({ name: "Example software" }),
                currentStatus
            }
        });
        expect(changingStatus).toEqual([
            {
                softwareId: 1,
                statusName: "submitted",
                reason: "<p>Analysis complete</p>",
                time: expect.any(String),
                changedByUserId: 42,
                isAdmin: true
            },
            {
                softwareId: 3,
                statusName: "submitted",
                reason: "<p>Analysis complete</p>",
                time: expect.any(String),
                changedByUserId: 42,
                isAdmin: true
            }
        ]);
    });

    it("rejects a script name that is not available before processing software", async () => {
        const getSoftwareDetails = vi.fn(async () => makeSoftwareDetails(1));
        const scriptRunner: StatusWorkflowScriptRunner = {
            listAvailableScripts: async () => [],
            run: async () => ({ nextStatus: "submitted", report: "report" })
        };
        const statusWorkflowScripts = makeStatusWorkflowScripts({
            getSoftwareDetails,
            changeCatalogStatus: async () => currentStatus,
            scriptRunner
        });

        await expect(
            statusWorkflowScripts.run({ scriptName: "missing.js", softwareIds: [1], userId: 42, isAdmin: true })
        ).rejects.toBeInstanceOf(StatusWorkflowScriptNotFoundError);
        expect(getSoftwareDetails).not.toHaveBeenCalled();
    });
});
