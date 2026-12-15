#!/usr/bin/env node

import { execFile } from 'node:child_process';
import { glob, link, mkdtemp, rm, stat, symlink } from 'node:fs/promises';
import { homedir } from 'node:os';
import { dirname, join, parse, resolve } from 'node:path';
import { parseArgs, promisify } from 'node:util';

const exec = promisify(execFile);
const help = `Usage: tool-image [--ar N:M] [--resize N] [--format png|jpg] <file-or-pattern>...

    --ar N:M           Stretch one axis and apply gentle sharpening
    --resize N         Fit within N × N pixels, scaling up or down
    --format png|jpg   Override input format (JPEG quality: 90)
    -h, --help         Show this help

Files and wildcard patterns accept absolute paths, relative paths, and ~/.
Output goes beside each input. For example, --ar 16:9 --resize 400
on photo.jpg yields photo-ar16x9-400.jpg.
`;

function positiveInteger(value) {
    return /^\d+$/.test(value) && Number.isSafeInteger(Number(value)) && Number(value) > 0;
}

async function inputFiles(pattern) {
    const absolute = pattern.startsWith('~/') ? resolve(homedir(), './' + pattern.slice(2)) : resolve(pattern);
    try {
        await stat(absolute);
        return [absolute];
    } catch (error) {
        if (error.code !== 'ENOENT') throw error;
    }

    const matches = [];
    for await (const path of glob(absolute)) {
        if ((await stat(path)).isFile()) matches.push(path);
    }
    if (!matches.length) throw new Error('No matching files');
    return matches.sort();
}

async function publish(output, input, suffix, format) {
    const { dir, name } = parse(input);
    for (let attempt = 1; ; attempt++) {
        const number = attempt === 1 ? '' : `-${attempt}`;
        const destination = join(dir, `${name}-${suffix}${number}.${format}`);
        try {
            await link(output, destination);
            return destination;
        } catch (error) {
            if (error.code !== 'EEXIST') throw error;
        }
    }
}

async function convert(input, ratio, resize, format) {
    const temporary = await mkdtemp(join(dirname(input), '.tool-image-'));
    try {
        await symlink(input, join(temporary, 'source'));
        const options = { cwd: temporary };
        const operations = ['source[0]', '-auto-orient'];
        const suffixes = [];

        let width, height;
        if (ratio || format === undefined) {
            const { stdout } = await exec('magick', [...operations, '-format', '%m %w %h', 'info:'], options);
            const [inputFormat, inputWidth, inputHeight] = stdout.trim().split(/\s+/);
            format ??= inputFormat === 'JPEG' ? 'jpg' : inputFormat.toLowerCase();
            width = Number(inputWidth);
            height = Number(inputHeight);
        }

        if (ratio) {
            const [horizontal, vertical] = ratio;
            const targetWidth = Math.max(width, Math.round(height * horizontal / vertical));
            const targetHeight = Math.max(height, Math.round(width * vertical / horizontal));

            if (targetWidth !== width || targetHeight !== height) {
                operations.push('-resize', `${targetWidth}x${targetHeight}!`, '-unsharp', '0x0.5+0.25+0.02');
            }
            suffixes.push(`ar${horizontal}x${vertical}`);
        }

        if (resize !== undefined) {
            operations.push('-resize', `${resize}x${resize}`);
            suffixes.push(String(Number(resize)));
        }

        if (format === 'jpg') {
            operations.push('-background', 'white', '-alpha', 'remove', '-alpha', 'off', '-quality', '90');
        }

        const output = `output.${format}`;
        await exec('magick', [...operations, output], options);
        return await publish(join(temporary, output), input, suffixes.join('-') || 'converted', format);
    } finally {
        await rm(temporary, { recursive: true, force: true });
    }
}

async function main() {
    const { values, positionals } = parseArgs({
        allowPositionals: true,
        options: {
            ar: { type: 'string' },
            resize: { type: 'string' },
            format: { type: 'string' },
            help: { type: 'boolean', short: 'h' }
        }
    });

    if (values.help || process.argv.length === 2) {
        console.log(help.trimEnd());
        return;
    }
    if (!positionals.length) throw new Error('Provide at least one input file or pattern');

    const ratio = values.ar?.split(':');
    if (ratio && (ratio.length !== 2 || !ratio.every(positiveInteger))) {
        throw new Error('--ar must be N:M with positive integers');
    }
    if (values.resize !== undefined && !positiveInteger(values.resize)) {
        throw new Error('--resize must be a positive integer');
    }
    if (values.format !== undefined && !['png', 'jpg'].includes(values.format)) {
        throw new Error('--format must be png or jpg');
    }

    const inputs = new Set();
    for (const pattern of positionals) {
        try {
            for (const input of await inputFiles(pattern)) inputs.add(input);
        } catch (error) {
            console.error(`${pattern}: ${error.message}`);
            process.exitCode = 1;
        }
    }

    for (const input of inputs) {
        try {
            console.log(await convert(input, ratio?.map(Number), values.resize, values.format));
        } catch (error) {
            if (error.code === 'ENOENT' && error.path === 'magick') {
                throw new Error('ImageMagick 7 is required (magick must be on PATH)');
            }
            console.error(`${input}: ${error.stderr?.trim() || error.message}`);
            process.exitCode = 1;
        }
    }
}

try {
    await main();
} catch (error) {
    console.error(`tool-image: ${error.message}`);
    process.exitCode = 1;
}
