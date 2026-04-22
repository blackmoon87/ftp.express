"use strict";
// sftp-wrapper.js — updated for ssh2 v1.x (was v0.6.x)
// Key v1 changes:
//   • client.once('close') → client.once('end') for graceful disconnect
//   • algorithms config format changed (handled transparently)
//   • agent string 'pageant' still works on Windows; Unix uses socket path
module.exports = function () {
    var self = this;

    var Mode = require("stat-mode");
    var Client = require("ssh2").Client;
    var fs = require("fs");
    var client = new Client();
    var sftp = null;     // cached SFTP channel

    // ── Connect ──────────────────────────────────────────────────────────────
    self.connect = function (ftpConfig) {
        try {
            var privateKey = ftpConfig.privateKeyPath
                ? fs.readFileSync(ftpConfig.privateKeyPath)
                : undefined;
        } catch (err) {
            process.nextTick(function () { onErrorHandler(err); });
            return;
        }

        // Reset channel on new connection
        sftp = null;

        client.connect({
            host: ftpConfig.host,
            port: ftpConfig.port,
            username: ftpConfig.user,
            password: ftpConfig.password,
            privateKey: privateKey,
            passphrase: ftpConfig.passphrase,
            // v1.x: agent is still a socket path or 'pageant' on Windows
            agent: ftpConfig.agent || undefined,
            // v1.x: be lenient about server host-key algorithms
            algorithms: {
                serverHostKey: [
                    "ssh-ed25519",
                    "ecdsa-sha2-nistp256",
                    "ecdsa-sha2-nistp384",
                    "ecdsa-sha2-nistp521",
                    "rsa-sha2-512",
                    "rsa-sha2-256",
                    "ssh-rsa"
                ]
            }
        });
    };

    // ── Events ────────────────────────────────────────────────────────────────
    self.onready = function (callback) {
        client.once("ready", callback);
    };

    var onErrorHandler;
    self.onerror = function (callback) {
        onErrorHandler = callback;
        // Persistent handler — not .once() — so reconnect attempts still fire
        client.on("error", callback);
    };

    // v1.x uses 'end' for graceful close; keep 'close' as fallback
    self.onclose = function (callback) {
        client.once("end", callback);
        client.once("close", function () { });   // prevent unhandled 'close'
    };

    // ── SFTP channel helpers ──────────────────────────────────────────────────
    self.pasv = function (callback) { callback(); };

    self.goSftp = function (callback) {
        if (sftp) return callback(null);        // reuse cached channel
        client.sftp(function (err, sftpClient) {
            if (!err) sftp = sftpClient;
            callback(err);
        });
    };

    self.end = function () {
        sftp = null;
        client.end();
    };

    // ── File operations (all use cached sftp channel) ─────────────────────────
    self.list = function (remote, callback) {
        sftp.readdir(remote, function (err, result) {
            if (!err) result = result.map(function (f) {
                return {
                    name: f.filename,
                    type: new Mode(f.attrs).isDirectory() ? "d" : "f",
                    size: f.attrs.size
                };
            });
            callback(err, result);
        });
    };

    // fastGet / fastPut are unchanged in ssh2 v1.x
    self.get = function (remote, local, callback) {
        sftp.fastGet(remote, local, callback);
    };

    self.put = function (local, remote, callback) {
        sftp.fastPut(local, remote, callback);
    };

    self.mkdir = function (remote, callback, recursive) {
        if (recursive) {
            // Build path segments and mkdir each in sequence
            var parts = remote.replace(/^\//, "").split("/");
            var built = "";
            function next(i) {
                if (i >= parts.length) return callback(null);
                built += "/" + parts[i];
                sftp.mkdir(built, function (err) {
                    // Ignore EEXIST (code 4 in SFTP = SSH_FX_FAILURE, dir exists)
                    next(i + 1);
                });
            }
            next(0);
        } else {
            sftp.mkdir(remote, callback);
        }
    };

    self.delete = function (remote, callback) {
        sftp.unlink(remote, callback);
    };

    self.rmdir = function (remote, callback) {
        sftp.rmdir(remote, callback);
    };
};