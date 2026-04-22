"use strict";
var fs = require("fs");
var path = require("path");
var upath = require("upath");
var mkdirp = require("mkdirp");
var fswalk = require("fs-walk");
var _ = require("lodash");
var isIgnored = require("./is-ignored");
var output = require("./output");
var FtpWrapper = require("./ftp-wrapper");
var SftpWrapper = require("./sftp-wrapper");
var ScpWrapper = require("./scp-wrapper");
var vscode = require("vscode");

var ftp;
var ftpConfig;

// ── UX4: Connection status bar item ────────────────────────────────────────
var statusBarItem = vscode.window.createStatusBarItem(vscode.StatusBarAlignment.Right, 100);

function setConnectionStatus(isConnected) {
  if (isConnected) {
    statusBarItem.text = "$(check) FTP: Connected";
    statusBarItem.tooltip = "FTP Express: FTP connection is active";
    statusBarItem.color = undefined;
  } else {
    statusBarItem.text = "$(x) FTP: Disconnected";
    statusBarItem.tooltip = "FTP Express: FTP connection is closed";
    statusBarItem.color = new vscode.ThemeColor("statusBarItem.warningForeground");
  }
  statusBarItem.show();
}

// ── Timestamp helper ────────────────────────────────────────────────────────
function getCurrentTime() {
  var d = new Date();
  return (
    d.getDate() + "/" + (d.getMonth() + 1) + "/" + d.getFullYear() +
    " @ " + d.getHours() + ":" + d.getMinutes() + ":" + d.getSeconds()
  );
}

// ── B2: Connect with race-condition fix ────────────────────────────────────
// Only one connection attempt is ever in-flight. Callers that arrive while
// connecting are queued and notified together when ready (or on error).
var connected = false;
var connecting = false;
var pendingConnectCallbacks = [];

function drainConnectCallbacks(err) {
  var callbacks = pendingConnectCallbacks.slice();
  pendingConnectCallbacks = [];
  connecting = false;
  callbacks.forEach(function (cb) { cb(err); });
}

var connect = function (callback) {
  output(getCurrentTime() + " > [sync-helper] connect");

  // Already connected — call immediately
  if (connected) {
    return callback();
  }

  // Connection in progress — queue the callback
  if (connecting) {
    pendingConnectCallbacks.push(callback);
    return;
  }

  // Start a new connection
  connecting = true;
  pendingConnectCallbacks.push(callback);

  var doConnect = function (password) {
    ftp.connect(Object.assign({}, ftpConfig, password ? { password: password } : {}));
  };

  var needPassword = (
    ((ftpConfig.protocol === "sftp" || ftpConfig.protocol === "scp") &&
      !ftpConfig.password && !ftpConfig.privateKeyPath) ||
    !ftpConfig.password
  );

  ftp.onready(function () {
    connected = true;
    setConnectionStatus(true);

    var afterSetup = function (err) {
      if (err) {
        connected = false;
        setConnectionStatus(false);
        drainConnectCallbacks(err);
      } else {
        drainConnectCallbacks(null);
      }
    };

    if (ftpConfig.protocol === "sftp") {
      ftp.goSftp(afterSetup);
    } else if (ftpConfig.passive) {
      ftp.pasv(afterSetup);
    } else {
      afterSetup(null);
    }
  });

  ftp.onerror(function (err) {
    connected = false;
    setConnectionStatus(false);
    drainConnectCallbacks(err);
  });

  ftp.onclose(function () {
    output(getCurrentTime() + " > [ftp-express] connection closed");
    connected = false;
    setConnectionStatus(false);
  });

  if (needPassword) {
    vscode.window
      .showInputBox({
        prompt: '[ftp-express] Password for "' + ftpConfig.host + '"',
        password: true
      })
      .then(function (password) {
        doConnect(password);
      });
  } else {
    doConnect(null);
  }
};

