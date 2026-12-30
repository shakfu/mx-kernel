# mx-kernel

Control a running Max patch from a Jupyter console or notebook.

Open `patchers/kernel-v8.maxpat`, connect a Jupyter client, and write JavaScript that runs inside Max:

```js
osc = p.newdefault(450, 300, "cycle~", 440)   // p is the patcher
osc.message("float", 220)
```

or send Max messages:

```
%script
newdefault thatgraph1 450 200 filtergraph~
```

The `[kernel]` object itself does not interpret code. It delivers each cell to your patch, and the patch's reply becomes the cell's output. The JavaScript notebook is one patch built on it; you can write your own for any language.

## Requirements

- macOS 10.15 or later on Intel, macOS 11 or later on Apple silicon

- Max 8 or 9. The JavaScript notebook needs Max 9

- [uv](https://docs.astral.sh/uv/), to run the Jupyter client

Windows is not supported. The code has Windows branches, but has never been built there.

## Install

Download `mx-kernel-<version>-macos.zip` from [Releases](https://github.com/shakfu/mx-kernel/releases), unzip it into `~/Documents/Max 9/Packages` (or `Max 8`), and clear the quarantine flag, since the build is not notarized:

```sh
xattr -dr com.apple.quarantine ~/Documents/Max\ 9/Packages/mx-kernel
```

Then restart Max.

### Build from source

This needs CMake 3.19+, the Xcode command line tools, and network access for the first build, which downloads ZeroMQ.

```sh
git submodule update --init --recursive
make build
make link      # symlink into your Max Packages folder
```

After an upgrade from 0.2.0 or earlier, run `make rebuild` once.

`make release` builds the universal package in `dist/`.

## Use

1. Open `patchers/kernel-v8.maxpat` and click `start`. The Max console shows the connection file.

   ![kernel-v8.maxpat after start, with the connection file in the Max console](media/1-v8-start.png)

2. In a terminal, connect:

   ```sh
   make connect NAME=notebook
   ```

3. Type a cell. Tab completes variables, object members and attribute names.

   ```js
   osc = p.newdefault(450, 300, 'cycle~', 440)
   ```

   ![Jupyter console after running the cell, with Tab completions for osc](media/2-jupyter-terminal.png)

   The new `cycle~ 440` object appears in the patch:

   ![kernel-v8.maxpat with the new cycle~ 440 object on the right](media/3-v8-end.png)

`NAME` is the object's `@name`. Without the repository, connect with:

```sh
uvx --from jupyter-console jupyter-console \
  --existing ~/.local/share/jupyter/runtime/kernel-notebook.json \
  --ZMQTerminalInteractiveShell.include_other_output=True
```

A cell that never finishes freezes Max and cannot be interrupted.

### Run a file

Send a file as one cell to the running patch:

```sh
make run NAME=notebook FILE=examples/sine.js
```

or, without the repository:

```sh
uvx --from jupyter-client jupyter-run \
  --existing ~/.local/share/jupyter/runtime/kernel-notebook.json sine.js
```

Variables from the file stay available to the console and to later files. An error exits with a nonzero status.

| Example | What it does |
|---------|--------------|
| `examples/sine.js` | Builds a quiet sine tone. Running it again replaces it |
| `examples/list_objects.js` | Lists the objects in the patch |
| `examples/graphs.txt` | Creates objects with `%script` messages |

### Patches

| Patch | Purpose |
|-------|---------|
| `patchers/kernel-v8.maxpat` | JavaScript notebook that can script the patcher (Max 9) |
| `patchers/kernel-calc.maxpat` | Calculator: `1+1` returns `2` |
| `patchers/kernel-test.maxpat` | Test rig for streaming, errors, timeouts, dicts |
| `help/kernel.maxhelp` | Minimal echo loop |

The messages, the wiring for your own patches, and JupyterLab setup are in [source/projects/kernel/README.md](source/projects/kernel/README.md).

## Make targets

| Target | Effect |
|--------|--------|
| `make build` | Incremental build of the external |
| `make rebuild` | Clean build |
| `make release` | Universal build, packaged in `dist/` |
| `make test` | Build and run the unit tests |
| `make clean` | Remove `build`, `build-test`, and `externals` |
| `make link` | Symlink into the Max `Packages` directory |
| `make setup` | `update-submodules` + `link` |
| `make connect [NAME=...]` | Attach `jupyter console` to a running kernel |
| `make run NAME=... FILE=...` | Send a file to a running kernel as one cell |
| `make patch-thirdparty` | Re-apply local patches to vendored dependencies |

## Tests

```sh
make test
```

The suite covers the Max-free modules: connection file handling, the thread-safe queues, and the interpreter's protocol semantics (result matching, timeouts, streaming, shutdown). It also starts a real ZMQ-backed kernel on loopback to verify that `stop()` is observed, the server thread joins, and the kernel destructor returns -- the shutdown path that used to hang Max. Those tests run under a watchdog, so a regression fails the suite instead of hanging it.

`external.cpp` is the only translation unit that needs the Max SDK and is excluded; behaviour that lives there still has to be checked by hand in Max -- `source/projects/kernel/README.md` describes the round trip to exercise.

## Project layout

```
source/projects/kernel/
  external.cpp      Max SDK interface -- the only Max-dependent file
  interpreter.cpp   Jupyter protocol semantics (xeus::xinterpreter)
  connection.cpp    Connection file, key generation, path handling
  types.h/.cpp      t_kernel_impl -- the pimpl shared across threads
  message_queue.h   Thread-safe queues and message structs
  version.h         Single source of the version string
  tests/            doctest unit tests
  thirdparty/       Vendored xeus, xeus-zmq, nlohmann/json, doctest
javascript/         kernel-repl.js (JavaScript cells) and calc.js (calculator), with tests
source/patches/     Local patches carried against the vendored trees
examples/           Files to send with `make run`
script/             Release packaging
source/notes/       Investigation records (historical)
```

## Asynchronous output

`print` sends stream output from Max to a connected client at any time -- during a cell, or while the kernel is idle.

Jupyter's IOPub socket belongs to the kernel's server thread and ZMQ sockets are not thread-safe, so Max's main thread cannot publish directly. Instead it queues, and the server thread publishes on its next idle poll tick. The vendored xeus-zmq is patched to poll with a timeout and invoke a callback on each idle tick, which is what makes that possible; see [source/patches/README.md](source/patches/README.md).

The same patch fixes the shutdown hang at its root, so the kernel is now stopped and destroyed normally rather than deliberately leaked.

## Vendored dependencies

`xeus`, `xeus-zmq`, `nlohmann/json`, and `doctest` are vendored as checked-in source under `source/projects/kernel/thirdparty`. Five local patches are carried against them. ZeroMQ and cppzmq are downloaded at build time, checked against a pinned hash, and linked statically. See [source/patches/README.md](source/patches/README.md). Refreshing a vendored dependency silently reverts them, so run `make patch-thirdparty` afterwards.

## Changelog

[CHANGELOG.md](CHANGELOG.md) records what changed in each version.

## Status

Working proof of concept. The round trip, restart, result matching, timeouts, streaming, asynchronous output and clean shutdown all work, and execution is asynchronous so a waiting cell no longer blocks the shell or control channels. The main gaps are no inspection content, no interrupt handler, and no Windows build.

## License

MIT (`LICENSE`), copyright Shakeeb Alireza.

Chosen to match the vendored dependencies, which are permissive: xeus and xeus-zmq are BSD-3, nlohmann/json and doctest are MIT, and Cycling '74's `max-sdk-base` is MIT. The vendored trees keep their own licences. The built external also contains ZeroMQ, unmodified, under MPL-2.0; `make release` includes its licence and a link to its source.

The repository was created under GPL-3, which arrived in the first commit as a repository-creation default -- the boilerplate placeholders were never filled in and no source file carried a licence header. Relicensed to MIT in 0.2.0, which is unilateral here since there is only one contributor.
