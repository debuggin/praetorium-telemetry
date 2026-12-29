# Telemetry for Praetorium

This plugin gives [Praetorium](https://github.com/debuggin/praetorium) a page with live telemetry: which services are
reporting, their metrics, their traces and their logs. It also has four cards for your boards. The data comes from a
[GreptimeDB](https://greptime.com) that your programs send OpenTelemetry to, whatever they're written in.

![The page: services with their errors, metrics, traces and logs](images/page.webp)

## What it shows

**The page.** At the top are the services that sent something in the last hour, each with how much came in and how many
errors were in it. Click one and everything below shows only that service. You can choose another length of time, from 15
minutes to 7 days, and show only warnings or errors. If you type a text, you get the metrics and spans with that in their name
and the logs that say it, or the trace with that id. To look closer at a moment, drag over it in any curve, and click the time
at the top to get back to now. New traces and logs come in by themselves. While your pointer is on a list or you've scrolled
down in it, the list stays put and tells you how many are new. The page starts with the metrics people usually look for first,
such as processor and memory, and **All** shows every one the store has, in groups by name.

**On a board.** The same page can stand beside the cards of a
[board](https://github.com/debuggin/praetorium/blob/main/docs/boards.md), for a screen you use by finger. Click **Arrange**, then
**Pages**, and add **Telemetry**. When you're done, swipe to it. On the left, you choose between all metrics, all traces and all
logs, and also the time, the services and the errors you want to see. When you come back later, it opens with what you looked at
last.

**A trace.** Click a trace to open it at the side as a tree of spans over time. Click a span to see its attributes, its events
and its logs. **Failed** leaves only the spans that failed and those they're in, and **Show this time** takes you to the
metrics and logs from while the trace ran. Traces with hundreds of thousands of spans open just as quickly, because only the
part you unfold is loaded.

**A log line.** Click it to get the line with all its attributes, and the trace and the span it was written in.

**A metric.** Click its name to see it larger, split it by one of its labels, or pin it to a board. Counters are shown as how
much was added per second, and histograms as their middle (p50) and slow end (p95).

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
| `top` | the metrics at the top of the page, by the names your programs give them or by the names of their tables; without it, the page picks some that people usually look for first: at least four, and more in a wide window, so that the rows are full |
| `runs` | the runs on the card **Long runs**, for every new card of that kind. `done` is the metric that counts, `of` is the metric that says how much there is, or a number. You can leave out `service` and `of`. |
| `traces`, `logs` | the names of the tables, if they aren't `opentelemetry_traces` and `opentelemetry_logs` |

## What it asks your store

Praetorium only ever sends the queries in [`plugin.toml`](plugin.toml), and all they do is read. The page can fill in values,
such as the name of a service, but it can't send a query of its own, and neither can a phone. If your GreptimeDB has users, give
the plugin one that can only read.

Every query over your data has a limit, and looks back only as far as you've chosen, or as a trace needs. Over an hour or less,
the page asks every few seconds while somebody is looking at it, and less often over longer times.

## Work on it

There's nothing to build. After you've changed a script, reload the page, and after you've changed `plugin.toml`, restart
Praetorium. `node --test tests/*.test.js` runs the tests, for which you need Node 22 or newer. How plugins work is in
Praetorium's [Write a plugin](https://github.com/debuggin/praetorium/blob/main/docs/writing-plugins.md).

## License

[Apache License 2.0](LICENSE)
