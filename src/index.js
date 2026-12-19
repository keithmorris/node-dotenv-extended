/**
 * Created by Keith Morris on 2/9/16.
 */
import dotenv from 'dotenv';
import getConfigFromEnv from './utils/config-from-env';
import loadEnvironmentFile from './utils/load-environment-file';

export const normalizeLayeredFiles = (value) => {
    if (!value) {
        return [];
    }

    if (Array.isArray(value)) {
        return value.filter(Boolean);
    }

    if (typeof value === 'string') {
        return value
            .split(',')
            .map((item) => item.trim())
            .filter(Boolean);
    }

    return [];
};

export const loadLayeredFiles = (files, options) =>
    normalizeLayeredFiles(files).reduce(
        (acc, filePath) => ({
            ...acc,
            ...loadEnvironmentFile(
                filePath,
                options.encoding,
                options.silent,
                options.errorOnMissingFiles
            ),
        }),
        {}
    );

export const loadSchema = (options) => {
    const baseSchema = loadEnvironmentFile(
        options.schema,
        options.encoding,
        options.silent,
        options.errorOnMissingFiles
    );
    const extendedSchema = loadLayeredFiles(options.schemaExtends, options);
    return { ...baseSchema, ...extendedSchema };
};

export const DEFAULT_OPTIONS = {
    encoding: 'utf8',
    silent: true,
    path: '.env',
    defaults: '.env.defaults',
    schema: '.env.schema',
    schemaExtends: undefined,
    errorOnMissing: false,
    errorOnExtra: false,
    errorOnRegex: false,
    errorOnMissingFiles: false,
    returnSchemaOnly: false,
    includeProcessEnv: false,
    assignToProcessEnv: true,
    overrideProcessEnv: false,
};

export const resolveOptions = (options) => ({
    ...DEFAULT_OPTIONS,
    ...getConfigFromEnv(process.env),
    ...options,
});

export const parse = dotenv.parse.bind(dotenv);

export const config = (options) => {
    const resolvedOptions = resolveOptions(options);

    const defaultsData = loadLayeredFiles(resolvedOptions.defaults, resolvedOptions);
    const environmentData = loadLayeredFiles(resolvedOptions.path, resolvedOptions);

    let configData = { ...defaultsData, ...environmentData };
    const effectiveConfig = resolvedOptions.includeProcessEnv
        ? { ...configData, ...process.env }
        : configData;
    const configOnlyKeys = Object.keys(configData);
    const configKeys = Object.keys(effectiveConfig);
    const configKeySet = new Set(configKeys);

    let schemaKeys = null;

    if (
        resolvedOptions.errorOnMissing ||
        resolvedOptions.errorOnExtra ||
        resolvedOptions.errorOnRegex ||
        resolvedOptions.returnSchemaOnly
    ) {
        const schema = loadSchema(resolvedOptions);
        schemaKeys = Object.keys(schema);
        const schemaKeySet = new Set(schemaKeys);

        const missingKeys = schemaKeys.filter((key) => !configKeySet.has(key));
        const extraKeys = configOnlyKeys.filter((key) => !schemaKeySet.has(key));

        if (resolvedOptions.errorOnMissing && missingKeys.length) {
            throw new Error(`MISSING CONFIG VALUES: ${missingKeys.join(', ')}`);
        }

        if (resolvedOptions.errorOnExtra && extraKeys.length) {
            throw new Error(`EXTRA CONFIG VALUES: ${extraKeys.join(', ')}`);
        }

        if (resolvedOptions.errorOnRegex) {
            const regexMismatchKeys = schemaKeys.filter(
                (key) =>
                    Boolean(schema[key]) &&
                    !new RegExp(schema[key]).test(
                        typeof effectiveConfig[key] === 'string' ? effectiveConfig[key] : ''
                    )
            );

            if (regexMismatchKeys.length) {
                throw new Error(`REGEX MISMATCH: ${regexMismatchKeys.join(', ')}`);
            }
        }
    }

    // the returned configData object should include process.env values that override
    if (resolvedOptions.includeProcessEnv && !resolvedOptions.overrideProcessEnv) {
        for (const key of configKeys) {
            if (typeof process.env[key] !== 'undefined') {
                configData[key] = process.env[key];
            }
        }
    }

    if (resolvedOptions.returnSchemaOnly && schemaKeys) {
        configData = schemaKeys.reduce((acc, key) => {
            if (typeof effectiveConfig[key] !== 'undefined') {
                acc[key] = effectiveConfig[key];
            }
            return acc;
        }, {});
    }

    if (resolvedOptions.assignToProcessEnv) {
        if (resolvedOptions.overrideProcessEnv) {
            Object.assign(process.env, configData);
        } else {
            const tmp = { ...configData, ...process.env };
            Object.assign(process.env, tmp);
        }
    }
    return configData;
};

export const load = config;

export default { parse, config, load };
