"use client";

import { useState } from "react";
import { useTranslations } from "use-intl";
import { accountOf, accountsOf, cleaningEnds } from "@/engine/simulation";
import type { Alert, Intervention, NetNode, SimEvent, SimState } from "@/engine/types";
import { currentFrame, type Recording } from "@/lib/exercise";
import { useLabels, type Labels } from "@/lib/labels";
import { useApp } from "@/store/app";

type Tab = "alerts" | "respond";

export function SocPanel() {
  const t = useTranslations("soc");
  const recording = useApp((s) => s.recording);
  const labels = useLabels(useApp((s) => s.scenario));
  const [tab, setTab] = useState<Tab>("alerts");
  if (!recording) return null;
  const state = currentFrame(recording);
  const open = state.alerts.filter((a) => a.status === "open").length;
  const over = state.outcome !== null;
  const rewound = !over && recording.cursor < recording.frames.length - 1;

  return (
    <div className="flex h-full flex-col max-lg:h-auto">
      <div className="border-b border-line px-4 pt-3">
        <div className="flex items-baseline justify-between gap-2">
          <h2 className="heading">{t("title")}</h2>
          <span className="text-ink-2 tabular-nums" title={t("outageHint")}>
            {t("outage", { n: labels.number(state.disruption) })}
          </span>
        </div>
        <div role="tablist" aria-label={t("title")} className="mt-2 flex gap-4">
          {(["alerts", "respond"] as const).map((id) => (
            <button
              key={id}
              type="button"
              role="tab"
              id={`soc-tab-${id}`}
              aria-selected={tab === id}
              aria-controls="soc-panel"
              onClick={() => setTab(id)}
              className={`-mb-px border-b-3 pb-1.5 font-semibold ${tab === id ? "border-ink" : "border-transparent text-ink-2 hover:text-ink"}`}
            >
              {t(id)}
              {id === "alerts" && open > 0 && (
                <span className="ml-1.5 rounded-[3px] bg-suspect-fill px-1.5 text-xs">{t("openCount", { count: open })}</span>
              )}
            </button>
          ))}
        </div>
      </div>
      {(over || rewound || recording.autopilot) && (
        <p className="border-b border-line bg-ink/5 px-4 py-2 text-xs text-ink-2">
          {t(over ? "over" : rewound ? "branch" : "autopilotOn")}
        </p>
      )}
      <div id="soc-panel" role="tabpanel" aria-labelledby={`soc-tab-${tab}`} className="min-h-0 flex-1 overflow-y-auto px-4 py-3 max-lg:max-h-[70dvh]">
        {tab === "alerts" ? (
          <AlertList recording={recording} state={state} labels={labels} />
        ) : (
          <RespondLists recording={recording} state={state} labels={labels} />
        )}
      </div>
      <LogStream state={state} recording={recording} labels={labels} />
    </div>
  );
}

interface PartProps {
  recording: Recording;
  state: SimState;
  labels: Labels;
}

/** One switchable response, such as isolate and reconnect. */
function ResponseButton({ on, off, active, labelOn, labelOff, nameOn, nameOff, disabled }: {
  on: Intervention;
  off: Intervention;
  active: boolean;
  labelOn: string;
  labelOff: string;
  nameOn: string;
  nameOff: string;
  disabled: boolean;
}) {
  const intervene = useApp((s) => s.intervene);
  return (
    <button
      type="button"
      className="btn btn-small shrink-0"
      aria-label={active ? nameOff : nameOn}
      disabled={disabled}
      onClick={() => intervene(active ? off : on)}
    >
      {active ? labelOff : labelOn}
    </button>
  );
}

function HostButton({ id, state, labels }: { id: string; state: SimState; labels: Labels }) {
  const t = useTranslations("soc");
  const name = labels.node(id);
  return (
    <ResponseButton
      on={{ type: "isolate", node: id }}
      off={{ type: "reconnect", node: id }}
      active={state.isolated.includes(id)}
      labelOn={t("isolate")}
      labelOff={t("reconnect")}
      nameOn={t("isolateNamed", { name })}
      nameOff={t("reconnectNamed", { name })}
      disabled={state.outcome !== null}
    />
  );
}

function AccountButton({ id, state, labels }: { id: string; state: SimState; labels: Labels }) {
  const t = useTranslations("soc");
  const name = labels.account(id);
  return (
    <ResponseButton
      on={{ type: "disableAccount", account: id }}
      off={{ type: "enableAccount", account: id }}
      active={state.disabledAccounts.includes(id)}
      labelOn={t("disable")}
      labelOff={t("enable")}
      nameOn={t("disableNamed", { name })}
      nameOff={t("enableNamed", { name })}
      disabled={state.outcome !== null}
    />
  );
}

const RANK: Record<Alert["status"], number> = { open: 0, investigating: 0, confirmed: 1, dismissed: 2 };

