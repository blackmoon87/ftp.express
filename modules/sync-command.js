/* global STATUS_TIMEOUT */
var vscode = require('vscode');
var ftpconfig = require('./ftp-config');
var dirpick = require('./dirpick');
var path = require('path');
var helper = require('./command-helper');

module.exports = function (isUpload, getSyncHelper) {

	if (!ftpconfig.validateConfig())
		return;

	var showSyncSummary = function (sync, options) {
		var syncJson = JSON.stringify(sync, null, 4);
		var filePath = path.normalize(ftpconfig.rootPath().fsPath + "/.vscode/sync-summary-" + Math.floor(Date.now() / 1000) + ".json");
		var uri = vscode.Uri.parse("untitled:" + filePath);
		var prepareSyncDocument = vscode.workspace.openTextDocument(uri);
		prepareSyncDocument.then(function (document) {
			var showSyncDocument = vscode.window.showTextDocument(document);
			showSyncDocument.then(function () {
				var edit = vscode.window.activeTextEditor.edit(function (editBuilder) {
					editBuilder.delete(new vscode.Range(
						new vscode.Position(0, 0),
						new vscode.Position(Number.MAX_SAFE_INTEGER, Number.MAX_SAFE_INTEGER)
					));
				});
				edit.then(function () {
					vscode.window.activeTextEditor.edit(function (editBuilder) {
						editBuilder.insert(new vscode.Position(0, 0), syncJson);
					});
				});
				helper.getStore(vscode.window.activeTextEditor.document).syncOptions = options;
			}, function (err) {
				vscode.window.showErrorMessage("FTP Express: sync error: " + err)
			})
		}, function (err) {
			vscode.window.showErrorMessage("FTP Express: sync error: " + err)
		});
	}

	var prepareProgressMessage;
	getSyncHelper().onPrepareRemoteProgress(function (path) {
		if (prepareProgressMessage) prepareProgressMessage.dispose();
		prepareProgressMessage = vscode.window.setStatusBarMessage("$(sync~spin) FTP Express: collecting remote files (" + path + ")");
	});
	getSyncHelper().onPrepareLocalProgress(function (path) {
		if (prepareProgressMessage) prepareProgressMessage.dispose();
		prepareProgressMessage = vscode.window.setStatusBarMessage("$(sync~spin) FTP Express: collecting local files (" + path + ")");
	});

	var prepareSync = function (options) {
		var syncMessage = vscode.window.setStatusBarMessage("$(sync~spin) FTP Express: preparing sync...");
		getSyncHelper().prepareSync(options, function (err, sync) {
			syncMessage.dispose();
			if (prepareProgressMessage) prepareProgressMessage.dispose();
			if (err) vscode.window.showErrorMessage("FTP Express: sync error: " + err);
			else {
				var pickOptions = [{
					label: "$(check) Run",
					description: "Run all " + getSyncHelper().totalOperations(sync) + " operations now",
					operation: "run"
				}, {
					label: "$(eye) Review",
					description: "Let me review and change the operations list",
					operation: "review"
				}, {
					label: "$(x) Cancel",
					description: "Cancel sync"
				}];

				var pickResult = vscode.window.showQuickPick(pickOptions, {
					placeHolder: "There are " + getSyncHelper().totalOperations(sync) + " operations to perform"
				});

				pickResult.then(function (result) {
					if (result && result.operation == "run")
						helper.executeSync(getSyncHelper(), sync, options)
					else if (result && result.operation == "review")
						showSyncSummary(sync, options);
				})

			}
		});
	}

	var prepareoptions = function (dirPath) {

		var pickResult = vscode.window.showQuickPick([{
			label: "$(sync) Full-sync",
			description: (isUpload ? "Upload" : "Download") + " all changes — ⚠️ DELETES orphan files on " + (isUpload ? "remote" : "local"),
			mode: "full"
		}, {
			label: "$(shield) Safe-sync",
			description: "Only add/update files — never deletes anything on " + (isUpload ? "remote" : "local"),
			mode: "safe"
		}, {
			label: "$(cloud-upload) " + (isUpload ? "Force-upload" : "Force-download"),
			description: (isUpload ? "Uploads" : "Downloads") + " all files, ignoring size-change check",
			mode: "force"
		}], { placeHolder: "How do you like to sync your files?" });

		pickResult.then(function (result) {
			if (!result) return;
			var syncOptions = {
				remotePath: path.join(getSyncHelper().getConfig().remote, dirPath),
				localPath: path.join(ftpconfig.rootPath().fsPath, dirPath),
				rootPath: ftpconfig.rootPath().fsPath,
				upload: isUpload,
				mode: result.mode
			};

			prepareSync(syncOptions);
		})

	}

	var syncDir = function (dirPath) {
		if (dirPath) {
			prepareoptions(dirPath);
		}
	}

	dirpick(syncDir);
}
