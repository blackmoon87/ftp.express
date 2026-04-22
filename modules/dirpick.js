"use strict";
var vscode = require('vscode');
var fs = require('fs');
var path = require('path');
var ftpconfig = require('./ftp-config');

var getDirectories = function (srcpath) {
	return fs.readdirSync(srcpath).filter(function (file) {
		try {
			return fs.statSync(path.join(srcpath, file)).isDirectory();
		} catch (e) {
			return false;
		}
	});
};

var dirpick = function (callback, currentDir) {
	currentDir = currentDir ? currentDir : ".";
	var isRoot = currentDir === ".";
	var selectListPrefix = !isRoot ? ".." : "";

	// UX6: $(folder) icon for all directory entries
	var options = [{
		label: "$(folder) " + path.join(selectListPrefix, path.basename(currentDir)),
		description: "$(check) Choose this folder"
	}];

	getDirectories(path.join(ftpconfig.rootPath().fsPath, currentDir)).forEach(function (dir) {
		options.push({
			label: "$(folder) " + path.join(selectListPrefix, path.basename(currentDir), dir),
			description: "Open folder"
		});
	});

	if (!isRoot)
		options.push({ label: "$(arrow-up) ..", description: "Go up one level" });

	var quickPick = vscode.window.showQuickPick(options, { placeHolder: "Select a directory to sync" });
	quickPick.then(function (selected) {

		if (!selected) {
			callback(null);
			return;
		}

		// Strip the icon prefix to get the raw path
		var label = selected.label.replace(/^\$\([^)]+\)\s*/, "");

		if (label === "..") {
			var parent = currentDir.split(path.sep);
			parent.pop();
			dirpick(callback, parent.join(path.sep) || ".");
			return;
		}

		var selectedDir = path.join(currentDir, path.basename(label));
		if (label === path.join(selectListPrefix, path.basename(currentDir)))
			callback(currentDir);
		else
			dirpick(callback, selectedDir);
	});
};

module.exports = dirpick;