// ── B1: Serial BFS remote file listing ─────────────────────────────────────
// Replaces the old unbounded-concurrent fan-out. Processes directories one
// at a time from a queue — never opens more than one ftp.list() at once.
var listRemoteFiles = function (rootPath, callback) {
  output(getCurrentTime() + " > [ftp-express] listRemoteFiles: " + rootPath);
  rootPath = upath.toUnix(rootPath);

  var allFiles = [];
  var queue = [rootPath];

  function processNext() {
    if (queue.length === 0) {
      // Strip root prefix from all names
      allFiles.forEach(function (item) {
        if (_.startsWith(item.name, rootPath)) {
          item.name = item.name.replace(rootPath, "");
        }
        if (item.name[0] === "/") item.name = item.name.substr(1);
        if (onPrepareRemoteProgress) onPrepareRemoteProgress(item.name);
      });
      allFiles = _.sortBy(allFiles, function (item) { return item.name; });
      return callback(null, allFiles);
    }

    var dir = queue.shift();  // one directory at a time (serial)
    ftp.list(dir, function (err, remoteFiles) {
      if (err) {
        if (err.code === 450) return processNext(); // empty/non-existent dir → skip
        return callback(err);
      }

      if (!remoteFiles || remoteFiles.length === 0) return processNext();

      remoteFiles.forEach(function (fileInfo) {
        if (fileInfo.name === "." || fileInfo.name === "..") return;

        var fullPath = upath.toUnix(path.join(dir, fileInfo.name));

        if (isIgnored(fullPath, ftpConfig.allow, ftpConfig.ignore)) return;

        if (fileInfo.type === "d") {
          allFiles.push({ name: fullPath, isDir: true });
          queue.push(fullPath);  // enqueue subdirectory — processed later, serially
        } else {
          allFiles.push({ name: fullPath, size: fileInfo.size, isDir: false });
        }
      });

      processNext();  // serial: only proceed after this listing is fully processed
    });
  }

  processNext();
};

// ── Single-level listing (used by list-command) ────────────────────────────
var listOneDeepRemoteFiles = function (remotePath, callback) {
  output(getCurrentTime() + " > [ftp-express] listRemoteFiles: " + remotePath);
  remotePath = upath.toUnix(remotePath);
  ftp.list(remotePath, function (err, remoteFiles) {
    if (err) {
      if (err.code === 450) return callback(null, []);
      return callback(err);
    }

    var result = [];
    if (!remoteFiles || remoteFiles.length === 0) return callback(null, result);

    remoteFiles.forEach(function (fileInfo) {
      if (isIgnored(path.join(remotePath, fileInfo.name), ftpConfig.allow, ftpConfig.ignore)) return;
      if (fileInfo.name === "." || fileInfo.name === "..") return;

      var remoteItemPath = upath.toUnix(path.join(remotePath, fileInfo.name));
      if (fileInfo.type !== "d") {
        result.push({ name: remoteItemPath, size: fileInfo.size, isDir: false });
      } else {
        result.push({ name: remoteItemPath, isDir: true });
      }
    });

    result.forEach(function (item) {
      if (_.startsWith(item.name, remotePath)) {
        item.path = item.name;
        item.name = item.name.replace(remotePath, "");
      }
    });
    result = _.sortBy(result, function (item) { return item.name; });
    callback(null, result);
  });
};

var ListRemoteFilesByPath = function (remotePath, callback) {
  connect(function (err) {
    if (err) return callback(err);
    listOneDeepRemoteFiles(remotePath, callback);
  });
};

var deleteRemoteFile = function (remoteFilePath) {
  return new Promise(function (resolve, reject) {
    connect(function (err) {
      if (err) return reject(err);
      output(getCurrentTime() + " > [ftp-express] deletRemoteFile: " + remoteFilePath);
      ftp.delete(remoteFilePath, function (err) {
        if (err) reject(err);
        else resolve({ success: true, path: remoteFilePath });
      });
    });
  });
};

