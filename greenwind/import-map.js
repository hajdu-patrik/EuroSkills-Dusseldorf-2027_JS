const fs = require('node:fs');
const path = require('node:path');
const { v4: uuidv4 } = require('uuid');
const axios = require('axios');
const { colors } = require('./cli/terminal');
const { install } = require('./cli/install');

const API_URL = process.env.API_URL || 'http://localhost:3000/projects';
// Write operations need the server's admin token (read from the environment, never hard-coded)
const ADMIN_TOKEN = process.env.ADMIN_TOKEN || '';
const authHeaders = ADMIN_TOKEN ? { Authorization: `Bearer ${ADMIN_TOKEN}` } : {};
const GRID_SIZE = 20;
const EXPECTED_CELL_COUNT = GRID_SIZE * GRID_SIZE; // 400

function exitWithError(message) {
    console.error(`${colors.red}[ERROR]${colors.reset} ${message}`);
    process.exit(1);
}

/**
 * ---------------------------------------------------------
 * Import Pipeline (ETL Process)
 * ---------------------------------------------------------
 */
const CELL_TYPE_MAP = { 'O': 'Grass', 'o': 'Grass', 'X': 'Lake', 'x': 'Lake', '#': 'Mountain' };

function parseMapFile(filePath) {
    const content = fs.readFileSync(filePath, 'utf-8');
    const lines = content.split(/\r?\n/).filter(line => line.length > 0);
    const cells = [];

    if (lines.length !== GRID_SIZE)
        console.warn(`${colors.yellow}[WARN]${colors.reset} The map height is not ${GRID_SIZE} rows (found: ${lines.length}).`);

    lines.forEach((lineStr, y) => {
        [...lineStr].forEach((char, x) => {
            const type = CELL_TYPE_MAP[char];
            if (type) {
                cells.push({ x, y, type, hasTurbine: false });
            }
        });
    });
    return cells;
}

function encodeImageToBase64(filePath) {
    const fileData = fs.readFileSync(filePath);
    return `data:image/png;base64,${fileData.toString('base64')}`;
}

async function runImportPipeline(folderPath) {
    // 1. Validation
    if (!folderPath)
        exitWithError('Please provide a folder path!');

    const txtPath = path.join(folderPath, 'map.txt');
    const pngPath = path.join(folderPath, 'map.png');

    if (!fs.existsSync(txtPath))
        exitWithError(`Missing file: ${txtPath}`);

    if (!fs.existsSync(pngPath))
        exitWithError(`Missing file: ${pngPath}`);

    const projectName = path.basename(folderPath);
    console.log(`${colors.cyan}[INFO]${colors.reset} Importing: ${folderPath}...`);
    try {
        // 2. Duplication check
        const checkRes = await axios.get(`${API_URL}?name=${projectName}`);
        if (checkRes.data.length > 0) {
            exitWithError(`The project '${projectName}' already exists in the database!`);
        }

        // 3. Data transformation
        const projectData = {
            id: uuidv4(),
            name: projectName,
            mapData: encodeImageToBase64(pngPath),
            cells: parseMapFile(txtPath)
        };

        // 4. Saving
        if (!ADMIN_TOKEN)
            exitWithError('ADMIN_TOKEN is not set. Importing requires the server\'s admin token.');
        const res = await axios.post(API_URL, projectData, { headers: authHeaders });
        if (res.status === 201) {
            console.log(`${colors.green}[SUCCESS]${colors.reset} Project successfully imported with ${projectData.id} ID!`);
        }

    } catch (error) {
        handleAxiosError(error);
    }
}

/**
 * ---------------------------------------------------------
 * Listing (-l/-L) Command Handler
 * ---------------------------------------------------------
 */
async function handleListCommand(subCommand) {
    try {
        const response = await axios.get(API_URL);
        const projects = response.data;

        if (projects.length === 0) {
            console.log(`${colors.yellow}The database is empty.${colors.reset}`);
            return;
        }

        console.table(projects.map(p => ({
        Name: p.name,
        ID: p.id,
        Cells: p.cells.length
        })));
    } catch (error) {
        handleAxiosError(error);
    }
}

/**
 * ---------------------------------------------------------
 * Help and Error Handling
 * ---------------------------------------------------------
 */
const SERVER_VARIABLES = [['API_URL', 'The projects endpoint (default: http://localhost:3000/projects)']];

