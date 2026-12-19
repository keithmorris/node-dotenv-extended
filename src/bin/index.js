/**
 * Created by Keith Morris on 4/26/17.
 *
 * This bin script is inspired by and borrows heavily from CrossEnv
 * https://github.com/kentcdodds/cross-env
 */

import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { config, loadSchema, resolveOptions } from '..';
import generateTypesFromSchema from '../utils/generate-types';
import parseCommand from '../utils/parse-command';

export const spawnCommand = (...spawnArgs) => spawn(...spawnArgs);
export const writeStdout = (value) => process.stdout.write(value);
export const writeStderr = (value) => process.stderr.write(value);
export const writeFile = (filePath, contents) => {
    fs.mkdirSync(path.dirname(filePath), { recursive: true });
    fs.writeFileSync(filePath, contents, 'utf8');
};

const needsDotenvQuotes = (value) => /[\s#="']/.test(value);

const escapeDotenvValue = (value) => {
    const str = String(value);
    if (!needsDotenvQuotes(str)) {
        return str;
    }
    const escaped = str
        .replace(/\\/g, '\\\\')
        .replace(/"/g, '\\"')
        .replace(/\n/g, '\\n')
        .replace(/\r/g, '\\r');
    return `"${escaped}"`;
};

const toDotenvString = (values) =>
    Object.keys(values)
        .map((key) => `${key}=${escapeDotenvValue(values[key])}`)
        .join('\n');

const escapeShellArg = (arg) => {
    const str = String(arg);
    if (/^[A-Za-z0-9_./:=+-]+$/.test(str)) {
        return str;
    }
    if (process.platform === 'win32') {
        return `"${str.replace(/"/g, '""')}"`;
    }
    return `'${str.replace(/'/g, `'\\''`)}'`;
};

export const buildShellCommand = (command, commandArgs) =>
    [command, ...commandArgs.map(escapeShellArg)].join(' ');

const safeKill = (proc, signal) => {
    try {
        proc.kill(signal);
    } catch {
        // Child may have already exited or signal may be unsupported on this platform
    }
};

export function loadAndExecute(args, dependencies = {}) {
    const {
        spawnCommandFn = spawnCommand,
        processOn = process.on.bind(process),
        processExit = process.exit,
        writeStdoutFn = writeStdout,
        writeStderrFn = writeStderr,
        writeFileFn = writeFile,
    } = dependencies;

    const [dotEnvConfig, command, commandArgs] = parseCommand(args);
    const { print, generateTypes, ...configOptions } = dotEnvConfig;

    if (generateTypes && (print || command)) {
        writeStderrFn(
            'dotenv-extended: --generate-types mode cannot be combined with --print or command execution.\n'
        );
        processExit(1);
        return;
    }

    if (generateTypes) {
        const schemaOptions = resolveOptions(configOptions);
        const schema = loadSchema(schemaOptions);
        const declaration = generateTypesFromSchema(schema);
        if (typeof generateTypes === 'string') {
            writeFileFn(generateTypes, declaration);
        } else {
            writeStdoutFn(declaration);
        }
        return declaration;
    }

    if (print && command) {
        writeStderrFn('dotenv-extended: --print mode cannot be combined with command execution.\n');
        processExit(1);
        return;
    }

    if (print) {
        const format = typeof print === 'string' ? print.toLowerCase() : 'json';
        if (format !== 'json' && format !== 'dotenv') {
            writeStderrFn(
                `dotenv-extended: unsupported --print format "${print}". Expected "json" or "dotenv".\n`
            );
            processExit(1);
            return;
        }

        const mergedConfig = config({
            ...configOptions,
            assignToProcessEnv: false,
            includeProcessEnv: false,
        });
        if (format === 'dotenv') {
            writeStdoutFn(`${toDotenvString(mergedConfig)}\n`);
            return mergedConfig;
        }

        writeStdoutFn(`${JSON.stringify(mergedConfig, null, 2)}\n`);
        return mergedConfig;
    }

    if (command) {
        config(configOptions); // mutates process.env
        const shellCommand = buildShellCommand(command, commandArgs);
        const proc = spawnCommandFn(shellCommand, {
            stdio: 'inherit',
            shell: true,
            env: process.env,
        });

        processOn('SIGTERM', () => safeKill(proc, 'SIGTERM'));
        processOn('SIGINT', () => safeKill(proc, 'SIGINT'));
        processOn('SIGBREAK', () => safeKill(proc, 'SIGBREAK'));
        processOn('SIGHUP', () => safeKill(proc, 'SIGHUP'));
        proc.on('exit', (code, signal) => processExit(code ?? (signal ? 1 : 0)));

        return proc;
    }
}