// ── Local file listing ──────────────────────────────────────────────────────
var listLocalFiles = function (localPath, rootPath, callback, options) {
  output(getCurrentTime() + " > [ftp-express] listLocalFiles:" + localPath);
  var files = [];

  fswalk.walk(
    localPath,
    function (basedir, filename, stat, next) {
      var filePath = path.join(basedir, filename);
      if (isIgnored(filePath, ftpConfig.allow, ftpConfig.ignore)) return next();
      filePath = filePath.replace(localPath, "");
      filePath = upath.toUnix(filePath);
      if (filePath[0] === "/") filePath = filePath.substr(1);

      if (onPrepareLocalProgress) onPrepareLocalProgress(filePath);
      files.push({ name: filePath, size: stat.size, isDir: stat.isDirectory() });
      next();
    },
    function (err) {
      callback(err, files);
    }
  );
};

// ── Sync object builder ──────────────────────────────────────────────────────
var prepareSyncObject = function (remoteFiles, localFiles, options, callback) {
  var from = options.upload ? localFiles : remoteFiles;
  var to = options.upload ? remoteFiles : localFiles;

  var skipIgnores = function (file) {
    return isIgnored(path.join(options.remotePath, file.name), ftpConfig.allow, ftpConfig.ignore);
  };

  _.remove(from, skipIgnores);
  _.remove(to, skipIgnores);

  var filesToUpdate = [];
  var filesToAdd = [];
  var dirsToAdd = [];
  var filesToRemove = [];
  var dirsToRemove = [];

  if (options.mode === "force") {
    from.forEach(function (fromFile) {
      var toEq = to.find(function (f) { return f.name === fromFile.name; });
      if (toEq && !fromFile.isDir) filesToUpdate.push(fromFile.name);
      if (!toEq) {
        if (fromFile.isDir) dirsToAdd.push(fromFile.name);
        else filesToAdd.push(fromFile.name);
      }
    });
  } else {
    from.forEach(function (fromFile) {
      var toEq = to.find(function (f) { return f.name === fromFile.name; });
      if (!toEq && !fromFile.isDir) filesToAdd.push(fromFile.name);
      if (!toEq && fromFile.isDir) dirsToAdd.push(fromFile.name);
      if (toEq) toEq.wasOnFrom = true;
      if (toEq && toEq.size !== fromFile.size && !fromFile.isDir) filesToUpdate.push(fromFile.name);
    });
  }

  if (options.mode === "full") {
    to.filter(function (f) { return !f.wasOnFrom; }).forEach(function (toFile) {
      if (toFile.isDir) dirsToRemove.push(toFile.name);
      else filesToRemove.push(toFile.name);
    });
  }

  callback(null, {
    _readMe:
      "Review list of sync operations, then use FTP Express: Commit command to accept changes. " +
      "Note that if you're not in your root directory then all the parent directories will also be uploaded",
    _warning: "This file should not be saved, reopened review file won't work!",
    filesToUpdate: filesToUpdate,
    filesToAdd: filesToAdd,
    dirsToAdd: dirsToAdd,
    filesToRemove: filesToRemove,
    dirsToRemove: dirsToRemove
  });
};

var totalOperations = function (sync) {
  return (
    sync.filesToUpdate.length +
    sync.filesToAdd.length +
    sync.dirsToAdd.length +
    sync.filesToRemove.length +
    sync.dirsToRemove.length
  );
};

var onPrepareRemoteProgress, onPrepareLocalProgress, onSyncProgress;

// ── Prepare ──────────────────────────────────────────────────────────────────
var prepareSync = function (options, callback) {
  connect(function (err) {
    if (err) return callback(err);
    listRemoteFiles(options.remotePath, function (err, remoteFiles) {
      if (err) return callback(err);
      listLocalFiles(options.localPath, options.rootPath, function (err, localFiles) {
        if (err) return callback(err);
        prepareSyncObject(remoteFiles, localFiles, options, callback);
      }, options);
    });
  });
};

