"use strict";
var vscode = require("vscode");
var _ = require("lodash");
var ftpconfig = require("./ftp-config");

// Patterns that must NEVER appear in logs (credential protection - S2)
var SENSITIVE_PATTERNS = /password|passphrase|privateKey|> 'PASS/i;

var outputChannel;

function getChannel() {
    if (!outputChannel) {
        outputChannel = vscode.window.createOutputChannel("FTP Express");
    }
    return outputChannel;
}

module.exports = function (msg) {
    // Never log credential-related lines (S2 security fix)
    if (SENSITIVE_PATTERNS.test(msg)) return;

    if (!ftpconfig.getConfig().debug) return;

    getChannel().appendLine(msg);
};