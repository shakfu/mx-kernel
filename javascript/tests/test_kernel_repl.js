// Tests for javascript/kernel-repl.js. Run with: node javascript/tests/test_kernel_repl.js
//
// The script runs in a fresh global scope with stand-ins for the Max functions
// it uses. Behaviour specific to [v8] still has to be checked in Max.

var assert = require("assert");
var fs = require("fs");
var path = require("path");
var vm = require("vm");

var source = fs.readFileSync(path.join(__dirname, "..", "kernel-repl.js"), "utf8");

function session() {
    var s = { sent: [], named: [], id: 0 };
    var env = {
        outlet: function () { s.sent.push(Array.prototype.slice.call(arguments)); },
        messnamed: function () { s.named.push(Array.prototype.slice.call(arguments)); },
        patcher: { maxclass: "patcher" }
    };
    s.context = vm.createContext(env);
    vm.runInContext("function Dict(name) { this.name = name; }", s.context);
    vm.runInContext(source, s.context);
    // Run one cell; return what was sent, without the outlet number and cell id.
    s.run = function (code) {
        s.sent = [];
        s.id++;
        s.context.cell(s.id);
        s.context.execute(code);
        return s.sent;
    };
    s.value = function (code) {
        var sent = s.run(code);
        assert.deepStrictEqual(sent[0].slice(0, 4), [0, "cell", s.id, "result"], code);
        return sent[0].slice(4).join("|");
    };
    return s;
}