// ── Execute sync (local download) ─────────────────────────────────────────
var executeSyncLocal = function (sync, options, callback) {
  if (onSyncProgress != null)
    onSyncProgress(sync.startTotal - totalOperations(sync), sync.startTotal);

  var replaceFile = function (fileToReplace) {
    var local = path.join(options.localPath, fileToReplace);
    var remote = upath.toUnix(path.join(options.remotePath, fileToReplace));
    output(getCurrentTime() + " > [ftp-express] syncLocal replace: " + remote);
    ftp.get(remote, local, function (err) {
      if (err) return callback(err);
      executeSyncLocal(sync, options, callback);
    });
  };

  if (sync.dirsToAdd.length > 0) {
    var dirToAdd = sync.dirsToAdd.pop();
    var localPath = path.join(options.localPath, dirToAdd);
    output(getCurrentTime() + " > [ftp-express] syncLocal createDir: " + dirToAdd);
    mkdirp(localPath).then(function () {
      executeSyncLocal(sync, options, callback);
    }).catch(function (err) {
      callback(err);
    });
  } else if (sync.filesToAdd.length > 0) {
    replaceFile(sync.filesToAdd.pop());
  } else if (sync.filesToUpdate.length > 0) {
    replaceFile(sync.filesToUpdate.pop());
  } else if (sync.filesToRemove.length > 0) {
    var fileToRemove = sync.filesToRemove.pop();
    var localPath = path.join(options.localPath, fileToRemove);
    output(getCurrentTime() + " > [ftp-express] syncLocal removeFile: " + fileToRemove);
    fs.unlink(localPath, function (err) {
      if (err) return callback(err);
      executeSyncLocal(sync, options, callback);
    });
  } else if (sync.dirsToRemove.length > 0) {
    var dirToRemove = sync.dirsToRemove.pop();
    var localPath = path.join(options.localPath, dirToRemove);
    // B3 Fix: was incorrectly logging dirToAdd here
    output(getCurrentTime() + " > [ftp-express] syncLocal removeDir: " + dirToRemove);
    fs.rmdir(localPath, function (err) {
      if (err) return callback(err);
      executeSyncLocal(sync, options, callback);
    });
  } else {
    callback();
  }
};

// ── Execute sync (remote upload) ──────────────────────────────────────────
var executeSyncRemote = function (sync, options, callback) {
  if (onSyncProgress != null)
    onSyncProgress(sync.startTotal - totalOperations(sync), sync.startTotal);

  var replaceFile = function (fileToReplace) {
    var local = path.join(options.localPath, fileToReplace);
    var remote = upath.toUnix(path.join(options.remotePath, fileToReplace));
    output(getCurrentTime() + " > [ftp-express] syncRemote replace: " + local);
    ftp.put(local, remote, function (err) {
      if (err) return callback(err);
      executeSyncRemote(sync, options, callback);
    });
  };

  if (sync.dirsToAdd.length > 0) {
    var dirToAdd = sync.dirsToAdd.shift();
    var remotePath = upath.toUnix(path.join(options.remotePath, dirToAdd));
    output(getCurrentTime() + " > [ftp-express] syncRemote createDir: " + dirToAdd);
    ftp.mkdir(remotePath, function (err) {
      if (err) return callback(err);
      executeSyncRemote(sync, options, callback);
    }, true);
  } else if (sync.filesToAdd.length > 0) {
    replaceFile(sync.filesToAdd.shift());
  } else if (sync.filesToUpdate.length > 0) {
    replaceFile(sync.filesToUpdate.shift());
  } else if (sync.filesToRemove.length > 0) {
    var fileToRemove = sync.filesToRemove.pop();
    var remotePath = upath.toUnix(path.join(options.remotePath, fileToRemove));
    output(getCurrentTime() + " > [ftp-express] syncRemote removeFile: " + fileToRemove);
    ftp.delete(remotePath, function (err) {
      if (err) return callback(err);
      executeSyncRemote(sync, options, callback);
    });
  } else if (sync.dirsToRemove.length > 0) {
    var dirToRemove = sync.dirsToRemove.pop();
    var remotePath = upath.toUnix(path.join(options.remotePath, dirToRemove));
    output(getCurrentTime() + " > [ftp-express] syncRemote removeDir: " + dirToRemove);
    ftp.rmdir(remotePath, function (err) {
      if (err) return callback(err);
      executeSyncRemote(sync, options, callback);
    });
  } else {
    callback();
  }
};

