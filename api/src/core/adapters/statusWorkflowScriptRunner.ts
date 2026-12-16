// SPDX-FileCopyrightText: 2021-2026 DINUM <floss@numerique.gouv.fr>
// SPDX-FileCopyrightText: 2024-2026 Université Grenoble Alpes
// SPDX-License-Identifier: MIT

import { execFile } from "child_process";
import { lstat, readdir } from "fs/promises";
import { basename, dirname, extname, relative, resolve, sep } from "path";
import { z } from "zod";
import { softwareCatalogueStatusNames } from "./dbApi/kysely/kysely.database";
import type {
    StatusWorkflowScriptInput,
    StatusWorkflowScriptOutput,
    StatusWorkflowScriptRunner
} from "../ports/StatusWorkflowScriptRunner";

const scriptOutputSchema = z
    .object({
        nextStatus: z.enum(softwareCatalogueStatusNames),
        report: z.string()
    })
    .strict();

const scriptExtensions = new Set([".js", ".cjs", ".mjs", ".py"]);
const maxOutputBytes = 1024 * 1024;
const defaultTimeoutMs = 30_000;

const isNodeErrorWithCode = (error: unknown, code: string): error is NodeJS.ErrnoException =>
    error instanceof Error && "code" in error && error.code === code;

const executeScript = (params: {
    executable: string;
    args: string[];
    cwd: string;
    scriptName: string;
    input: StatusWorkflowScriptInput;
    timeoutMs: number;
}): Promise<string> =>
    new Promise((resolvePromise, rejectPromise) => {
        const child = execFile(
            params.executable,
            params.args,
            {
                cwd: params.cwd,
                encoding: "utf8",
                maxBuffer: maxOutputBytes,
                timeout: params.timeoutMs,
                windowsHide: true
            },
            (error, stdout, stderr) => {
                if (error) {
                    rejectPromise(
                        new Error(
                            `Status workflow script "${params.scriptName}" failed: ${stderr.trim() || error.message}`,
                            { cause: error }
                        )
                    );
                    return;
                }

                resolvePromise(stdout);
            }
        );

        child.stdin?.on("error", rejectPromise);
        child.stdin?.end(JSON.stringify(params.input));
    });

export const makeStatusWorkflowScriptRunner = (params?: {
    scriptsDirectory?: string;
    timeoutMs?: number;
    pythonExecutable?: string;
}): StatusWorkflowScriptRunner => {
    const scriptsDirectory = resolve(
        params?.scriptsDirectory ?? resolve(__dirname, "../../customization/status-workflow")
    );
    const timeoutMs = params?.timeoutMs ?? defaultTimeoutMs;
    const pythonExecutable = params?.pythonExecutable ?? "python3";

    const listAvailableScripts = async (): Promise<string[]> => {
        let entries;
        try {
            entries = await readdir(scriptsDirectory, { withFileTypes: true });
        } catch (error) {
            if (isNodeErrorWithCode(error, "ENOENT")) return [];
            throw error;
        }

        return entries
            .filter(entry => entry.isFile() && scriptExtensions.has(extname(entry.name).toLowerCase()))
            .map(entry => entry.name)
            .sort();
    };

    const resolveScriptPath = async (scriptName: string): Promise<string> => {
        if (basename(scriptName) !== scriptName || !scriptExtensions.has(extname(scriptName).toLowerCase())) {
            throw new Error(`Status workflow script not found: ${scriptName}`);
        }

        const scriptPath = resolve(scriptsDirectory, scriptName);
        const relativePath = relative(scriptsDirectory, scriptPath);
        if (relativePath === ".." || relativePath.startsWith(`..${sep}`)) {
            throw new Error(`Status workflow script not found: ${scriptName}`);
        }

        try {
            if (!(await lstat(scriptPath)).isFile()) throw new Error(`Status workflow script not found: ${scriptName}`);
        } catch (error) {
            if (isNodeErrorWithCode(error, "ENOENT"))
                throw new Error(`Status workflow script not found: ${scriptName}`);
            throw error;
        }

        return scriptPath;
    };

    const run = async ({
        scriptName,
        input
    }: {
        scriptName: string;
        input: StatusWorkflowScriptInput;
    }): Promise<StatusWorkflowScriptOutput> => {
        const scriptPath = await resolveScriptPath(scriptName);
        const extension = extname(scriptName).toLowerCase();
        const executable = extension === ".py" ? pythonExecutable : process.execPath;
        const stdout = await executeScript({
            executable,
            args: [scriptPath],
            cwd: dirname(scriptPath),
            scriptName,
            input,
            timeoutMs
        });

        let parsedOutput: unknown;
        try {
            parsedOutput = JSON.parse(stdout);
        } catch (error) {
            throw new Error(`Status workflow script "${scriptName}" did not write valid JSON to stdout`, {
                cause: error
            });
        }

        const result = scriptOutputSchema.safeParse(parsedOutput);
        if (!result.success) {
            throw new Error(
                `Status workflow script "${scriptName}" returned an invalid result: ${result.error.message}`
            );
        }

        return result.data;
    };

    return { listAvailableScripts, run };
};
