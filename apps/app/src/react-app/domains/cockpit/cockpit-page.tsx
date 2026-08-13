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
const STAT_INTERVAL_MS = 2_000;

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
      <div className="flex h-7 shrink-0 items-center justify-end gap-2 border-b border-border px-4 text-[11px] text-dls-secondary">
        <RefreshCw className={`size-3 ${statQuery.isFetching ? "animate-spin" : ""}`} aria-hidden />
        <span>
          {updatedAt
            ? `arquivo atualizado às ${new Date(updatedAt).toLocaleTimeString()} · monitorando a cada ${STAT_INTERVAL_MS / 1000}s`
            : "aguardando arquivo…"}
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
