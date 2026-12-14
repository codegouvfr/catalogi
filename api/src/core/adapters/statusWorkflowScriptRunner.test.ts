// SPDX-FileCopyrightText: 2021-2026 DINUM <floss@numerique.gouv.fr>
// SPDX-FileCopyrightText: 2024-2026 Université Grenoble Alpes
// SPDX-License-Identifier: MIT

import { mkdtemp, readdir, rm, writeFile } from "fs/promises";
import { tmpdir } from "os";
import { join, resolve } from "path";
import { afterEach, describe, expect, it } from "vitest";
import type { CodeMeta } from "../../tools/codemeta";
import { makeStatusWorkflowScriptRunner } from "./statusWorkflowScriptRunner";

const currentStatus = {
    name: "published",
    changed: { time: "2026-01-01T00:00:00.000Z", changedByUserId: 1 }
} as const;

const codeMeta = {
    "@context": "CodeMeta V3",
    "@type": "SoftwareApplication",
    name: "Test software"
} as CodeMeta;

const makeNodeScript = (scriptBody: string) => `
let input = "";
process.stdin.setEncoding("utf8");
process.stdin.on("data", chunk => input += chunk);
process.stdin.on("end", () => {
    const { codeMeta, currentStatus } = JSON.parse(input);
    ${scriptBody}
});
`;

describe("status workflow script runner", () => {
    let scriptsDirectory: string | undefined;

    afterEach(async () => {
        if (scriptsDirectory) await rm(scriptsDirectory, { recursive: true, force: true });
        scriptsDirectory = undefined;
    });

    const createScriptsDirectory = async () => {
        scriptsDirectory = await mkdtemp(join(tmpdir(), "status-workflow-"));
        return scriptsDirectory;
    };

    it("lists supported script files and passes CodeMeta and status as JSON stdin", async () => {
        const directory = await createScriptsDirectory();
        await writeFile(
            join(directory, "evolve.cjs"),
            makeNodeScript(
                "process.stdout.write(JSON.stringify({ nextStatus: 'submitted', report: `${codeMeta.name}:${currentStatus.name}` }));"
            )
        );
        await writeFile(join(directory, "ignore.txt"), "not a script");
        await writeFile(
            join(directory, "python.py"),
            [
                "import json",
                "import sys",
                "request = json.load(sys.stdin)",
                "print(json.dumps({ 'nextStatus': 'published', 'report': request['codeMeta']['name'] }))"
            ].join("\n")
        );

        const runner = makeStatusWorkflowScriptRunner({ scriptsDirectory: directory });
        expect(await runner.listAvailableScripts()).toEqual(["evolve.cjs", "python.py"]);
        await expect(runner.run({ scriptName: "evolve.cjs", input: { codeMeta, currentStatus } })).resolves.toEqual({
            nextStatus: "submitted",
            report: "Test software:published"
        });
        await expect(runner.run({ scriptName: "python.py", input: { codeMeta, currentStatus } })).resolves.toEqual({
            nextStatus: "published",
            report: "Test software"
        });
    });

    it("rejects script names outside the customization script directory", async () => {
        const directory = await createScriptsDirectory();
        const runner = makeStatusWorkflowScriptRunner({ scriptsDirectory: directory });

        await expect(runner.run({ scriptName: "../outside.js", input: { codeMeta, currentStatus } })).rejects.toThrow(
            "script not found"
        );
        await expect(runner.run({ scriptName: "ignore.txt", input: { codeMeta, currentStatus } })).rejects.toThrow(
            "script not found"
        );
        expect(await readdir(directory)).toEqual([]);
    });

    it("rejects invalid script results and enforces the execution timeout", async () => {
        const directory = await createScriptsDirectory();
        await writeFile(
            join(directory, "invalid.js"),
            makeNodeScript("process.stdout.write(JSON.stringify({ nextStatus: 'unknown', report: 'no' }));")
        );
        await writeFile(join(directory, "slow.js"), "setTimeout(() => {}, 5000);");
        const runner = makeStatusWorkflowScriptRunner({ scriptsDirectory: directory, timeoutMs: 100 });

        await expect(runner.run({ scriptName: "invalid.js", input: { codeMeta, currentStatus } })).rejects.toThrow(
            "returned an invalid result"
        );
        await expect(runner.run({ scriptName: "slow.js", input: { codeMeta, currentStatus } })).rejects.toThrow(
            "failed"
        );
    });

    it.each(["advance-status.js", "advance-status.py"])(
        "%s advances draft and submitted statuses to the next step",
        async scriptName => {
            const runner = makeStatusWorkflowScriptRunner({
                scriptsDirectory: resolve(__dirname, "../../customization/status-workflow")
            });

            await expect(
                runner.run({
                    scriptName,
                    input: { codeMeta, currentStatus: { ...currentStatus, name: "draft" } }
                })
            ).resolves.toMatchObject({ nextStatus: "submitted" });
            await expect(
                runner.run({
                    scriptName,
                    input: { codeMeta, currentStatus: { ...currentStatus, name: "submitted" } }
                })
            ).resolves.toMatchObject({ nextStatus: "published" });
            await expect(
                runner.run({
                    scriptName,
                    input: { codeMeta, currentStatus: { ...currentStatus, name: "published" } }
                })
            ).resolves.toMatchObject({ nextStatus: "published" });
        }
    );
});
