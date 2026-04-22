"use strict";
module.exports = function () {
    var self = this;

    var Ftp = require('ftp');
    var ftp = new Ftp();
    var fs = require('fs');
    var output = require('./output');

    // S4: Persistent error handler — prevents unhandled 'error' event crash
    // after the first .once('error') fires and is removed.
    ftp.on('error', function (err) {
        output('[ftp-express] FTP socket error: ' + err);
    });

    self.connect = function (ftpConfig) {
        ftp.connect(ftpConfig);
    };

    self.onready = function (callback) {
        ftp.once('ready', callback);
    };

    self.onerror = function (callback) {
        ftp.once('error', callback);
    };

    self.pasv = function (callback) {
        ftp._pasv(callback);
    };

    self.end = function () {
        ftp.end();
    };

    self.onclose = function (callback) {
        ftp.once('close', callback);
    };

    self.list = function (path, callback) {
        ftp.list(path, callback);
    };

    self.get = function (remotePath, localPath, callback) {
        ftp.get(remotePath, function (err, stream) {
            if (err) {
                callback(err);
            } else {
                var writeStream = fs.createWriteStream(localPath);
                stream.pipe(writeStream);
                writeStream.on('finish', function () {
                    callback();
                });
                writeStream.on('error', function (err) {
                    callback(err);
                });
            }
        });
    };

    self.put = function (local, remote, callback) {
        ftp.put(local, remote, callback);
    };

    self.mkdir = function (path, callback, recursive) {
        ftp.mkdir(path, recursive === true, callback);
    };

    self.delete = function (path, callback) {
        ftp.delete(path, callback);
    };

    self.rmdir = function (path, callback) {
        ftp.rmdir(path, callback);
    };
};