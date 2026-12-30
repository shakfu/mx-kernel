# kernel

A Jupyter kernel embedded in a Max external. A Jupyter client (console,
notebook, or Lab) connects to a running Max patch over ZMQ and drives it: cells
typed in Jupyter arrive at the object's left outlet, and the patch answers with
a `result` message that becomes the cell's output.

The object is a bridge, not an evaluator. It does not interpret Max code
itself -- what a cell *means* is whatever your patch does with the text.

## Quick start

Create the object, connect both outlets, and start it:

```
[kernel @name mykernel @debug 1]
|          |
[print out] [print status]
```

Send it `start`. The Max console shows the connection file path:

```
kernel: connection file: ~/.local/share/jupyter/runtime/kernel-mykernel.json
kernel: shell=52431 control=52432 iopub=52433 stdin=52434 hb=52435
kernel: started successfully
```

Then connect from a terminal:

```sh
make connect NAME=mykernel
```

or directly:

```sh
uv run jupyter console --existing ~/.local/share/jupyter/runtime/kernel-mykernel.json \
  --ZMQTerminalInteractiveShell.include_other_output=True
```

Without that option, which `make connect` sets, the console shows output sent
between cells only after the next cell runs.

To connect JupyterLab instead, start it with external kernels enabled:

```sh
uvx --from jupyterlab jupyter-lab \
  --ServerApp.allow_external_kernels=True \
  --ServerApp.external_connection_dir=$HOME/.local/share/jupyter/runtime
```

The running patch is then listed by the server as a kernel named `mx-kernel`.

## The wire contract

This is the whole protocol between the object and your patch. Everything else
is detail.

**Kernel to patch** (left outlet):

| Message | When |
|---------|------|
| `code execute <text>` | A Jupyter cell was run. `<text>` is the cell's contents as a single symbol. |
| `code complete <id> <cursor> <text>` | Tab was pressed at position `<cursor>` in `<text>`. Optional to answer, with `matches`. |

**Patch to kernel** (inlet):

| Message | Effect |
|---------|--------|
| `result <text...>` | Completes the running cell. The text becomes `Out[n]`. With no text, the cell completes without output. |
| `result error <ename> <evalue...>` | Fails the running cell with that error name and message. |
| `print <text...>` | Streams one line to the client without completing the cell. A newline is appended. |
| `print stderr <text...>` | Same, on stderr. `print stdout ...` is also accepted. |
| `dict <dict-name>` | Sends a named Max dictionary as JSON, completing the cell. |
| `matches <id> <start> <names...>` | Answers `code complete <id> ...`. Each name can replace the text from `<start>` to the cursor. Must arrive within 300 ms. |
| `cell <id> result\|print\|dict <args...>` | Same as above, but only for the cell with that id. Discarded with a console warning if that cell is no longer waiting. |

**Kernel to patch** (right outlet, status):

| Message | When |
|---------|------|
| `cell <id>` | Sent immediately before each `code execute`. Identifies the cell for `cell <id> ...` replies. |
| `started connection_file <path>` | `start` succeeded. |
| `stopped` | `stop` succeeded. |
| `shutdown` | A Jupyter client requested shutdown. Not emitted for a `stop` sent from the patch, which reaches the same code path inside xeus. |
| `kernel info <json>` | Reply to `info`. |
| `eval <args...>` | Echo of an `eval` message. |

### Closing the loop

Nothing answers a cell unless you wire it. The minimal echo patch:

```
[kernel @name mykernel]
 |    ^
 |    |
[route code]
 |
[route execute]
 |
[prepend result]
 |
(back to the kernel inlet)
```

With that in place:

```
In [1]: hello
Out[1]: 'hello'
```

Without it, every cell waits for `@timeout` seconds and then fails with
`MaxTimeout`. That is the intended signal: a cell that nobody answered did not
succeed.

### A patch that evaluates rather than echoes

The echo loop above proves the round trip but computes nothing: `1+1` comes
back as `1+1`. `patchers/kernel-calc.maxpat` is the same loop with an evaluator in
the middle, so `1+1` comes back as `2`:

