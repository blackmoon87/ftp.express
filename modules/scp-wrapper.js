"use strict";
// scp-wrapper.js — rewritten to use ssh2 v1.x directly (drop scp2 internals)
// scp2 package bundles old vulnerable ssh2; we bypass it and use the main ssh2.
module.exports = function () {
	var self = this;

	var fs = require("fs");
	var Mode = require("stat-mode");
	var Client = require("ssh2").Client;

	var client = new Client();
	var sftp = null;     // cached SFTP channel
	var config = {};
	var onErrorHandler;

	// ── Connect ───────────────────────────────────────────────────────────────
	self.connect = function (ftpConfig) {
		try {
			var privateKey = ftpConfig.privateKeyPath
				? fs.readFileSync(ftpConfig.privateKeyPath)
				: undefined;
		} catch (err) {
			process.nextTick(function () { if (onErrorHandler) onErrorHandler(err); });
			return;
		}

		sftp = null;

		config = {
			host: ftpConfig.host,
			port: ftpConfig.port,
			username: ftpConfig.user,
			password: ftpConfig.password,
			privateKey: privateKey,
			passphrase: ftpConfig.passphrase,
			agent: ftpConfig.agent || undefined,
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
		};

		client.connect(config);
	};

	// ── Events ────────────────────────────────────────────────────────────────
	self.onready = function (callback) {
		client.once("ready", callback);
	};

	self.onerror = function (callback) {
		onErrorHandler = callback;
		client.on("error", callback);
	};

	self.onclose = function (callback) {
		client.once("end", callback);
		client.once("close", function () { });
	};

	// ── SFTP channel helpers ───────────────────────────────────────────────────
	self.pasv = function (callback) { callback(); };

	self.goSftp = function (callback) {
		if (sftp) return callback(null);
		client.sftp(function (err, sftpClient) {
			if (!err) sftp = sftpClient;
			callback(err);
		});
	};

	function getSftp(callback) {
		if (sftp) return callback(null, sftp);
		client.sftp(function (err, sftpClient) {
			if (!err) sftp = sftpClient;
			callback(err, sftpClient);
		});
	}

	self.end = function () {
		sftp = null;
		client.end();
	};

	// ── File operations ────────────────────────────────────────────────────────
	self.list = function (remote, callback) {
		getSftp(function (err, sftpClient) {
			if (err) return callback(err);
			sftpClient.readdir(remote, function (err, result) {
				if (!err) result = result.map(function (f) {
					return {
						name: f.filename,
						type: new Mode(f.attrs).isDirectory() ? "d" : "f",
						size: f.attrs.size
					};
				});
				callback(err, result);
			});
		});
	};

	self.get = function (remote, local, callback) {
		getSftp(function (err, sftpClient) {
			if (err) return callback(err);
			sftpClient.fastGet(remote, local, callback);
		});
	};

	self.put = function (local, remote, callback) {
		getSftp(function (err, sftpClient) {
			if (err) return callback(err);
			sftpClient.fastPut(local, remote, callback);
		});
	};

	self.mkdir = function (remote, callback) {
		getSftp(function (err, sftpClient) {
			if (err) return callback(err);
			sftpClient.mkdir(remote, callback);
		});
	};

	self.delete = function (remote, callback) {
		getSftp(function (err, sftpClient) {
			if (err) return callback(err);
			sftpClient.unlink(remote, callback);
		});
	};

	self.rmdir = function (remote, callback) {
		getSftp(function (err, sftpClient) {
			if (err) return callback(err);
			sftpClient.rmdir(remote, callback);
		});
	};
};