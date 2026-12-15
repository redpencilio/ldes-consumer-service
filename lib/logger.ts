import winston, { format, Logger } from "winston";

const PROCESSOR_NAME = "ldes-consumer-service";

const LEVELS = Object.keys(winston.config.npm.levels);

/**
 * Resolve the minimum log level from `LOG_LEVEL`, falling back to `debug` in
 * development and `info` otherwise.
 *
 * An unknown level is reported and then ignored, so a typo cannot silently
 * disable all logging (winston drops every message when the level is not in
 * its level set).
 */
function resolveLogLevel(): string {
    const fallback = process.env.NODE_ENV === "development" ? "debug" : "info";
    const configured = process.env.LOG_LEVEL?.trim().toLowerCase();

    if (!configured) {
        return fallback;
    }

    if (LEVELS.includes(configured)) {
        return configured;
    }

    console.warn(
        `Ignoring invalid LOG_LEVEL "${process.env.LOG_LEVEL}", ` +
        `expected one of: ${LEVELS.join(", ")}. Falling back to "${fallback}".`,
    );
    return fallback;
}

const logLevel = resolveLogLevel();

const consoleTransport = new winston.transports.Console({ level: logLevel });

const classLoggers = new WeakMap<Constructor, Logger>();
const stringLoggers = new Map<string, Logger>();

export function getLoggerFor(loggable: string | Instance): Logger {
    let logger: Logger;
    if (typeof loggable === "string") {
        if (stringLoggers.has(loggable)) {
            logger = stringLoggers.get(loggable)!;
        } else {
            logger = createLogger(loggable);
            stringLoggers.set(loggable, logger);
        }
    } else {
        const { constructor } = loggable;
        if (classLoggers.has(constructor)) {
            logger = classLoggers.get(constructor)!;
        } else {
            logger = createLogger(constructor.name);
            classLoggers.set(constructor, logger);
        }
    }
    return logger;
}

function createLogger(label: string): Logger {
    return winston.createLogger({
        level: logLevel,
        format: format.combine(
            format.label({ label }),
            format.colorize(),
            format.timestamp(),
            format.metadata({
                fillExcept: ["level", "timestamp", "label", "message"],
            }),
            format.printf(
                ({
                    level: levelInner,
                    message,
                    label: labelInner,
                    timestamp,
                }): string =>
                    `${timestamp} {${PROCESSOR_NAME}} [${labelInner}] ${levelInner}: ${message}`,
            ),
        ),
        transports: [consoleTransport],
    });
}

/**
 * Any class constructor.
 */
interface Constructor {
    name: string;
}

/**
 * Any class instance.
 */
interface Instance {
    constructor: Constructor;
}