// ── Ensure remote directory exists ────────────────────────────────────────
var ensureDirExists = function (remoteDir, callback) {
  ftp.list(path.posix.join(remoteDir, ".."), function (err, list) {
    if (err) {
      ensureDirExists(path.posix.join(remoteDir, ".."), function () {
        ensureDirExists(remoteDir, callback);
      });
    } else if (_.some(list, function (f) { return f.name === path.basename(remoteDir); })) {
      callback();
    } else {
      ftp.mkdir(remoteDir, function (err) {
        if (err) callback(err);
        else callback();
      }, true);
    }
  });
};

// ── Single-file upload ────────────────────────────────────────────────────
var uploadFile = function (localPath, rootPath, callback) {
  output(getCurrentTime() + " > [sync-helper] uploading: " + path.parse(localPath).base);
  var remotePath = upath.toUnix(path.join(ftpConfig.remote, localPath.replace(rootPath, "")));
  var remoteDir = upath.toUnix(path.dirname(remotePath));

  connect(function (err) {
    if (err) return callback(err);
    var putFile = function () {
      ftp.put(localPath, remotePath, function (err) { callback(err); });
    };
    if (remoteDir !== ".") {
      ensureDirExists(remoteDir, function (err) {
        if (err) return callback(err);
        putFile();
      });
    } else {
      putFile();
    }
  });
};

// ── Single-file download ──────────────────────────────────────────────────
var downloadFile = function (localPath, rootPath, callback) {
  output(getCurrentTime() + " > [sync-helper] downloading: " + path.parse(localPath).base);
  var remotePath = upath.toUnix(path.join(ftpConfig.remote, localPath.replace(rootPath, "")));
  var remoteDir = upath.toUnix(path.dirname(remotePath));

  connect(function (err) {
    if (err) return callback(err); // B4 Fix: was missing 'return' — code fell through to getFile()
    var getFile = function () {
      ftp.get(remotePath, localPath, function (err) { callback(err); });
    };
    if (remoteDir !== ".") {
      ensureDirExists(remoteDir, function (err) {
        if (err) return callback(err);
        getFile();
      });
    } else {
      getFile();
    }
  });
};

// ── Top-level execute ─────────────────────────────────────────────────────
var executeSync = function (sync, options, callback) {
  output(getCurrentTime() + " > [ftp-express] sync starting");
  sync.startTotal = totalOperations(sync);
  connect(function (err) {
    if (err) return callback(err);
    if (options.upload) executeSyncRemote(sync, options, callback);
    else executeSyncLocal(sync, options, callback);
  });
};

// ── Public API ────────────────────────────────────────────────────────────
var helper = {
  useConfig: function (config) {
    if (!ftpConfig || ftpConfig.protocol !== config.protocol) {
      ftp =
        config.protocol === "sftp" ? new SftpWrapper() :
          config.protocol === "scp" ? new ScpWrapper() :
            new FtpWrapper();
    }
    ftpConfig = config;
  },
  getConfig: function () {
    return ftpConfig;
  },
  prepareSync: prepareSync,
  ListRemoteFilesByPath: ListRemoteFilesByPath,
  deleteRemoteFile: deleteRemoteFile,
  executeSync: executeSync,
  totalOperations: totalOperations,
  uploadFile: uploadFile,
  downloadFile: downloadFile,
  disconnect: function () {
    ftp.end();
    connected = false;
    connecting = false;
    pendingConnectCallbacks = [];
    setConnectionStatus(false);
  },
  onPrepareRemoteProgress: function (callback) { onPrepareRemoteProgress = callback; },
  onPrepareLocalProgress: function (callback) { onPrepareLocalProgress = callback; },
  onSyncProgress: function (callback) { onSyncProgress = callback; }
};

module.exports = function () {
  return helper;
};
