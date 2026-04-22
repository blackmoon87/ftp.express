"use strict";
var vscode = require('vscode');
var ftpconfig = require('./ftp-config');
var fs = require('fs');
var path = require('path');

module.exports = function () {

	if (!ftpconfig.rootPath().fsPath) {
		vscode.window.showErrorMessage("FTP Express: Cannot init ftp-sync without opened folder");
		return;
	}

	if (!fs.existsSync(ftpconfig.getConfigDir()))
		fs.mkdirSync(ftpconfig.getConfigDir());

	if (fs.existsSync(ftpconfig.getConfigPath())) {
		vscode.window.showWarningMessage("FTP Express: config already exists");
	} else {
		fs.writeFileSync(ftpconfig.getConfigPath(), JSON.stringify(ftpconfig.defaultConfig, null, 4));

		// S1 / UX7: Warn about credential exposure and auto-update .gitignore
		vscode.window.showWarningMessage(
			"$(warning) FTP Express: ftp-sync.json contains credentials! Make sure it is in .gitignore."
		);

		var gitignorePath = path.join(ftpconfig.rootPath().fsPath, '.gitignore');
		var entry = '.vscode/ftp-sync.json';
		if (fs.existsSync(gitignorePath)) {
			var gitignoreContent = fs.readFileSync(gitignorePath, 'utf8');
			if (gitignoreContent.indexOf(entry) === -1) {
				fs.appendFileSync(gitignorePath, '\n# ftp-sync credentials\n' + entry + '\n');
				vscode.window.setStatusBarMessage('$(shield) FTP Express: Added ftp-sync.json to .gitignore', 5000);
			}
		} else {
			fs.writeFileSync(gitignorePath, '# ftp-sync credentials\n' + entry + '\n');
			vscode.window.setStatusBarMessage('$(shield) FTP Express: Created .gitignore with ftp-sync.json entry', 5000);
		}
	}

	var configDocument = vscode.workspace.openTextDocument(ftpconfig.getConfigPath());
	configDocument.then(function (document) {
		vscode.window.showTextDocument(document);
	});
};