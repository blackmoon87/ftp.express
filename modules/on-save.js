/* global STATUS_TIMEOUT */
"use strict";
var vscode = require("vscode");
var ftpconfig = require("./ftp-config");
var path = require("path");
var isIgnored = require("./is-ignored");

// UX1: debounce per-file to prevent duplicate uploads on rapid saves
var debounceTimers = {};

module.exports = function (document, getFtpSync, skipOnSaveCheck) {
  if (document.uri.fsPath.indexOf(ftpconfig.rootPath().fsPath) < 0) return;

  var config = ftpconfig.getConfig();
  if (!config.uploadOnSave && !skipOnSaveCheck) return;
  if (isIgnored(document.uri.fsPath, config.allow, config.ignore)) return;

  var filePath = document.uri.fsPath;

  // Clear any pending upload for this file and start a fresh timer
  if (debounceTimers[filePath]) clearTimeout(debounceTimers[filePath]);

  debounceTimers[filePath] = setTimeout(function () {
    delete debounceTimers[filePath];

    var fileName = path.basename(filePath);
    var uploadingStatus = vscode.window.setStatusBarMessage(
      "$(sync~spin) FTP Express: Uploading " + fileName + "..."
    );

    getFtpSync().uploadFile(filePath, ftpconfig.rootPath().fsPath, function (err) {
      uploadingStatus.dispose();
      if (err)
        vscode.window.showErrorMessage("FTP Express: Upload failed — " + fileName + ": " + err);
      else
        vscode.window.setStatusBarMessage(
          "$(check) FTP Express: " + fileName + " uploaded successfully!",
          STATUS_TIMEOUT
        );
    });
  }, 300);
};