function AlertList({ recording, state, labels }: PartProps) {
  const t = useTranslations("soc");
  const alerts = state.alerts.toSorted((a, b) => RANK[a.status] - RANK[b.status] || b.time - a.time);
  if (alerts.length === 0) return <p className="text-ink-2">{t("noAlerts")}</p>;
  return (
    <ul className="flex flex-col gap-2.5">
      {alerts.map((alert) => (
        <li key={alert.id}>
          <AlertCard alert={alert} state={state} labels={labels} minutes={recording.net.org.has("soc") ? 15 : 60} autopilot={recording.autopilot} />
        </li>
      ))}
    </ul>
  );
}

const SEVERITY_BARS = { low: 1, medium: 2, high: 3 };

function AlertCard({ alert, state, labels, minutes, autopilot }: { alert: Alert; state: SimState; labels: Labels; minutes: number; autopilot: boolean }) {
  const t = useTranslations();
  const intervene = useApp((s) => s.intervene);
  const select = useApp((s) => s.select);
  const dismissed = alert.status === "dismissed";
  const tone = dismissed
    ? "border-line bg-transparent"
    : alert.status === "confirmed"
      ? "border-hostile bg-hostile-fill/25"
      : "border-suspect bg-suspect-fill/30";
  const hosts = [alert.node, ...(alert.source ? [alert.source] : [])];

  return (
    <article className={`border px-3 py-2 ${tone}`}>
      <div className="flex items-start justify-between gap-2">
        <h3 className={`font-sans leading-snug font-semibold ${dismissed ? "text-ink-2" : ""}`}>{labels.technique(alert.technique, "signal")}</h3>
        <span className="shrink-0 text-xs text-ink-3 tabular-nums">{labels.stamp(alert.time)}</span>
      </div>
      <p className="mt-0.5 text-xs text-ink-2">
        <button type="button" className="underline underline-offset-2" onClick={() => select({ kind: "node", id: alert.node })}>
          {labels.node(alert.node)}
        </button>
        {alert.source && <span className="ml-3">{t("soc.source", { name: labels.node(alert.source) })}</span>}
      </p>
      {dismissed ? (
        <p className="mt-1 text-xs text-ink-3">
          {alert.genuine ? t("soc.status.dismissed") : t("soc.statusCause", { cause: labels.falseCause(alert.technique) })}
        </p>
      ) : (
        <>
          <p className="mt-1.5 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs">
            <span className="flex items-center gap-1.5">
              <span className="flex items-end gap-0.5" aria-hidden>
                {[1, 2, 3].map((n) => (
                  <span key={n} className={`w-1 ${n <= SEVERITY_BARS[alert.severity] ? "bg-ink" : "bg-ink/20"}`} style={{ height: 4 + n * 3 }} />
                ))}
              </span>
              {t(`severity.${alert.severity}`)}
            </span>
            <span>{t("soc.confidence", { n: alert.confidence })}</span>
            <span className="font-semibold">{t(`soc.status.${alert.status}`)}</span>
          </p>
          <div className="mt-2 flex flex-wrap gap-1.5">
            {alert.status === "open" && !autopilot && (
              <button
                type="button"
                className="btn btn-small btn-main"
                title={t("soc.investigateHint", { minutes })}
                disabled={state.outcome !== null}
                onClick={() => intervene({ type: "investigate", alert: alert.id })}
              >
                {t("soc.investigate")}
              </button>
            )}
            {hosts.map((id) => (
              <span key={id} className="contents">
                <NamedHostButton id={id} state={state} labels={labels} named={hosts.length > 1} />
              </span>
            ))}
            {alert.account && <AccountButton id={alert.account} state={state} labels={labels} />}
          </div>
        </>
      )}
    </article>
  );
}

/** Says which host it acts on when an alert involves two of them. */
function NamedHostButton({ id, state, labels, named }: { id: string; state: SimState; labels: Labels; named: boolean }) {
  const t = useTranslations("soc");
  const name = labels.node(id);
  if (!named) return <HostButton id={id} state={state} labels={labels} />;
  return (
    <ResponseButton
      on={{ type: "isolate", node: id }}
      off={{ type: "reconnect", node: id }}
      active={state.isolated.includes(id)}
      labelOn={t("isolateNamed", { name })}
      labelOff={t("reconnectNamed", { name })}
      nameOn={t("isolateNamed", { name })}
      nameOff={t("reconnectNamed", { name })}
      disabled={state.outcome !== null}
    />
  );
}

