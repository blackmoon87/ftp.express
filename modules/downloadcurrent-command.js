/* global STATUS_TIMEOUT */
var vscode = require("vscode");
var ftpconfig = require("./ftp-config");
var path = require("path");
var isIgnored = require("./is-ignored");

module.exports = function (fileUrl, getFtpSync) {

	var filePath = fileUrl ? fileUrl.fsPath : undefined;

	//We aren't getting a file, trying to take the current one
	if (!filePath) {
		filePath = vscode.window.activeTextEditor ? vscode.window.activeTextEditor.document.fileName : undefined;
	}

	if (!filePath) {
		vscode.window.showErrorMessage("FTP Express: No file selected");
		return;
	}

	if (!ftpconfig.rootPath().fsPath) {
		vscode.window.showErrorMessage("FTP Express: Cannot init ftp-sync without opened folder");
		return;
	}

	if (filePath.indexOf(ftpconfig.rootPath().fsPath) < 0) {
		vscode.window.showErrorMessage("FTP Express: Selected file is not a part of the workspace.");
		return;
	}

	var config = ftpconfig.getConfig();
	if (isIgnored(filePath, config.allow, config.ignore)) {
		vscode.window.showErrorMessage("FTP Express: Selected file is ignored.");
		return;
	}

	var fileName = path.basename(filePath);
	var downloadStatus = vscode.window.setStatusBarMessage("FTP Express: Downloading " + fileName + " from FTP server...", STATUS_TIMEOUT);
	getFtpSync().downloadFile(filePath, ftpconfig.rootPath().fsPath, function (err) {
		downloadStatus.dispose();
		if (err)
			vscode.window.showErrorMessage("FTP Express: Downloading " + fileName + " failed: " + err);
		else
			vscode.window.setStatusBarMessage("FTP Express: " + fileName + " downloaded successfully!", STATUS_TIMEOUT);
	})
}