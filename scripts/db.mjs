// SPDX-FileCopyrightText: 2021-2026 DINUM <floss@numerique.gouv.fr>
// SPDX-FileCopyrightText: 2024-2026 Université Grenoble Alpes
// SPDX-License-Identifier: MIT

// Local database helper: pnpm db <init|switch|copy|import|list> [args]
// - init <name>            create the database (if missing) and run the api migrations on it
// - switch <name>          point the app (.env DATABASE_URL) at the given database
// - copy <from> <to>       copy database `from` into `to` (overwrites `to`)
// - import <file> <name>    import a pg_dump file (plain SQL or -Fc custom) into `to` (overwrites)
// - dump <name> [file]     dump database `name` to a file (default dumps/<name>-<timestamp>.sql,
//                          .dump with --custom; plain .sql, or custom -Fc with --custom)
// - apply <file> [name]     run a .sql file on database `name` (default: current database)
// - current                show the database currently used by the app (.env DATABASE_URL)
// - list                   list databases

import { execFileSync } from "node:child_process";
import { readFileSync, writeFileSync, openSync, readSync, closeSync, mkdirSync, existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";

const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const composeFile = path.join(rootDir, "docker-compose.resources.yml");
const envPath = path.join(rootDir, ".env");

const env = readFileSync(envPath, "utf8");
const databaseUrl = (env.match(/^DATABASE_URL=(.*)$/m) ?? [])[1];
if (!databaseUrl) {
    console.error("DATABASE_URL not found in .env");
    process.exit(1);
}
const url = new URL(databaseUrl);
const host = url.hostname;
const port = url.port || "5432";
const user = url.username;
const password = url.password;

const psql = (db, args, input) =>
    execFileSync(
        "docker",
        [
            "compose",
            "-f",
            composeFile,
            "exec",
            "-T",
            "-e",
            `PGPASSWORD=${password}`,
            "postgres",
            "psql",
            "-h",
            "localhost",
            "-U",
            user,
            "-d",
            db,
            ...args
        ],
        { input, stdio: ["pipe", "pipe", "inherit"] }
    ).toString();

const isCustomFormatDump = filePath => {
    // pg_dump -Fc files start with the magic "PGDMP".
    const fd = openSync(filePath, "r");
    const buf = Buffer.alloc(5);
    readSync(fd, buf, 0, 5, 0);
    closeSync(fd);
    return buf.toString("latin1") === "PGDMP";
};

const pgRestore = (db, filePath) => {
    // docker compose exec does not forward stdin reliably: copy the dump
    // into the container, restore it, then remove it.
    const containerPath = `/tmp/db-import-${Date.now()}.dump`;
    execFileSync("docker", [
        "compose",
        "-f",
        composeFile,
        "cp",
        filePath,
        `postgres:${containerPath}`
    ]);
    try {
        execFileSync(
            "docker",
            [
                "compose",
                "-f",
                composeFile,
                "exec",
                "-T",
                "-e",
                `PGPASSWORD=${password}`,
                "postgres",
                "pg_restore",
                "-h",
                "localhost",
                "-U",
                user,
                "--no-owner",
                "--no-privileges",
                "-d",
                db,
                containerPath
            ],
            { stdio: ["ignore", "pipe", "inherit"] }
        );
    } finally {
        execFileSync("docker", [
            "compose",
            "-f",
            composeFile,
            "exec",
            "-T",
            "postgres",
            "rm",
            "-f",
            containerPath
        ]);
    }
};

const pgDump = (db, args = []) =>
    execFileSync(
        "docker",
        [
            "compose",
            "-f",
            composeFile,
            "exec",
            "-T",
            "-e",
            `PGPASSWORD=${password}`,
            "postgres",
            "pg_dump",
            "-h",
            "localhost",
            "-U",
            user,
            "--no-owner",
            ...args,
            db
        ],
        { maxBuffer: 1024 * 1024 * 1024 }
    );

const assertDbName = name => {
    if (name === undefined) {
        console.error("Missing database name. Run `pnpm db` for usage.");
        process.exit(1);
    }
    if (!/^[a-zA-Z0-9_]+$/.test(name)) {
        console.error(`Invalid database name: ${name}`);
        process.exit(1);
    }
};

const migrate = name => {
    console.log(`Running api migrations on ${name}…`);
    execFileSync(
        "pnpm",
        ["migrate", "latest"],
        {
            cwd: path.join(rootDir, "api"),
            stdio: "inherit",
            env: {
                ...process.env,
                DATABASE_URL: `postgresql://${user}:${password}@${host}:${port}/${name}`
            }
        }
    );
};

const [command, ...args] = process.argv.slice(2);

switch (command) {
    case "apply": {
        const [file, nameArg] = args;
        if (file === undefined) {
            console.error("Missing sql file. Run `pnpm db` for usage.");
            process.exit(1);
        }
        const name = nameArg ?? url.pathname.replace(/^\//, "");
        assertDbName(name);
        const filePath = path.resolve(rootDir, file);
        if (!existsSync(filePath)) {
            console.error(`File not found: ${filePath}`);
            process.exit(1);
        }
        console.log(`Applying ${file} on ${name}…`);
        psql(name, ["-v", "ON_ERROR_STOP=1"], readFileSync(filePath));
        console.log(`Done: ${file} applied on ${name}.`);
        break;
    }
    case "current": {
        console.log(url.pathname.replace(/^\//, ""));
        break;
    }
    case "list": {
        console.log(psql("postgres", ["-t", "-c", "SELECT datname FROM pg_database WHERE datistemplate = false ORDER BY datname"]));
        break;
    }
    case "init": {
        const [name] = args;
        assertDbName(name);
        try {
            psql("postgres", ["-c", `CREATE DATABASE ${name}`]);
            console.log(`Database ${name} created.`);
        } catch {
            console.log(`Database ${name} already exists.`);
        }
        migrate(name);
        break;
    }
    case "switch": {
        const [name] = args;
        assertDbName(name);
        const next = databaseUrl.replace(/\/[^/]+$/, `/${name}`);
        writeFileSync(
            envPath,
            env.replace(/^DATABASE_URL=.*$/m, `DATABASE_URL=${next}`)
        );
        console.log(`DATABASE_URL in .env now points to ${name}. Restart the dev servers to apply.`);
        break;
    }
    case "copy": {
        const [from, to] = args;
        assertDbName(from);
        assertDbName(to);
        if (from === to) {
            console.error("from and to must differ");
            process.exit(1);
        }
        console.log(`Copying ${from} → ${to} (${to} is overwritten)…`);
        psql("postgres", ["-c", `DROP DATABASE IF EXISTS ${to} WITH (FORCE)`]);
        psql("postgres", ["-c", `CREATE DATABASE ${to}`]);
        psql(to, ["-q"], pgDump(from));
        console.log(`Done: ${to} now mirrors ${from}.`);
        break;
    }
    case "import": {
        const [file, name] = args;
        if (file === undefined) {
            console.error("Missing dump file. Run `pnpm db` for usage.");
            process.exit(1);
        }
        assertDbName(name);
        const filePath = path.resolve(rootDir, file);
        if (!readFileSync(filePath)) {
            console.error(`File not found: ${filePath}`);
            process.exit(1);
        }
        console.log(`Importing ${file} into ${name} (${name} is overwritten)…`);
        psql("postgres", ["-c", `DROP DATABASE IF EXISTS ${name} WITH (FORCE)`]);
        psql("postgres", ["-c", `CREATE DATABASE ${name}`]);
        if (isCustomFormatDump(filePath)) {
            pgRestore(name, filePath);
        } else {
            psql(name, ["-q", "-v", "ON_ERROR_STOP=0"], readFileSync(filePath));
        }
        console.log(`Done: ${name} now contains the dump. Switch with: pnpm db switch ${name}`);
        break;
    }
    case "dump": {
        const flags = args.filter(arg => arg.startsWith("--"));
        const [name, fileArg] = args.filter(arg => !arg.startsWith("--"));
        assertDbName(name);
        const custom = flags.includes("--custom");
        const file =
            fileArg ??
            `dumps/${name}-${new Date().toISOString().replace(/[:T]/g, "-").slice(0, 19)}${custom ? ".dump" : ".sql"}`;
        mkdirSync(path.dirname(path.resolve(rootDir, file)), { recursive: true });
        const filePath = path.resolve(rootDir, file);
        console.log(`Dumping ${name} → ${file}${custom ? " (custom format)" : " (plain SQL)"}…`);
        const out = execFileSync(
            "docker",
            [
                "compose",
                "-f",
                composeFile,
                "exec",
                "-T",
                "-e",
                `PGPASSWORD=${password}`,
                "postgres",
                "pg_dump",
                "-h",
                "localhost",
                "-U",
                user,
                "--no-owner",
                ...(custom ? ["-Fc"] : []),
                name
            ],
            { maxBuffer: 1024 * 1024 * 1024 * 4 }
        );
        writeFileSync(filePath, out);
        console.log(`Done: ${filePath}`);
        break;
    }
    default:
        console.log(`Usage:
  pnpm db list
  pnpm db init <name>            create database + run api migrations
  pnpm db switch <name>          point .env DATABASE_URL at <name>
  pnpm db copy <from> <to>       copy database (overwrites <to>)
  pnpm db import <file> <name>  import a pg_dump file (plain SQL or -Fc custom) into <name>
  pnpm db dump <name> [file] [--custom]  dump database (default dumps/<name>-<timestamp>.sql)
  pnpm db apply <file> [name]  run a .sql file on <name> (default: current database)
  pnpm db current            show the database currently used by the app`);
        if (command !== undefined) process.exit(1);
}