```
[kernel @name calc @timeout 10]
 |    ^
 |    |
[route code]
 |
[route execute]
 |
[js calc.js]        <- emits a complete `result ...` message
 |
(back to the kernel inlet)
```

`javascript/calc.js` parses the expression itself rather than calling `eval`,
so a cell cannot execute arbitrary code, and it works in both the classic `[js]`
engine and `[v8]`. It supports the usual operators with correct precedence
(`^` binds tightest and is right associative), parentheses, `pi` and `e`, and
the common `Math` functions.

It emits the whole message, both paths included:

```
result 2
result error ZeroDivisionError division by zero
```

so a bad expression fails the cell with a real error rather than returning the
word "error" as a value. The parser has its own tests (`make test` runs them
when node is present).

Two things this example illustrates about the wire contract:

- **The cell text arrives as the message selector.** `[route execute]` strips
  the leading `execute`, and what remains is a single symbol, so downstream it
  is the message *name* with no arguments. `calc.js` rebuilds the text from
  `messagename` plus any arguments, which is why it works either way.
- **`Out[n]` should be the value.** Anything explanatory belongs in `print`, so
  the result stays machine-readable.

### Sending a file

`jupyter run` sends a file as a single cell, whatever language the patch
evaluates:

```sh
make run NAME=notebook FILE=examples/sine.js
```

It stops waiting after 10 seconds without output.

### A JavaScript notebook

`patchers/kernel-v8.maxpat` evaluates cells as JavaScript in `[v8 kernel-repl.js]`.
It requires Max 9.

```js
osc = p.newdefault(450, 300, "cycle~", 440)   // p is the patcher
dac = p.newdefault(450, 360, "ezdac~")
p.connect(osc, 0, dac, 0)
```

- Variables, functions and classes persist between cells. A top-level `let` or
  `const` becomes `var`, so a cell can be run again.
- The value of the last expression becomes the output. A `Dict` is shown as
  JSON. A cell with no value shows nothing.
- Tab completes variables, object members, attribute names (`osc.getattr("`) and
  named objects (`p.getnamed("`).
- `print(...)` writes to the client. `post(...)` writes to the Max console.
- A returned promise is awaited, up to `@timeout`. Top-level `await` is not
  supported.

