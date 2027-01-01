# Telemetry for Praetorium

[![Windows x64 tests on main](https://github.com/debuggin/praetorium-telemetry/actions/workflows/windows.yml/badge.svg?branch=main)](https://github.com/debuggin/praetorium-telemetry/actions/workflows/windows.yml)
[![Linux x64 tests on main](https://github.com/debuggin/praetorium-telemetry/actions/workflows/linux-x64.yml/badge.svg?branch=main)](https://github.com/debuggin/praetorium-telemetry/actions/workflows/linux-x64.yml)
[![Linux arm64 tests on main](https://github.com/debuggin/praetorium-telemetry/actions/workflows/linux-arm64.yml/badge.svg?branch=main)](https://github.com/debuggin/praetorium-telemetry/actions/workflows/linux-arm64.yml)
[![macOS Intel tests on main](https://github.com/debuggin/praetorium-telemetry/actions/workflows/macos.yml/badge.svg?branch=main)](https://github.com/debuggin/praetorium-telemetry/actions/workflows/macos.yml)
[![Release and its tests](https://github.com/debuggin/praetorium-telemetry/actions/workflows/release.yml/badge.svg?event=push)](https://github.com/debuggin/praetorium-telemetry/actions/workflows/release.yml)
[![Latest version](https://img.shields.io/github/v/release/debuggin/praetorium-telemetry)](https://github.com/debuggin/praetorium-telemetry/releases/latest)
[![Apache 2.0 licence](https://img.shields.io/github/license/debuggin/praetorium-telemetry)](LICENSE)

This plugin gives [Praetorium](https://github.com/debuggin/praetorium) a page with live telemetry: which services are
reporting, their metrics, their traces, their logs, and a map of which service calls which. It also has four cards for your boards. The data comes from a
[GreptimeDB](https://greptime.com) that your programs send OpenTelemetry to, whatever they're written in.

<a href="images/page-dark.webp">
  <picture>
    <source media="(prefers-color-scheme: light)" srcset="images/page-light.webp">
    <img src="images/page-dark.webp" alt="The page: the services, when each of them sent something, and their metrics">
  </picture>
</a>

The pictures here show the programs we build a game server with, on a normal working day.

## What it shows

**The page.** On the left you choose a service, or all of them, and what you want to see of it: **Metrics**, **Traces**,
**Logs** or the **Map**. On a phone, **Services & view** opens those choices. The buttons at the top set the length of time, from 15 minutes to
7 days. To look closer at a moment, drag over it in a curve, and click the time at the top to get back to now. In the menu page
you can also type a text, and you get the metrics and spans with that in their name and the logs that say it, or the trace with
that id. New traces and logs come in by themselves.

![A stretch of time is chosen in a curve, the whole page follows, and a click on the time at the top goes back to now](images/curve.gif)

**Services.** Above the metrics, each service has a row of dots that shows when it sent spans and log lines. The larger the dot,
the more there were, and red means that a span failed or an error was logged. Click a row, and the page shows only that service.
In the list on the left, a red dot means that a service had errors in the chosen time, and a glow means that it's reporting
right now.

**A metric.** Click its name to see it larger, choose a service or pin it to a board. A gauge is shown as its mean in each time
step, and a counter as how much was added per second. You can split both by one of their labels. Beside each service stands its
last value. If nothing came for more than three minutes, the value is dimmed and you see how old it is. A
narrow card shows only the age, and you find the value in the details.

**A histogram** is a heat map. Time goes from left to right, and each row is one of the ranges that your program counts in, with
the highest at the top. The hotter a cell, the more measurements fell into that range at that time. Point at a cell or tap it, and
you see the time, the range, how many there were and their share of that step. In the details, the bars beside the map show the
whole step, and a click or a tap keeps it there.

<a href="images/histogram-dark.webp">
  <picture>
    <source media="(prefers-color-scheme: light)" srcset="images/histogram-light.webp">
    <img src="images/histogram-dark.webp" alt="The details of a histogram: the heat map with one step chosen, and beside it a bar for each range">
  </picture>
</a>

**Logs.** Each service has a panel of its own, with how many lines and errors it wrote in the chosen time. **Stream** puts all
services together, the newest line first. **Warnings** includes the errors, and **Errors** leaves only those. While you point at
a list or have scrolled down in it, it stays put and tells you how many lines are new.

<a href="images/logs-dark.webp">
  <picture>
    <source media="(prefers-color-scheme: light)" srcset="images/logs-light.webp">
    <img src="images/logs-dark.webp" alt="The logs of three services beside each other, each with its number of lines and errors">
  </picture>
</a>

**A trace.** Click a trace and it takes the whole page. On the left are its spans over time, as a tree you can fold, and on the
right is everything about the span you've chosen: how long it took, where that time went, its attributes, events, links and log
lines. Click a value to copy it. It starts with the span where a failure began, or with the first span if nothing failed.

<a href="images/trace-dark.webp">
  <picture>
    <source media="(prefers-color-scheme: light)" srcset="images/trace-light.webp">
    <img src="images/trace-dark.webp" alt="A trace of an export with failed spans: its spans over time, and beside them the first that failed, with its attributes">
  </picture>
</a>

- The bar of a span is solid while it worked itself and faint while it waited for the spans in it. Each service has a colour of
  its own. A dot on a bar is a log line, a ring is an event, and a red mark at its end is where something went wrong.
- Many equal spans under one are a single row that says how many there are, how long they took together and how long the slowest
  took. Unfold it to see each one.
- The arrows beside **failed** go from one failed span to the next, and the button between them leaves only those and the spans
  they're in. **Slowest path**, under **⋯**, goes from the top down to what the trace waited for the longest.
- To look closer at a part of the time, drag over the scale above the bars, or spread two fingers on the bars. With a mouse, you
  can also turn the wheel while you hold `Ctrl`. **All of the time** brings you back.
- Type into the search to find spans by their name or by one of their attributes. `Enter` goes to the next one.
- The logs of the whole trace are beside it on a wide screen, and under **Logs** on others. A log line takes you to its span.
- The arrows below the spans go to the next trace of the list you came from. **Metrics, traces and logs of this time**, under
  **⋯**, shows what else happened while it ran.

![A long trace: the arrows go from one failed span to the next, and the button between them leaves only those](images/failed.gif)

Traces with hundreds of thousands of spans open quickly too, because only the part you unfold is loaded.

**A log line.** Click it to get the whole line with all its attributes. If it was written in a trace, there's a picture of that
trace beside it, with the span and the moment marked. Click the picture to open the trace there.

**The map** has an arrow from each caller to the service it calls. The more calls, the thicker the line. It's red if any of
them failed, and the more of them did, the stronger the red. Click a line, and above the map you see how many calls there were, how
many failed and how long they took. **Show traces** lists the traces with those calls, and **Show failed** only those in which one
failed. Click a service to get a map of just that one, with those it calls and those that call it.

<a href="images/map-dark.webp">
  <picture>
    <source media="(prefers-color-scheme: light)" srcset="images/map-light.webp">
    <img src="images/map-dark.webp" alt="The map shows which services the world server, the cook and the data runner call. Both calls from the cook to navigation failed, and their line is selected">
  </picture>
</a>

- A call is a span whose parent belongs to another service. A service that calls itself has a small loop at its corner.
- Where several lines run together, click again to get to the next one.
- A dashed box is something that sends no spans itself, such as a database or another company's server. It's there when the span
  that calls it says its name, in an attribute such as `db.system.name` or `server.address`.
- Drag to move the map, and turn the wheel or use two fingers to zoom. With the keyboard, `Tab` goes from one service to the next,
  `Enter` opens it, and `0` shows all again.
- New calls change the lines, but the services stay where they are. **Show all** arranges them afresh.
- On a phone, the services are below each other, and what you see of a line comes up from the bottom.

**On a board.** The same page can stand beside the cards of a
[board](https://github.com/debuggin/praetorium/blob/main/docs/boards.md), for a screen you use by finger. Click **Arrange**, then
**Pages**, and add **Telemetry**. When you're done, swipe to it. It needs no keyboard, and when you come back later, it opens
with what you looked at last.

**Cards.** When you arrange a board, these are under **Add card**:

| Card | What it shows |
|---|---|
| Metric | one metric, which you choose on the card |
| Latest errors | the errors of the last six hours, from logs and from failed spans |
| Long runs | how far an import, a build or anything else long is, how fast it's going, about how long it still takes, or since when it hasn't moved |
| Services | the services with their errors, as on the page |

<a href="images/cards-dark.webp">
  <picture>
    <source media="(prefers-color-scheme: light)" srcset="images/cards-light.webp">
    <img src="images/cards-dark.webp" alt="The four cards on a board: the services and when they sent something, the latest errors, one metric as a curve, and how far a long run is">
  </picture>
</a>

For **Long runs**, choose a metric that counts what's done, and then one that says how much there is, or a fixed number. Or
put your runs into the settings, as shown below.

## Install it

You need [Praetorium](https://github.com/debuggin/praetorium), and a GreptimeDB that Praetorium's machine can reach. If your
Praetorium is too old for this plugin, it says so on the plugin's page. Then update Praetorium first.

The plugin itself needs no building. On a Mac with Apple silicon, [build Praetorium from
source](https://github.com/debuggin/praetorium#start-it); we don't test the plugin there.

1. Download `praetorium-telemetry-<version>.zip` from the [latest release](https://github.com/debuggin/praetorium-telemetry/releases/latest).
   The same zip works on Windows, Linux and macOS. You can check its SHA-256 hash against `SHA256SUMS` on that page.
   Extract the `telemetry` folder into `plugins` in [Praetorium's data folder](https://github.com/debuggin/praetorium/blob/main/docs/settings.md#the-data-folder).
   You should now have `plugins/telemetry/plugin.toml`.

   You can also install from source with Git. In PowerShell on Windows, run

   ```powershell
   git clone https://github.com/debuggin/praetorium-telemetry.git "$env:LOCALAPPDATA\praetorium\plugins\telemetry"
   ```

   On Linux, run

   ```sh
   git clone https://github.com/debuggin/praetorium-telemetry.git ~/.local/share/praetorium/plugins/telemetry
   ```

   On macOS, run

   ```sh
   git clone https://github.com/debuggin/praetorium-telemetry.git "$HOME/Library/Application Support/praetorium/plugins/telemetry"
   ```

2. If your GreptimeDB isn't at `http://127.0.0.1:4000`, add its address to `settings.toml` in the data folder, as shown below.
3. Restart Praetorium with `~/.praetorium/praetorium stop`, then `~/.praetorium/praetorium`. **Telemetry** is now at the end of
   the menu.

To update, replace `plugins/telemetry` with the folder from the new zip. If you installed with Git, run `git pull` in
the plugin's folder instead. Restart Praetorium after either update.

If your programs don't send anything yet, GreptimeDB's documentation tells you [how to send OpenTelemetry to
it](https://docs.greptime.com/user-guide/ingest-data/for-observability/opentelemetry/). Traces have to be sent with the header
`x-greptime-pipeline-name: greptime_trace_v1`.

## Settings

All of them go into Praetorium's `settings.toml`, which is in its data folder. Create the file if it isn't there. You only need
the settings you want to change, and Praetorium has to be restarted afterwards.

```toml
[plugins.telemetry.sources.store]
url = "http://127.0.0.1:4000/v1/sql?db=public"
token_file = "/home/you/.greptimedb/reader.txt"

[plugins.telemetry.settings]
top = ["http.server.request.duration", "process.cpu.utilization"]

[[plugins.telemetry.settings.runs]]
name = "Nightly import"
service = "nightly.import"
done = "import.rows.done"
of = "import.rows.planned"
```

Write the path of `token_file` in full, without `~`. Your home folder is `/home/you` on Linux, `/Users/you` on macOS and
`C:/Users/you` on Windows, with `/` there too.

| Setting | What it is |
|---|---|
| `url` | where GreptimeDB takes SQL, with the name of the database at the end |
| `token_file` | a file with the name and the password, as in `reader:secret`, if your GreptimeDB asks for them |
| `top` | metrics to show first, by the names your programs give them or by table name. The rest appear in groups by name. |
| `runs` | the runs on the card **Long runs**, for every new card of that kind. `done` is the metric that counts, `of` is the metric that says how much there is, or a number. You can leave out `service` and `of`. |
| `traces`, `logs` | the names of the tables, if they aren't `opentelemetry_traces` and `opentelemetry_logs` |

## What it asks your store

Praetorium only ever sends the queries in [`plugin.toml`](plugin.toml), and all they do is read. The page can fill in values,
such as the name of a service, but it can't send a query of its own, and neither can a phone. If your GreptimeDB has users, give
the plugin one that can only read.

Every query over your data has a limit. While somebody is looking at the page, it asks every few seconds if the chosen time is
an hour or less, and less often if it's longer. For the logs, it asks how many lines each service has, and then for the lines
of the panels you can see. For the map, it looks up the parent of every span in the chosen time, and it finds parents that began up
to two days before.

For a histogram, it also reads the step before the chosen time, because many programs send counts that only go up, and it needs
one to start from. If a count falls, the program was restarted, and the plugin counts from there.

## Work on it

There's nothing to build. After you've changed a script, reload the page, and after you've changed `plugin.toml`, restart
Praetorium. With Node 22.13 or newer, `npm test` runs the unit tests. For the browser tests, install Chrome and run
`npm ci` followed by `npm run test:browser`. How plugins work is in
Praetorium's [Write a plugin](https://github.com/debuggin/praetorium/blob/main/docs/writing-plugins.md).

To see the installed version, open Praetorium and run `(await import('/plugins/telemetry/plugin.js')).version`
in the browser console. The version in [`lib/version.js`](lib/version.js) follows [Semantic Versioning](https://semver.org/).
Before tagging a release, update [`RELEASE.md`](RELEASE.md) and try the matching `vMAJOR.MINOR.PATCH` tag
with the **Release** workflow on `main`. A manual run tests and packs the files. Only pushing the tag publishes them.

## License

[Apache License 2.0](LICENSE)
