// Builds a quiet sine tone. Click the ezdac~ to hear it.
//
//   make run NAME=notebook FILE=examples/sine.js
//
// Running it again replaces the objects. They stay available to later cells and
// files: osc.message("float", 330)

for (const name of ["ex_osc", "ex_gain", "ex_dac"]) {
    const old = p.getnamed(name);
    if (old) p.remove(old);
}

function add(name, y, ...text) {
    const object = p.newdefault(450, y, ...text);
    object.varname = name;
    return object;
}

let osc = add("ex_osc", 200, "cycle~", 220);
let gain = add("ex_gain", 240, "*~", 0.1);
let dac = add("ex_dac", 280, "ezdac~");

p.connect(osc, 0, gain, 0);
p.connect(gain, 0, dac, 0);
p.connect(gain, 0, dac, 1);

print("created", osc, gain, dac);
