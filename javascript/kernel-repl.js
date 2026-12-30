// Notebook interpreter for [kernel]. Load it with [v8 kernel-repl.js] (Max 9).
//
// Cells are JavaScript, evaluated in this object's global scope. A cell that
// starts with %max holds messages to Max itself, and one that starts with
// %script holds [thispatcher] script messages, one per line. See patchers/kernel-v8.maxpat
// for the wiring and source/projects/kernel/README.md for usage.
//
// Inlet:    cell <id>, execute <text>, complete <id> <cursor> <text>
// Outlet 0: replies, to [kernel]
// Outlet 1: script messages, to [thispatcher]

inlets = 1;
outlets = 2;

(function (host) {
    var globalEval = eval; // called indirectly, so cells run in global scope
    var cellId = 0;

    // eval scopes let, const and class to the cell. Rewrite the top-level ones
    // so later cells can see them. Strings, templates, comments, regular
    // expressions and nested code are left alone.
    function persistDeclarations(src) {
        var token = /\/\/[^\n]*|\/\*[\s\S]*?\*\/|"(?:\\[\s\S]|[^"\\\n])*"|'(?:\\[\s\S]|[^'\\\n])*'|[A-Za-z_$][\w$]*|\d[\w.]*|\s+|[\s\S]/g;
        var regex = /\/(?:\\.|\[(?:\\.|[^\]\\\n])*\]|[^\/\\\n\[])+\/[a-z]*/y;
        var out = "", depth = 0, prev = "", m;

        while ((m = token.exec(src))) {
            var t = m[0];
            if (/^(\s|\/\/|\/\*)/.test(t)) {
                if (t.indexOf("\n") >= 0 && prev !== "") prev += "\n";
                out += t;
                continue;
            }
            var last = prev.trim();
            if (t === "`") {
                t = src.slice(m.index, templateEnd(src, m.index));
                token.lastIndex = m.index + t.length;
            } else if (t === "/" && (/^$|[(,=:\[!&|?{};+\-*%~^<>]$/.test(last)
                                     || /^(return|typeof|case|in|of|void|delete)$/.test(last))) {
                regex.lastIndex = m.index;
                var r = regex.exec(src);
                if (r) {
                    t = r[0];
                    token.lastIndex = m.index + t.length;
                }
            } else if (t === "{" || t === "(" || t === "[") {
                depth++;
            } else if (t === "}" || t === ")" || t === "]") {
                depth--;
            } else if (depth === 0 && (last === "" || last === ";" || last === "}"
                                       || prev !== last)) {
                var rest = src.slice(token.lastIndex);
                var name;
                if ((t === "let" || t === "const") && /^\s*[\w$\[{]/.test(rest)) {
                    t = "var";
                } else if (t === "class" && (name = /^\s+([\w$]+)/.exec(rest))) {
                    t = "var " + name[1] + " = class";
                }
            }
            out += t;
            prev = t;
        }
        return out;
    }

    // Index just past the template literal that starts at i.
    function templateEnd(src, i) {
        for (i++; i < src.length; i++) {
            if (src[i] === "\\") {
                i++;
            } else if (src[i] === "`") {
                return i + 1;
            } else if (src[i] === "$" && src[i + 1] === "{") {
                var depth = 1;
                for (i += 2; i < src.length && depth > 0; i++) {
                    if (src[i] === "`") i = templateEnd(src, i) - 1;
                    else if (src[i] === "{") depth++;
                    else if (src[i] === "}") depth--;
                }
                i--;
            }
        }
        return src.length;
    }

    function isObjectLiteral(code) {
        if (!/^\s*\{/.test(code)) return false;
        try {
            new Function("return (" + code + "\n)");
            return true;
        } catch (e) {
            return false;
        }
    }

    function run(code) {
        return isObjectLiteral(code)
            ? globalEval("(" + code + "\n)")
            : globalEval(persistDeclarations(code));
    }

    // Text for a value. Max objects are named, since they do not serialise.
    function describe(value) {
        if (value === null || typeof value !== "object") return String(value);
        if (value instanceof Error) return value.name + ": " + value.message;
        if (typeof value.maxclass === "string") {
            return "<" + value.maxclass + (value.varname ? " " + value.varname : "") + ">";
        }
        try {
            return JSON.stringify(value, function (key, v) {
                if (typeof v === "function") return "<function>";
                return v && typeof v === "object" && typeof v.maxclass === "string"
                    ? describe(v) : v;
            });
        } catch (e) {
            return String(value); // cyclic
        }
    }

    function print() {
        outlet(0, "print", "stdout", Array.prototype.map.call(arguments, describe).join(" "));
    }

    function succeed(id, value) {
        if (value === undefined) {
            outlet(0, "cell", id, "result");
        } else if (typeof Dict !== "undefined" && value instanceof Dict) {
            outlet(0, "cell", id, "dict", value.name);
        } else {
            outlet(0, "cell", id, "result", describe(value));
        }
    }

    function fail(id, err) {
        var isError = err && typeof err === "object" && err.name;
        outlet(0, "cell", id, "result", "error",
               isError ? String(err.name) : "Error",
               isError ? String(err.message) : describe(err));
    }

    // Split one line of Max message text into atoms.
    function atoms(line) {
        return (line.match(/"(?:\\.|[^"\\])*"|[^\s"]+/g) || []).map(function (t) {
            if (t[0] === '"') return t.slice(1, -1).replace(/\\(.)/g, "$1");
            return /^[-+]?(\d+\.?\d*|\.\d+)(e[-+]?\d+)?$/i.test(t) ? Number(t) : t;
        });
    }

    var magics = {
        max: function (message) { messnamed("max", ...message); },
        script: function (message) { outlet(1, "script", ...message); }
    };

    function runMagic(name, text) {
        if (!Object.prototype.hasOwnProperty.call(magics, name)) {
            throw new SyntaxError("unknown magic %" + name + " (use %max or %script)");
        }
        var messages = text.split("\n").map(function (line) {
            line = line.trim();
            if (line.indexOf("//") === 0) return [];
            var message = atoms(line.replace(/^;\s*/, ""));
            // Accept lines pasted from the Max docs: "; max ...", "script ...".
            return message[0] === name ? message.slice(1) : message;
        }).filter(function (message) { return message.length > 0; });

        if (messages.length === 0) {
            throw new SyntaxError("%" + name + " needs at least one message");
        }
        messages.forEach(magics[name]);
    }

    function definePatcher() {
        // Not at load time: the patcher is not ready then.
        if (host.p === undefined) host.p = host.patcher;
    }

    // Documented members of Max's native objects, which may not be enumerable.
    var PATCHER = ("apply applydeep applydeepif applyif box bringtofront connect count "
        + "disconnect filepath firstobject getattr getattrnames getlogical getnamed "
        + "hiddenconnect locked maxclass message name newdefault newobject parentclass "
        + "parentpatcher remove sendtoback setattr wind").split(" ");
    var MAXOBJ = ("background boxtext getattr getattrnames getboxattr getboxattrnames "
        + "getvalueof help hidden ignoreclick maxclass message nextobject patchcords "
        + "patcher rect selected setattr setattrdefault setboxattr setboxattrdefault "
        + "setvalueof subpatcher understands valid varname").split(" ");

    function memberNames(value) {
        if (value === null || value === undefined) return [];
        var names = [];
        if (typeof value === "object" && typeof value.maxclass === "string") {
            names = value.maxclass === "patcher" ? PATCHER : MAXOBJ;
        }
        for (var o = Object(value); o; o = Object.getPrototypeOf(o)) {
            // toString and the like are noise on every object but Object.prototype.
            if (Object.getPrototypeOf(o) === null && o !== value) break;
            names = names.concat(Object.getOwnPropertyNames(o));
        }
        return names;
    }

    // Value of a dotted path such as a.b.c. Looks names up; never calls anything.
    function lookup(path) {
        var parts = path.split(".");
        var value = globalEval(parts[0]);
        for (var i = 1; i < parts.length; i++) value = value[parts[i]];
        return value;
    }

    // Names a method accepts as its first argument.
    function argumentNames(object, method) {
        if (/^[gs]etattr/.test(method)) return object.getattrnames();
        if (/^[gs]etboxattr/.test(method)) return object.getboxattrnames();
        if (method === "getnamed") {
            var names = [];
            object.apply(function (o) {
                if (o.varname) names.push(o.varname);
                return true;
            });
            return names;
        }
        return [];
    }

    // The text being completed and the names that could replace it.
    function candidates(before) {
        var PATH = "([A-Za-z_$][\\w$]*(?:\\.[A-Za-z_$][\\w$]*)*)";
        var m;
        if ((m = /^\s*(%\w*)$/.exec(before))) {
            return [m[1], Object.keys(magics).map(function (n) { return "%" + n; })];
        }
        if (/^\s*%/.test(before)) return ["", []];
        if ((m = new RegExp("(?:^|[^\\w$.])" + PATH + "\\.(\\w+)\\(\\s*[\"']([^\"']*)$").exec(before))) {
            return [m[3], argumentNames(lookup(m[1]), m[2])];
        }
        if ((m = new RegExp("(?:^|[^\\w$.])" + PATH + "\\.([\\w$]*)$").exec(before))) {
            return [m[2], memberNames(lookup(m[1])).filter(isIdentifier)];
        }
        if ((m = /(?:^|[^\w$.])([A-Za-z_$][\w$]*)$/.exec(before))) {
            return [m[1], memberNames(host).concat(memberNames(globalEval("this"))).filter(isIdentifier)];
        }
        return ["", []];
    }

    function isIdentifier(name) {
        return /^[A-Za-z$][\w$]*$/.test(name);
    }

    host.print = print;

    host.complete = function (id, cursor, text) {
        var partial = "", names = [];
        try {
            definePatcher();
            var found = candidates(String(text).slice(0, cursor));
            partial = found[0];
            names = Array.from(new Set(Array.from(found[1], String))).filter(function (n) {
                return n.indexOf(partial) === 0;
            }).sort();
        } catch (e) {
            // An undefined name or invalid object has nothing to offer.
        }
        outlet(0, "matches", id, cursor - partial.length, ...names);
    };

    host.cell = function (id) { cellId = id; };

    host.execute = function (code) {
        var id = cellId; // a promise may settle after the next cell has started
        code = String(code);
        try {
            definePatcher();
            var magic = /^\s*%(\w+)/.exec(code);
            if (magic) {
                runMagic(magic[1], code.slice(magic[0].length));
                succeed(id);
                return;
            }

            var value = run(code);
            if (value && typeof value.then === "function") {
                value.then(function (v) { succeed(id, v); }, function (e) { fail(id, e); });
            } else {
                succeed(id, value);
            }
        } catch (e) {
            fail(id, e);
        }
    };

    // Max calls these by name, so a cell that reassigned one would break the
    // notebook.
    ["cell", "execute", "complete"].forEach(function (name) {
        Object.defineProperty(host, name, {
            value: host[name], enumerable: true, writable: false, configurable: false
        });
    });
})(this);