var tests = {
    "returns the value of the last expression": function (s) {
        assert.strictEqual(s.value("1+1"), "2");
        assert.strictEqual(s.value("var a = 2;\na * 3"), "6");
        assert.strictEqual(s.value("'text'"), "text");
        assert.strictEqual(s.value("null"), "null");
        assert.strictEqual(s.value("[1, {a: 2}]"), '[1,{"a":2}]');
        assert.strictEqual(s.value("{a: 1, b: 2}"), '{"a":1,"b":2}');
        assert.strictEqual(s.value("{ var q = 4; q + 1 }"), "5");
    },
    "a cell without a value completes with no output": function (s) {
        assert.deepStrictEqual(s.run("var x = 1"), [[0, "cell", 1, "result"]]);
        assert.deepStrictEqual(s.run(""), [[0, "cell", 2, "result"]]);
    },
    "declarations persist between cells": function (s) {
        s.run("var a = 1; let b = 2; const c = 3\nlet d = 4\nconst {e, f} = {e: 5, f: 6}, [g] = [7]");
        assert.strictEqual(s.value("[a,b,c,d,e,f,g]"), "[1,2,3,4,5,6,7]");
        s.run("function twice(n) { return n * 2 }\nclass Foo { get v() { return 9 } }");
        assert.strictEqual(s.value("twice(new Foo().v)"), "18");
        s.run("class Bar extends Foo {}\nlet bar = new Bar()");
        assert.strictEqual(s.value("bar.v"), "9");
        s.run("const c = 30"); // re-running a cell must not fail
        assert.strictEqual(s.value("c"), "30");
    },
    "only top-level declarations are rewritten": function (s) {
        assert.strictEqual(s.value("let i = 1; { let i = 2 }\ni"), "1");
        assert.strictEqual(s.value("var o = []; for (let k = 0; k < 2; k++) o.push(() => k)\no.map(f => f())"), "[0,1]");
        assert.strictEqual(s.value("'; let a'"), "; let a");
        assert.strictEqual(s.value("`x\nlet a ${`\nconst ${1 + 1}`}`"), "x\nlet a \nconst 2");
        assert.strictEqual(s.value("/[/'\"]; let/.source"), "[/'\"]; let");
        assert.strictEqual(s.value("var n = 8; n / 2 / 2 // let it"), "2");
        assert.strictEqual(s.value("/* let */ ({let: 1}).let"), "1");
        assert.strictEqual(s.value("var r = 'a'\n.concat('b'); r"), "ab");
    },
    "errors fail the cell": function (s) {
        assert.deepStrictEqual(s.run("nope"),
            [[0, "cell", 1, "result", "error", "ReferenceError", "nope is not defined"]]);
        assert.strictEqual(s.run("1 +")[0][5], "SyntaxError");
        assert.deepStrictEqual(s.run("throw 'plain'")[0].slice(4), ["error", "Error", "plain"]);
    },
    "print streams before the result": function (s) {
        assert.deepStrictEqual(s.run("print('a', 1, {b: 2}); 3"),
            [[0, "print", "stdout", 'a 1 {"b":2}'], [0, "cell", 1, "result", "3"]]);
    },
    "max values are named, and dicts are sent as dicts": function (s) {
        assert.strictEqual(s.value("p"), "<patcher>");
        assert.strictEqual(s.value("[{maxclass: 'cycle~', varname: 'osc'}]"), '["<cycle~ osc>"]');
        assert.deepStrictEqual(s.run("new Dict('mydict')"), [[0, "cell", 3, "dict", "mydict"]]);
        assert.strictEqual(s.value("var y = {}; y.y = y; y"), "[object Object]");
    },
    "%max sends messages to Max": function (s) {
        assert.deepStrictEqual(
            s.run("%max\n// a comment\nhidemenubar\nlaunchbrowser https://www.python.org\n; max runtime 0 externs\n"),
            [[0, "cell", 1, "result"]]);
        s.run("%max showmenubar");
        assert.deepStrictEqual(s.named, [
            ["max", "hidemenubar"],
            ["max", "launchbrowser", "https://www.python.org"],
            ["max", "runtime", 0, "externs"],
            ["max", "showmenubar"]]);
    },
    "%script sends script messages to thispatcher": function (s) {
        var sent = s.run("%script\nnewdefault thatgraph1 10 10 filtergraph~\n"
                         + 'script newobject newobj @text "cycle~ 440" @varname osc\nmove osc 10 -2.5\n');
        assert.deepStrictEqual(sent, [
            [1, "script", "newdefault", "thatgraph1", 10, 10, "filtergraph~"],
            [1, "script", "newobject", "newobj", "@text", "cycle~ 440", "@varname", "osc"],
            [1, "script", "move", "osc", 10, -2.5],
            [0, "cell", 1, "result"]]);
        assert.deepStrictEqual(s.named, []);
    },
    "an empty or unknown magic fails the cell": function (s) {
        assert.strictEqual(s.run("%max")[0][5], "SyntaxError");
        assert.strictEqual(s.run("%script\n\n")[0][5], "SyntaxError");
        assert.strictEqual(s.run("%toString\nx")[0][5], "SyntaxError");
    },
    "the example files run": function (s) {
        var example = function (name) {
            return s.run(fs.readFileSync(path.join(__dirname, "..", "..", "examples", name), "utf8"));
        };
        var objects = [], cords = [];
        Object.assign(s.context.patcher, {
            newdefault: function (x, y, cls) {
                var o = { maxclass: cls, varname: "" };
                objects.push(o);
                return o;
            },
            getnamed: function (n) { return objects.find(function (o) { return o.varname === n; }) || null; },
            remove: function (o) { objects.splice(objects.indexOf(o), 1); },
            connect: function (a, i, b, j) { cords.push([a.varname, i, b.varname, j]); },
            apply: function (f) { objects.forEach(f); }
        });

        assert.deepStrictEqual(example("sine.js"), [
            [0, "print", "stdout", "created <cycle~ ex_osc> <*~ ex_gain> <ezdac~ ex_dac>"],
            [0, "cell", 1, "result"]]);
        assert.deepStrictEqual(cords, [["ex_osc", 0, "ex_gain", 0], ["ex_gain", 0, "ex_dac", 0], ["ex_gain", 0, "ex_dac", 1]]);
        example("sine.js"); // replaces, does not duplicate
        assert.strictEqual(objects.length, 3);
        assert.strictEqual(s.value("osc"), "<cycle~ ex_osc>"); // visible to later cells

        assert.strictEqual(example("list_objects.js")[0][4], "cycle~  (ex_osc)\n*~  (ex_gain)\nezdac~  (ex_dac)");
        assert.deepStrictEqual(example("graphs.txt"), [
            [1, "script", "newdefault", "thatgraph1", 450, 200, "filtergraph~"],
            [1, "script", "newdefault", "thatgraph2", 450, 350, "filtergraph~"],
            [0, "cell", 5, "result"]]);
    },
    "completion": function (s) {
        function tab(text) {
            s.sent = [];
            s.context.complete(7, text.length, text);
            assert.deepStrictEqual(s.sent[0].slice(0, 3), [0, "matches", 7], text);
            return { start: s.sent[0][3], names: s.sent[0].slice(4) };
        }
        s.run("var calls = 0; function danger() { calls++; return {a: 1} }");
        s.run("let oscillator = {maxclass: 'cycle~', getattrnames: () => ['frequency', 'phase'], getboxattrnames: () => ['bgcolor']}");
        s.context.patcher.apply = function (f) { [{varname: "osc1"}, {varname: ""}, {varname: "dac"}].forEach(f); };

        assert.deepStrictEqual(tab("1 + oscil"), { start: 4, names: ["oscillator"] });
        assert.ok(tab("prin").names.includes("print"));
        assert.ok(tab("oscillator.").names.includes("rect"));
        assert.ok(!tab("oscillator.").names.includes("hasOwnProperty"));
        assert.deepStrictEqual(tab("oscillator.getatt"), { start: 11, names: ["getattr", "getattrnames"] });
        assert.deepStrictEqual(tab('oscillator.getattr("fr'), { start: 20, names: ["frequency"] });
        assert.deepStrictEqual(tab("oscillator.setboxattr('").names, ["bgcolor"]);
        assert.deepStrictEqual(tab('p.getnamed("').names, ["dac", "osc1"]);
        assert.ok(tab("p.newd").names.includes("newdefault"));
        assert.deepStrictEqual(tab("Math.sq").names, ["sqrt"]);
        assert.ok(tab("'text'; [1].x; var str = ''; Math.max.app").names.includes("apply"));
        assert.deepStrictEqual(tab("%"), { start: 0, names: ["%max", "%script"] });
        assert.deepStrictEqual(tab("%script\nmov").names, []);

        // Nothing to offer, and nothing called.
        ["", "nope.", "danger().", "null.", "1."].forEach(function (text) {
            assert.deepStrictEqual(tab(text).names, [], text);
        });
        assert.strictEqual(s.value("calls"), "0");
    },
    "cells cannot replace the message handlers": function (s) {
        s.run("var cell = 1; execute = 2");
        assert.strictEqual(s.value("5"), "5");
    },
    "promises answer the cell that returned them": async function (s) {
        var resolve;
        s.context.later = new Promise(function (r) { resolve = r; });
        assert.deepStrictEqual(s.run("later"), []);
        s.run("1");
        s.sent = [];
        resolve("done");
        await new Promise(setImmediate);
        assert.deepStrictEqual(s.sent, [[0, "cell", 1, "result", "done"]]);
        s.run("Promise.reject(new TypeError('bad'))");
        await new Promise(setImmediate);
        assert.deepStrictEqual(s.sent, [[0, "cell", 3, "result", "error", "TypeError", "bad"]]);
    }
};

(async function () {
    var failed = 0;
    for (var name in tests) {
        try {
            await tests[name](session());
        } catch (e) {
            failed++;
            console.log("FAIL  " + name + "\n" + e.stack);
        }
    }
    console.log((Object.keys(tests).length - failed) + " passed, " + failed + " failed");
    process.exit(failed === 0 ? 0 : 1);
})();
