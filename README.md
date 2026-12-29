# Telemetry for Praetorium

This plugin gives [Praetorium](https://github.com/debuggin/praetorium) a page with live telemetry: which services are
reporting, their metrics, their traces and their logs. It also has four cards for your boards. The data comes from a
[GreptimeDB](https://greptime.com) that your programs send OpenTelemetry to, whatever they're written in.

![Telemetry in Praetorium](images/page.webp)

## What it shows

**The page.** Choose a service at the left, then **Metrics**, **Traces** or **Logs**. On a phone, open **Services & view**
to make those choices. **Go back** or **All services** brings every service back. The time buttons above the view range
from 15 minutes to 7 days. Drag over a curve to look closer at a moment. The text filter in the menu page matches metric
and span names, log messages and trace IDs.

**Services.** Above the metrics, the dots show when each service sent spans and log lines. Larger dots mean more activity
on the same scale across all rows. Red means a failed span or an error log. Click a row to open that service. In the list
at the left a red dot means the service reported errors in the chosen time. A halo means it has reported recently.

**Logs.** With **Service** selected, each service with matching lines has its own panel. The totals cover the chosen time
and filters. Scroll a panel to read older lines, or choose **Stream** to see all services together, newest first.
**Warnings** includes errors. **Errors** shows only errors and more severe messages. New lines arrive automatically.
When you scroll down or point at a list, it holds your place. Press the new line count to catch up.

**A trace.** Click a trace and it takes the whole page, with **Go back** at the top. On the left are its spans over time, in a tree
you can fold, and on the right is everything about the span you've chosen: how long it took, where that time went, its
attributes, events, links and log lines. Click a value to copy it. It starts with the span where a failure began, or with the
first span if nothing failed.

- Many equal spans under one are a single row with how many there are, all their time together and the slowest. Unfold it to see
  each one.
- The bar of a span is solid while it worked itself and faint while it waited for the spans in it. Each service
  has a colour of its own. A dot on a bar is a log line, a ring is an event, and a red mark at its end is where something
  went wrong.
- The arrows beside **failed** go from one failed span to the next, and the button between them leaves only those and the spans
  they're in. **Slowest path**, under **⋯**, goes from the top down to what the trace spent the most time waiting for.
- To look closer at a part of the time, drag over the scale above the bars, or spread two fingers on the bars. With a mouse,
  you can also turn the wheel while you hold Ctrl. **All of the time** brings you back.
- Type in the search to find spans by their name or by one of their attributes. Enter goes to the next one.
- The logs of the whole trace are beside it on a wide screen, and under **Logs** on others. A log line takes you to its span.
- The arrows below the spans go to the next trace of the list you came from.
- **Metrics, traces and logs of this time**, under **⋯**, takes you to what else happened while it ran.

Traces with hundreds of thousands of spans open quickly too, because only the part you unfold is loaded.

**A log line.** Click it to get the whole line with all its attributes, and next to it a picture of the trace it was written in,
if there is one, with its span and its moment marked. Click the picture to open the trace there.

**On a [board](https://github.com/debuggin/praetorium/blob/main/docs/boards.md).** In **Arrange**, add **Telemetry**
under **Pages**, then swipe from your cards to the page. It has the same services, views and time buttons and needs no keyboard. The board remembers the view you chose.

**A trace.** Click a trace to see its spans over time, and a span to see its attributes, its events and its logs. A trace with
hundreds of thousands of spans opens quickly too, because only the part you look at is loaded.

**A log line.** Click it to get the line with all its attributes, and the trace it was written in, if there is one.

**A metric.** Click its name to see it larger, choose a service or pin it to a board. A gauge shows its mean in each
time step. A counter shows how much was added per second. You can split either by a label.

**A histogram.** Time runs across the heat map. Each row is one of the ranges the sender gave, with the highest at
the top. The top range has no upper limit. A hotter cell means more measurements in that range and time step.
Point at a cell or tap it to see the time, range, count and share of that step. In the details, bars beside the grid
show the whole step. Click or tap to keep a step selected. The card adds matching ranges across the selected services.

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
