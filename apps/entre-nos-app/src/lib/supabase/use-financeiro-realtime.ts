"use client";

import { useEffect, useRef, useState } from "react";
import { RealtimeClient, type RealtimeChannel } from "@supabase/supabase-js";
import { createClient } from "@/lib/supabase/client";
import { getSupabaseAnonKey } from "@/lib/supabase/config";

export type RealtimeStatus = "connecting" | "live" | "error";

const FINANCEIRO_TABLES = [
  "despesa",
  "entrada",
  "salario",
  "reserva",
  "aporte",
  "categoria",
  "cartao",
] as const;

/**
 * Assina eventos Postgres Changes do schema `financeiro` em tempo real,
 * agrupando rajadas (ex.: criação de compra parcelada) com debounce.
 */
export function useFinanceiroRealtime(onChange: () => void): RealtimeStatus {
  const [status, setStatus] = useState<RealtimeStatus>("connecting");
  const onChangeRef = useRef(onChange);

  useEffect(() => {
    onChangeRef.current = onChange;
  }, [onChange]);

  useEffect(() => {
    let active = true;
    let debounceTimer: ReturnType<typeof setTimeout> | null = null;
    let localClient: RealtimeClient | null = null;
    let sharedChannel: RealtimeChannel | null = null;

    const supabase = createClient();

    const triggerRefresh = () => {
      if (debounceTimer) clearTimeout(debounceTimer);
      debounceTimer = setTimeout(() => {
        if (active) onChangeRef.current();
      }, 250);
    };

    const subscribe = async () => {
      const {
        data: { session },
      } = await supabase.auth.getSession();

      if (!active || !session?.access_token) {
        return;
      }

      const isLocalhost =
        window.location.hostname === "localhost" ||
        window.location.hostname === "127.0.0.1";

      let channel: RealtimeChannel;

      if (isLocalhost) {
        localClient = new RealtimeClient("ws://entre-nos.localhost:4000/socket", {
          params: { apikey: getSupabaseAnonKey() },
          accessToken: async () => {
            const { data } = await supabase.auth.getSession();
            return data.session?.access_token ?? null;
          },
        });
        await localClient.setAuth(session.access_token);
        channel = localClient.channel("financeiro-live-local");
      } else {
        await supabase.realtime.setAuth(session.access_token);
        channel = supabase.channel("financeiro-live");
        sharedChannel = channel;
      }

      for (const table of FINANCEIRO_TABLES) {
        channel.on(
          "postgres_changes",
          { event: "*", schema: "financeiro", table },
          triggerRefresh
        );
      }

      channel.subscribe((subStatus) => {
        if (!active) return;
        if (subStatus === "SUBSCRIBED") {
          setStatus("live");
        } else if (subStatus === "CHANNEL_ERROR" || subStatus === "TIMED_OUT") {
          setStatus("error");
        }
      });
    };

    void subscribe();

    return () => {
      active = false;
      if (debounceTimer) clearTimeout(debounceTimer);
      if (localClient) {
        void localClient.disconnect();
      } else if (sharedChannel) {
        void supabase.removeChannel(sharedChannel);
      }
    };
  }, []);

  return status;
}
