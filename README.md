# Telemetry for Praetorium

This plugin gives [Praetorium](https://github.com/debuggin/praetorium) a page with live telemetry: which services are
reporting, their metrics, their traces and their logs. It also has four cards for your boards. The data comes from a
[GreptimeDB](https://greptime.com) that your programs send OpenTelemetry to, whatever they're written in.

![The page: the services, when each of them sent something, and their metrics](images/page.webp)

## What it shows

**The page.** On the left you choose a service, or all of them, and what you want to see of it: **Metrics**, **Traces** or
**Logs**. On a phone, **Services & view** opens those choices. The buttons at the top set the length of time, from 15 minutes to
7 days. To look closer at a moment, drag over it in a curve, and click the time at the top to get back to now. In the menu page
you can also type a text, and you get the metrics and spans with that in their name and the logs that say it, or the trace with
that id. New traces and logs come in by themselves.

**Services.** Above the metrics, each service has a row of dots that shows when it sent spans and log lines. The larger the dot,
the more there were, and red means that a span failed or an error was logged. Click a row, and the page shows only that service.
In the list on the left, a red dot means that a service had errors in the chosen time, and a glow means that it's reporting
right now.

**A metric.** Click its name to see it larger, choose a service or pin it to a board. A gauge is shown as its mean in each time
step, and a counter as how much was added per second. You can split both by one of their labels.

**A histogram** is a heat map. Time goes from left to right, and each row is one of the ranges that your program counts in, with
the highest at the top. The hotter a cell, the more measurements fell into that range at that time. Point at a cell or tap it, and
you see the time, the range, how many there were and their share of that step. In the details, the bars beside the map show the
whole step, and a click or a tap keeps it there.

**Logs.** Each service has a panel of its own, with how many lines and errors it wrote in the chosen time. **Stream** puts all
services together, the newest line first. **Warnings** includes the errors, and **Errors** leaves only those. While you point at
a list or have scrolled down in it, it stays put and tells you how many lines are new.

**A trace.** Click a trace and it takes the whole page. On the left are its spans over time, as a tree you can fold, and on the
right is everything about the span you've chosen: how long it took, where that time went, its attributes, events, links and log
lines. Click a value to copy it. It starts with the span where a failure began, or with the first span if nothing failed.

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

Traces with hundreds of thousands of spans open quickly too, because only the part you unfold is loaded.

**A log line.** Click it to get the whole line with all its attributes. If it was written in a trace, there's a picture of that
trace beside it, with the span and the moment marked. Click the picture to open the trace there.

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

For **Long runs**, choose a metric that counts what's done, and then one that says how much there is, or a fixed number. Or
put your runs into the settings, as shown below.

## Install it

You need [Praetorium](https://github.com/debuggin/praetorium), and a GreptimeDB that Praetorium's machine can reach. If your
Praetorium is too old for this plugin, it says so on the plugin's page. Then update Praetorium first.

1. Put this repository into the folder `plugins` in [Praetorium's data
   folder](https://github.com/debuggin/praetorium/blob/main/docs/settings.md#the-data-folder), and call its folder
   `telemetry`. In PowerShell on Windows:

   ```powershell
   git clone https://github.com/debuggin/praetorium-telemetry.git "$env:LOCALAPPDATA\praetorium\plugins\telemetry"
   ```

   On Linux:

   ```sh
   git clone https://github.com/debuggin/praetorium-telemetry.git ~/.local/share/praetorium/plugins/telemetry
   ```

2. If your GreptimeDB isn't at `http://127.0.0.1:4000`, add its address to `settings.toml` in the data folder, as shown below.
3. Restart Praetorium: `~/.praetorium/praetorium stop`, then `~/.praetorium/praetorium`. **Telemetry** is now at the end of
   the menu.

To get a newer version, run `git pull` in the plugin's folder and restart Praetorium.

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

Every query over your data has a limit. Over an hour or less, the page asks every few seconds while somebody is
looking at it, and less often over longer times. The logs view asks for totals by service, then reads lines together for visible panels at the same depth.

A histogram reads one extra step before the chosen time to get a starting count. For a cumulative histogram the
first sample is a baseline. If any range's count falls, the sender has started over. A delta histogram already
gives the measurements since the last sample.

## Work on it

There's nothing to build. After you've changed a script, reload the page, and after you've changed `plugin.toml`, restart
Praetorium. With Node 22.13 or newer, `npm test` runs the unit tests. For the browser tests, install Chrome and run
`npm ci` followed by `npm run test:browser`. How plugins work is in
Praetorium's [Write a plugin](https://github.com/debuggin/praetorium/blob/main/docs/writing-plugins.md).

## License

[Apache License 2.0](LICENSE)
