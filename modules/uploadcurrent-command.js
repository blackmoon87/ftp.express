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
	var uploadingStatus = vscode.window.setStatusBarMessage("FTP Express: Uploading " + fileName + " to FTP server...", STATUS_TIMEOUT);

	getFtpSync().uploadFile(filePath, ftpconfig.rootPath().fsPath, function (err) {
		uploadingStatus.dispose();
		if (err)
			vscode.window.showErrorMessage("FTP Express: Uploading " + fileName + " failed: " + err);
		else
			vscode.window.setStatusBarMessage("FTP Express: " + fileName + " uploaded successfully!", STATUS_TIMEOUT);
	})
}