A cell that starts with `%max` sends
[messages to Max](https://docs.cycling74.com/userguide/controlling_max_with_messages/),
one per line:

```
%max
hidemenubar
launchbrowser https://www.python.org
```

A cell that starts with `%script` sends `script` messages to
[`[thispatcher]`](https://docs.cycling74.com/reference/thispatcher/):

```
%script
newdefault thatgraph1 10 10 filtergraph~
newdefault thatgraph2 10 200 filtergraph~
```

In `jupyter console`, Return after `%max` or `%script` starts the block and an
empty line runs it. A single message can follow on the same line:
`%max hidemenubar`. Max reports errors in these messages only in the Max
console, so the cell still succeeds.

Cells run on Max's main thread with full access to the patcher. A cell that
never finishes freezes Max, and there is no way to interrupt it.

## Messages

- **bang** -- output a bang from the right outlet.
- **start** -- allocate ports, write the connection file, and begin serving.
  Safe to call again after `stop`, or after a
  client shuts the kernel down.
- **stop** -- stop serving and delete the connection file. The object can be
  restarted with `start`.
- **info** -- report implementation, version, language, and whether the kernel
  is currently running, to the Max console and the right outlet.
- **eval `<args...>`** -- echo the arguments out the right outlet with an `eval`
  selector. This is a patch-side convenience and does **not** reach a Jupyter
  client; use `print` for that.
- **result `<text...>`** -- answer the cell that is currently executing.
- **result error `<ename> <evalue...>`** -- fail the cell that is currently
  executing.
- **print `[stdout|stderr] <text...>`** -- send stream output to the client.
  One message is one line: a newline is appended unless the text already ends
  in one.
- **dict `<dict-name>`** -- serialise a registered Max dictionary to JSON and
  send it as the cell's result, as `application/json` with a `text/plain`
  copy. Nested dictionaries
  and atomarrays are converted recursively.
- **cell `<id> result|print|dict <args...>`** -- reply to a specific cell. See
  "How results are matched to cells".

## Attributes

- **name** (symbol) -- names the connection file
  (`kernel-<name>.json`). Characters outside `A-Za-z0-9._-` are stripped so the
  name cannot escape the runtime directory. Defaults to `max-<address>`.
- **debug** (0/1) -- verbose logging to the Max console.
- **timeout** (int, seconds, default 30) -- how long a cell waits for a
  `result` before failing with `MaxTimeout`. Set `@timeout 0` for
  fire-and-forget: cells return `ok` as soon as the code reaches the outlet,
  without waiting for any answer. Waiting no longer blocks the kernel -- see
  "Execution model" -- so a long timeout costs responsiveness nothing.
  Set it before `start`.

## How results are matched to cells

A plain `result` answers whichever cell is executing when it arrives. That is
correct for a patch that replies synchronously.

A patch that replies later (`[delay]`, a network request, a long render) can
outlast `@timeout`, and its plain `result` would then answer the next cell. Such
a patch should store the `cell <id>` from the right outlet when the code
arrives, and reply with `cell <id> result <text>`. A reply to a cell that is no
longer waiting is discarded. Ids are not reused while the object exists.

This matters because the failure it prevents is silent. Previously an extra or
late `result` was delivered as the answer to the *next* cell, and every
subsequent cell stayed off by one -- wrong output attributed to the wrong
input, with no error anywhere.

A `result` that arrives when no cell is running is not discarded: it is
converted to stream output and shown with the next cell, so nothing is lost but
nothing masquerades as a result either.

## Output outside a cell

`print` works whenever the kernel is running, whether or not a cell is. The text
goes to the Jupyter client, not the Max console.

During a cell it is delivered as the waiting thread drains the queue, so a
long-running patch can stream progress and then answer:

```
print working on it
print still going
result done
```

produces two stream lines followed by `Out[n]: done`.

While the kernel is idle, output is published from the server loop's idle tick.
Jupyter's IOPub socket is owned by that thread and ZMQ sockets are not
thread-safe, so Max's main thread queues the text and the server thread
publishes it on its next poll -- within the poll interval (50ms), not at the
next cell.

This depends on the local timed-poll patch against xeus-zmq
(`source/patches/xeus-zmq-0003-*`). Without it the server thread blocks indefinitely
between requests, there is no idle tick, and queued output waits for the next
cell.

## Manual test walkthrough

`external.cpp` cannot be unit tested, so the round trip is checked by hand.
This is the procedure; `help/kernel.maxhelp` has it already wired.

**1. Start the kernel.** Create `[kernel @name test @debug 1 @timeout 30]` and
send `start`. The Max console should report a connection file and five ports.

**2. Connect.** Run `make connect NAME=test`. You should get an `In [1]:`
prompt with no exception on connect. (An exception here means the vendored
xeus-zmq patch has been lost -- see `source/patches/README.md`.)

**3. Jupyter to Max.** Type anything. The left outlet should emit
`code execute "hello world"`. With nothing wired back, the cell fails after 30
seconds with `MaxTimeout`, which is the correct signal for an unanswered cell.

**4. Max to Jupyter.** Wire the loop shown above, then re-run the cell. It
should return immediately as `Out[1]`. Send an error instead to check the
other path:

```
result error MaxError "something went wrong"
```

**5. Streaming.** Send two `print` messages and then a `result` while a cell is
waiting. Both lines should appear before the result, and the cell should
complete only on the `result`.

**6. Result matching.** Send a `result` while no cell is running. It should
appear promptly as stream output in the client -- not as the next cell's
`Out[n]`. Then answer one cell twice; the second answer must not become the
next cell's output.

**7. Dictionaries.** Populate a `[dict mydict]`, then send `dict mydict`. The
cell output should be valid JSON.

**8. Restart.** Send `stop`, then `start` again. The kernel should come back up
with a fresh connection file, and a newly attached client should work. (This
is the path that used to be broken: `stop` left the kernel pointer set, so the
next `start` reported "already running".)

**9. Shutdown.** With a client attached, send a shutdown request from Jupyter.
The right outlet should emit `shutdown`, and the object should still execute
cells after a subsequent `start`.

**10. Teardown.** Delete the object while a client is connected, then quit Max.
Max should exit without hanging and without a crash report. If the Max console
warns that the server thread did not stop in time, the xeus-zmq timed-poll
patch is missing -- run `make patch-thirdparty` and rebuild.

**11. Idle output.** With a client attached and no cell running, send
`print hello`. It should appear in the client within a fraction of a second,
without needing to run a cell.

## Execution model

Cells are executed asynchronously. `execute_request` hands the code to Max and
returns immediately without replying; the cell is completed later from the
server loop's idle tick, when Max answers or the timeout expires.

This matters because the server loop polls the shell *and* control channels on
one thread and dispatches inline. Waiting for Max inside the request would park
that thread, so nothing else was served -- including `shutdown_request` and
`interrupt_request` on the control channel, which the Jupyter protocol requires
to be answerable *during* execution. A patch that never replied made the kernel
unreachable for the full `@timeout`.

xeus supports this directly: `execute_request` is registered as a non-blocking
handler, and the reply callback carries its own request context and publishes
the trailing `idle` status itself.

Cells still run one at a time. A request that arrives while another is in
flight is queued and handed to Max when its turn comes, which is what the shell
channel promises.

One visible consequence: xeus publishes `execute_input` when a request is
dispatched, not when it starts running. A client that queues several cells at
once will see all their `In[n]` numbers appear immediately, with outputs
filling in as each completes.

### Output attribution

xeus keeps a single request context and every `publish_*` reads it, so a
request arriving mid-flight would otherwise overwrite it and put the running
cell's output on the newer cell. `max_interpreter` overrides
`set_request_context`/`get_request_context` so a deferred cell publishes under
its own context. `tests/test_interpreter.cpp` pins this.

## Threading

- The kernel runs on its own thread. `start` returns immediately.
- Kernel thread to Max: messages go through a queue and a `qelem`, so
  `outlet_anything` is only ever called on Max's main thread.
- Max to kernel thread: a second queue, drained by the server loop.
- `execute_request_impl` and the idle callback both run on the server thread,
  so the pending-cell queue needs no lock.
- The object's C++ state lives behind a pimpl (`t_kernel_impl`) allocated with
  `operator new`, so Max's C allocator never touches non-trivial C++ members.

## Shutdown

`stop` asks the server loop to exit, waits for its thread, and destroys the
kernel and ZMQ context. Deleting the object does the same before freeing
everything else.

This works because the vendored xeus-zmq is patched to poll with a timeout
(`source/patches/xeus-zmq-0003-*`). Upstream, the loop blocks in `poll_channels(-1)`
until a message arrives, so after `stop()` it never re-tests its stop flag and
never shuts its channels down; destroying the kernel then blocks forever
joining the publisher and heartbeat threads, which hangs Max on quit. The
project previously coped by leaking the kernel, the context, and the object's
own C++ state. That leak is gone.

Two safeguards remain:

- The wait for the thread has a 2 second deadline. If it expires -- which would
  mean the patch is missing or the loop is wedged -- the object falls back to
  the old behaviour, detaching the thread and leaking everything it can reach,
  and warns in the Max console. Freezing Max's main thread is never the right
  answer.
- The `qelem` notifier is cleared under a mutex before the `qelem` is freed, so
  even in that fallback case the kernel thread cannot signal freed memory.

`source/notes/shutdown_compromise.md` records the original diagnosis.
`tests/test_server_shutdown.cpp` pins the behaviour: it starts a real kernel and
asserts that stop, join and destruction all complete.

## Protocol support

Implemented: `execute_request`, `complete_request` (answered by the patch),
`inspect_request` (not found), `is_complete_request`, `kernel_info_request`,
`shutdown_request`. Protocol version 5.3, via xeus 5.2.4 and xeus-zmq 3.1.1.

Not implemented: inspection with real content, `interrupt_request`,
stdin / `input_request`, comms and widgets, rich media beyond a single mime
type per result.

## Building

From the repository root:

```sh
make build     # incremental
make rebuild   # clean build
make test      # unit tests
```

Output: `externals/kernel.mxo`. ZeroMQ is linked statically and signing uses
macOS's CommonCrypto, so the external needs no other libraries.
