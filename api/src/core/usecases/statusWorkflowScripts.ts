// SPDX-FileCopyrightText: 2021-2026 DINUM <floss@numerique.gouv.fr>
// SPDX-FileCopyrightText: 2024-2026 Université Grenoble Alpes
// SPDX-License-Identifier: MIT

import type { StatusWorkflowScriptRunner } from "../ports/StatusWorkflowScriptRunner";
import type { DbApiV2 } from "../ports/DbApiV2";
import { softwareDetailsToCodeMeta } from "../../tools/codemeta";
import type { SoftwareDetail } from "./readWriteSillData";
import { SoftwareNotFoundError } from "./softwareErrors";

export type StatusWorkflowScriptsUseCases = {
    listAvailableScripts: () => Promise<string[]>;
    run: (params: { scriptName: string; softwareIds: number[]; userId: number; isAdmin: boolean }) => Promise<void>;
};

export class StatusWorkflowScriptNotFoundError extends Error {
    constructor(scriptName: string) {
        super(`Status workflow script not found: ${scriptName}`);
        this.name = "StatusWorkflowScriptNotFoundError";
    }
}

export class StatusWorkflowBatchError extends Error {
    constructor(readonly failures: Array<{ softwareId: number; error: unknown }>) {
        super(`Status workflow failed for software IDs: ${failures.map(({ softwareId }) => softwareId).join(", ")}`);
        this.name = "StatusWorkflowBatchError";
    }
}

export const makeStatusWorkflowScripts = (params: {
    getSoftwareDetails: (softwareId: number) => Promise<SoftwareDetail | undefined>;
    changeCatalogStatus: DbApiV2["software"]["changeCatalogStatus"];
    scriptRunner: StatusWorkflowScriptRunner;
}): StatusWorkflowScriptsUseCases => ({
    listAvailableScripts: params.scriptRunner.listAvailableScripts,
    run: async ({ scriptName, softwareIds, userId }) => {
        const availableScripts = await params.scriptRunner.listAvailableScripts();
        if (!availableScripts.includes(scriptName)) {
            throw new StatusWorkflowScriptNotFoundError(scriptName);
        }

        const failures: StatusWorkflowBatchError["failures"] = [];
        for (const softwareId of softwareIds) {
            try {
                const softwareDetails = await params.getSoftwareDetails(softwareId);
                if (!softwareDetails) throw new SoftwareNotFoundError();

                const result = await params.scriptRunner.run({
                    scriptName,
                    input: {
                        codeMeta: softwareDetailsToCodeMeta(softwareDetails),
                        currentStatus: softwareDetails.status
                    }
                });

                await params.changeCatalogStatus({
                    softwareId,
                    statusName: result.nextStatus,
                    reason: result.report,
                    time: new Date().toISOString(),
                    changedByUserId: userId
                });
            } catch (error) {
                failures.push({ softwareId, error });
            }
        }

        if (failures.length > 0) throw new StatusWorkflowBatchError(failures);
    }
});
