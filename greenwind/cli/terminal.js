/**
 * Colors of the import tool: plain in pipes and with NO_COLOR.
 */
const enabled = Boolean((process.stdout.isTTY || process.env.FORCE_COLOR) && !process.env.NO_COLOR);
const code = (value) => (enabled ? `\x1b[${value}m` : '');

const colors = {
    red: code('31'),
    green: code('32'),
    yellow: code('33'),
    cyan: code('36'),
    brand: code('38;2;16;185;129'), // emerald-500, the accent of the web app
    bold: code('1'),
    reset: code('0')
};

module.exports = { colors };
