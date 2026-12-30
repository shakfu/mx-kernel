// Lists every object in the patch. Changes nothing.
//
//   make run NAME=notebook FILE=examples/list_objects.js

let objects = [];
p.apply(function (o) {
    objects.push(o.maxclass + (o.varname ? "  (" + o.varname + ")" : ""));
    return true;
});
objects.join("\n");
