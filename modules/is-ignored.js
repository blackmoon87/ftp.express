"use strict";
var upath = require("upath");
var output = require("./output");

function safeRegex(pattern) {
	try {
		return new RegExp(pattern);
	} catch (e) {
		output("[ftp-express] WARNING: Invalid ignore/allow pattern skipped: \"" + pattern + "\" — " + e.message);
		return null;
	}
}

module.exports = function (filePath, patterns_allowed, patterns_ignored) {
	filePath = upath.toUnix(filePath);

	var n = 0, skip = false;
	if (patterns_allowed.length > 0) {
		skip = true;
		for (n = 0; n < patterns_allowed.length; n++) {
			var re = safeRegex(patterns_allowed[n]);
			if (re && re.test(filePath)) {
				skip = false;
				break;
			}
		}
	}

	for (n = 0; n < patterns_ignored.length; n++) {
		var re = safeRegex(patterns_ignored[n]);
		if (re && re.test(filePath)) {
			skip = true;
			break;
		}
	}

	return skip;
};
