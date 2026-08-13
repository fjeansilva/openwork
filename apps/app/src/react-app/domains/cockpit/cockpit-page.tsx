/** @jsxImportSource react */
// KOGNION: Cockpit — dashboard de métricas do workspace como cidadão de primeira classe no sidebar.
// Renderiza cockpit/index.html do workspace num iframe sandbox e observa o arquivo por polling
// (stat a cada 2s; o iframe só remonta quando o mtime muda). A geração do HTML é responsabilidade
// do agente (/cockpit) ou de `node cockpit/build-cockpit.mjs` — esta view é somente leitura.
import * as React from "react";
import { useQuery } from "@tanstack/react-query";
import { Gauge, RefreshCw } from "lucide-react";

import { useWorkspace } from "@/react-app/shell/workspace-provider";
import { HTMLPreview } from "@/react-app/domains/session/artifacts/preview";

const COCKPIT_PATH = "cockpit/index.html";
const LIVE_TELEMETRY_PATH = "telemetry/live.json";
const STAT_INTERVAL_MS = 2_000;

type LiveTelemetry = {
  updated_at?: string;
  day?: string;
  sessions_today?: number;
  events_today?: number;
  tool_calls_today?: number;
  tokens_today?: { in?: number; out?: number; reasoning?: number };
  cost_usd_today?: number;
  errors_today?: number;
  last_tool?: string | null;
  last_event_ts?: string | null;
};

function formatAgo(iso: string | null | undefined): string {
  if (!iso) return "—";
  const seconds = Math.max(0, Math.round((Date.now() - new Date(iso).getTime()) / 1000));
  if (seconds < 60) return `${seconds}s atrás`;
  if (seconds < 3600) return `${Math.round(seconds / 60)}min atrás`;
  return `${Math.round(seconds / 3600)}h atrás`;
}

function formatTokens(t: LiveTelemetry["tokens_today"]): string {
  const total = Number(t?.in ?? 0) + Number(t?.out ?? 0) + Number(t?.reasoning ?? 0);
  return total >= 1000 ? `${(total / 1000).toFixed(1)}K` : String(total);
}

export function CockpitPage() {
  const { openworkServerClient, workspaceId } = useWorkspace();
  const ready = Boolean(openworkServerClient && workspaceId);

  const statQuery = useQuery({
    queryKey: ["kognion-cockpit-stat", workspaceId],
    queryFn: () => openworkServerClient!.statWorkspaceFile(workspaceId, COCKPIT_PATH),
    enabled: ready,
    refetchInterval: STAT_INTERVAL_MS,
    refetchIntervalInBackground: false,
  });

  const updatedAt = statQuery.data?.exists ? statQuery.data.updatedAt ?? null : null;

  const contentQuery = useQuery({
    queryKey: ["kognion-cockpit-content", workspaceId, updatedAt],
    queryFn: async () => {
      const result = await openworkServerClient!.readWorkspaceFile(workspaceId, COCKPIT_PATH);
      return result.content;
    },
    enabled: ready && updatedAt !== null,
    staleTime: Infinity,
    gcTime: 0,
  });

  // KOGNION: telemetria ao vivo — o plugin kognion-telemetry mantém telemetry/live.json
  const liveQuery = useQuery({
    queryKey: ["kognion-cockpit-live", workspaceId],
    queryFn: async (): Promise<LiveTelemetry | null> => {
      try {
        const result = await openworkServerClient!.readWorkspaceFile(workspaceId, LIVE_TELEMETRY_PATH);
        return JSON.parse(result.content) as LiveTelemetry;
      } catch {
        return null; // arquivo ainda não existe: faixa fica oculta
      }
    },
    enabled: ready,
    refetchInterval: STAT_INTERVAL_MS,
    refetchIntervalInBackground: false,
  });
  const liveData = liveQuery.data ?? null;

  if (!ready) {
    return (
      <CockpitEmptyState
        title="Nenhum workspace ativo"
        body="Selecione um workspace para ver o cockpit de métricas."
      />
    );
  }

  if (statQuery.data && !statQuery.data.exists) {
    return (
      <CockpitEmptyState
        title="Cockpit ainda não gerado neste workspace"
        body={`O arquivo ${COCKPIT_PATH} não existe. Peça ao agente com /cockpit, ou rode: node --no-warnings cockpit/build-cockpit.mjs`}
      />
    );
  }

  if (contentQuery.isError) {
    return (
      <CockpitEmptyState
        title="Não foi possível ler o cockpit"
        body={contentQuery.error instanceof Error ? contentQuery.error.message : "Erro desconhecido ao ler o arquivo."}
      />
    );
  }

  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="flex h-7 shrink-0 items-center justify-between gap-2 border-b border-border px-4 text-[11px] text-dls-secondary">
        {liveData ? (
          <span className="flex min-w-0 items-center gap-2 truncate">
            <span className="relative flex size-2 shrink-0" aria-hidden>
              <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-500 opacity-60" />
              <span className="relative inline-flex size-2 rounded-full bg-emerald-500" />
            </span>
            <span className="truncate">
              AO VIVO · {liveData.sessions_today ?? 0} {(liveData.sessions_today ?? 0) === 1 ? "sessão" : "sessões"} hoje
              {" · "}{liveData.tool_calls_today ?? 0} tool calls
              {" · "}{formatTokens(liveData.tokens_today)} tokens
              {" · "}US$ {(liveData.cost_usd_today ?? 0).toFixed(2)}
              {liveData.last_tool ? ` · última tool: ${liveData.last_tool} (${formatAgo(liveData.last_event_ts)})` : ""}
              {(liveData.errors_today ?? 0) > 0 ? ` · ⚠ ${liveData.errors_today} erros` : ""}
            </span>
          </span>
        ) : <span />}
        <span className="flex shrink-0 items-center gap-2">
          <RefreshCw className={`size-3 ${statQuery.isFetching || liveQuery.isFetching ? "animate-spin" : ""}`} aria-hidden />
          <span>
            {updatedAt
              ? `dash atualizado às ${new Date(updatedAt).toLocaleTimeString()}`
              : "aguardando arquivo…"}
          </span>
        </span>
      </div>
      {typeof contentQuery.data === "string" ? (
        <HTMLPreview
          type="text"
          title="Cockpit"
          content={contentQuery.data}
          className="min-h-0 flex-1"
        />
      ) : (
        <CockpitEmptyState title="Carregando cockpit…" body="Lendo cockpit/index.html do workspace." />
      )}
    </div>
  );
}

function CockpitEmptyState(props: { title: string; body: string }) {
  return (
    <div className="flex h-full items-center justify-center p-8">
      <div className="max-w-md rounded-2xl border border-border bg-dls-surface p-6 text-center">
        <Gauge className="mx-auto mb-3 size-8 text-dls-secondary" aria-hidden />
        <p className="mb-1 text-[14px] font-medium text-dls-text">{props.title}</p>
        <p className="text-[12px] leading-relaxed text-dls-secondary">{props.body}</p>
      </div>
    </div>
  );
}