function RespondLists({ recording, state, labels }: PartProps) {
  const t = useTranslations("soc");
  const selection = useApp((s) => s.selection);
  const { nodes, edges } = recording.scenario;
  const first = <I extends { id: string }>(items: I[]) => items.toSorted((a, b) => Number(b.id === selection?.id) - Number(a.id === selection?.id));
  const row = (chosen: boolean) => `flex items-center justify-between gap-3 border-t border-line py-1.5 first:border-t-0 ${chosen ? "-mx-2 bg-ink/8 px-2" : ""}`;
  const picked = selection?.kind === "node" ? accountOf(recording.net, selection.id) : null;

  return (
    <div className="flex flex-col gap-5">
      <section>
        <h3 className="font-semibold">{t("hosts")}</h3>
        <ul className="mt-1">
          {first(nodes.filter((n: NetNode) => n.type !== "internet")).map((n) => (
            <li key={n.id} className={row(n.id === selection?.id)}>
              <span>
                {labels.nodeName(n)}
                {state.isolated.includes(n.id) && (
                  <span className="block text-xs text-ink-3">
                    {t("cleaning", { time: labels.stamp(cleaningEnds(recording.net, state, n.id)) })}
                  </span>
                )}
              </span>
              <HostButton id={n.id} state={state} labels={labels} />
            </li>
          ))}
        </ul>
      </section>
      <section>
        <h3 className="font-semibold">{t("accounts")}</h3>
        <ul className="mt-1">
          {accountsOf(recording.net).map((id) => (
            <li key={id} className={row(id === picked)}>
              {labels.account(id)}
              <AccountButton id={id} state={state} labels={labels} />
            </li>
          ))}
        </ul>
      </section>
      <section>
        <h3 className="font-semibold">{t("traffic")}</h3>
        <ul className="mt-1">
          {first(edges).map((e) => {
            const name = labels.edge(e.id);
            return (
              <li key={e.id} className={row(e.id === selection?.id)}>
                {name}
                <ResponseButton
                  on={{ type: "blockEdge", edge: e.id }}
                  off={{ type: "unblockEdge", edge: e.id }}
                  active={state.blockedEdges.includes(e.id)}
                  labelOn={t("block")}
                  labelOff={t("unblock")}
                  nameOn={t("blockNamed", { name })}
                  nameOff={t("unblockNamed", { name })}
                  disabled={state.outcome !== null}
                />
              </li>
            );
          })}
        </ul>
      </section>
    </div>
  );
}

type T = ReturnType<typeof useTranslations<never>>;

/** Text of a response or verdict, shared with the report. */
export function responseText(event: Extract<SimEvent, { kind: "response" | "verdict" }>, alerts: readonly Alert[], labels: Labels, t: T): string {
  const by = t(`soc.by.${event.by}`);
  const alertName = (id: number) => labels.technique(alerts[id]!.technique, "signal");
  if (event.kind === "verdict") return t(event.genuine ? "soc.verdict.genuine" : "soc.verdict.false", { by, name: alertName(event.alert) });
  const { action } = event;
  const name =
    "node" in action
      ? labels.node(action.node)
      : "account" in action
        ? labels.account(action.account)
        : "edge" in action
          ? labels.edge(action.edge)
          : alertName(action.alert);
  return t(`soc.did.${action.type}`, { by, name });
}

interface LogLine {
  seq: number;
  time: number;
  place: string;
  text: string;
  tone: "routine" | "alert" | "response";
}

function LogStream({ state, recording, labels }: PartProps) {
  const t = useTranslations();
  const lines: LogLine[] = [];
  for (const e of state.events) {
    const base = { seq: e.seq, time: e.time };
    if (e.kind === "log") {
      const variant = String(e.variant) as "0" | "1" | "2" | "3" | "4" | "5";
      lines.push({ ...base, place: labels.node(e.node), text: t(`routineLog.${variant}`), tone: "routine" });
    } else if (e.kind === "attempt" && e.visible) {
      // Without an alert the line looks like any other: finding it is the point.
      const at = e.action.to === recording.net.internet ? e.action.from : e.action.to;
      lines.push({ ...base, place: labels.node(at), text: labels.technique(e.action.technique, "signal"), tone: e.detected ? "alert" : "routine" });
    } else if (e.kind === "falseAlert") {
      lines.push({ ...base, place: labels.node(e.node), text: labels.technique(state.alerts[e.alert]!.technique, "signal"), tone: "alert" });
    } else if (e.kind === "response" || e.kind === "verdict") {
      lines.push({ ...base, place: t("soc.title"), text: responseText(e, state.alerts, labels, t), tone: "response" });
    }
  }

  return (
    <section aria-labelledby="log-title" className="flex h-[32%] min-h-36 shrink-0 flex-col border-t border-line max-lg:h-64">
      <h3 id="log-title" className="px-4 pt-2 pb-1 font-semibold">
        {t("soc.log")}
      </h3>
      <ol role="log" aria-live="off" className="min-h-0 flex-1 overflow-y-auto px-4 pb-3 font-map text-[0.9rem] leading-snug" tabIndex={0} aria-labelledby="log-title">
        {lines.length === 0 && <li className="font-sans text-sm text-ink-2">{t("soc.noLog")}</li>}
        {lines
          .toReversed()
          .slice(0, 200)
          .map((line) => (
            <li key={line.seq} className={`flex gap-2 py-px ${line.tone === "response" ? "text-friend" : ""}`}>
              <span className="w-22 shrink-0 text-ink-3 tabular-nums">{labels.stamp(line.time)}</span>
              <span className={`min-w-0 ${line.tone === "alert" ? "bg-suspect-fill/60 px-1 font-semibold" : ""}`}>
                {line.tone !== "response" && <b className="font-semibold">{line.place}: </b>}
                {line.text}
              </span>
            </li>
          ))}
      </ol>
    </section>
  );
}