/** Every command: its older flags, what it takes, its help and what it runs. Completion is generated from it. */
const COMMANDS = {
    import: {
        flags: ['-f', '-F', '-file', '-File'],
        summary: 'Import a project from a folder',
        argument: ['<folder>', 'Holds map.txt and map.png; its name is the project name'],
        environment: [['ADMIN_TOKEN', "The server's admin token (required)"], ...SERVER_VARIABLES],
        examples: ['./assets/Mariager'],
        run: runImportPipeline
    },
    list: {
        flags: ['-l', '-L', '-ls', '-list', '-List'],
        summary: 'List the projects in the database',
        environment: SERVER_VARIABLES,
        examples: [''],
        run: handleListCommand
    },
    install: {
        flags: [],
        summary: 'Set up the greenwind command and tab completion',
        examples: [''],
        run: () => install(COMMANDS)
    },
    help: {
        flags: ['-h', '-H', '-help', '-Help', '--help'],
        summary: 'This help, or the help of a command',
        examples: ['', 'import'],
        run: printHelp
    }
};
const GROUPS = { Projects: ['import', 'list'], Setup: ['install', 'help'] };

function findCommand(word) {
    return Object.keys(COMMANDS).find(name => name === word || COMMANDS[name].flags.includes(word));
}

function section(title, rows) {
    const width = Math.max(...rows.map(([name]) => name.length)) + 2;
    const lines = rows.map(([name, text]) => `  ${colors.brand}${name.padEnd(width)}${colors.reset}${text}`);
    return [`${colors.bold}${title}:${colors.reset}`, ...lines, ''];
}

function printCommandHelp(name) {
    const { summary, flags, argument, environment, examples } = COMMANDS[name];
    const usage = ['greenwind', name, argument?.[0]].filter(Boolean).join(' ');
    console.log([
        `${colors.bold}Usage:${colors.reset} ${usage}`, '', `${summary}.`, '',
        ...(argument ? section('Arguments', [argument]) : []),
        ...section('Options', [['-h, --help', 'Show this help and exit']]),
        ...(environment ? section('Environment', environment) : []),
        `${colors.bold}Examples:${colors.reset}`,
        ...examples.map(example => `  greenwind ${name} ${example}`.trimEnd()),
        ...(flags.length ? [`  node import-map.js ${flags[0]} ${examples[0]}`.trimEnd()] : [])
    ].join('\n'));
}

function printHelp(topic) {
    const name = findCommand(topic);
    if (name && name !== 'help') {
        printCommandHelp(name);
        return;
    }
    const row = command => [[command, COMMANDS[command].argument?.[0]].filter(Boolean).join(' '),
        COMMANDS[command].summary + (COMMANDS[command].flags.length ? ` (${COMMANDS[command].flags[0]})` : '')];
    const pad = Math.max(...Object.keys(COMMANDS).map(command => row(command)[0].length));
    console.log([
        `${colors.bold}${colors.brand}GreenWind${colors.reset}  Import tool of the wind turbine planner`, '',
        `${colors.bold}Usage:${colors.reset} greenwind <command>, or node import-map.js <command>`, '',
        ...Object.entries(GROUPS).flatMap(([title, names]) => section(title, names.map(row).map(([name_, text]) => [name_.padEnd(pad), text]))),
        'greenwind <command> --help shows its arguments and an example.'
    ].join('\n'));
}

/** Number of single-character edits between two words. */
function distance(a, b) {
    let row = Array.from({ length: b.length + 1 }, (_, i) => i);
    for (let i = 1; i <= a.length; i++) {
        const next = [i];
        for (let j = 1; j <= b.length; j++)
            next[j] = Math.min(row[j] + 1, next[j - 1] + 1, row[j - 1] + (a[i - 1] !== b[j - 1]));
        row = next;
    }
    return row[b.length];
}

function exitWithUnknownCommand(word) {
    console.error(`${colors.red}[ERROR]${colors.reset} Unknown command or path: ${word}`);
    const [near] = Object.keys(COMMANDS).filter(name => distance(word, name) <= 2).sort((a, b) => distance(word, a) - distance(word, b));
    if (near)
        console.log(`${colors.cyan}[INFO]${colors.reset} Did you mean '${colors.green}${near}${colors.reset}'?`);
    console.log(`${colors.cyan}[INFO]${colors.reset} Use '${colors.green}node import-map.js -h${colors.reset}' for guidance.`);
    process.exit(1);
}

function handleAxiosError(error) {
    console.error(`${colors.red}[NETWORK ERROR]${colors.reset}`);
    if (error.code === 'ECONNREFUSED') {
        console.error(`Failed to connect to the server. Is the API server running at ${API_URL}?`);
    } else if ([401, 403].includes(error.response?.status)) {
        console.error('The server rejected the admin token. Check that ADMIN_TOKEN matches the server.');
    } else {
        console.error(error.message);
    }
    process.exit(1);
}

/**
 * ---------------------------------------------------------
 * MAIN ENTRY POINT
 * ---------------------------------------------------------
 */
(async function main() {
    const [word = 'help', ...rest] = process.argv.slice(2);
    const name = findCommand(word);

    if (name && name !== 'help' && rest.some(arg => ['-h', '--help'].includes(arg))) {
        printCommandHelp(name);
    } else if (name) {
        await COMMANDS[name].run(rest[0]);
    } else if (fs.existsSync(word)) {
        await runImportPipeline(word);
    } else {
        exitWithUnknownCommand(word);
    }
})();
