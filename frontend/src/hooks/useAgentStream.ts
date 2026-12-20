import { useCallback, useEffect, useRef, useState } from "react";
import type { CommandRequest, Message, Proposal, ToolActivity } from "../types/workspace";

interface SendPromptParams {
  sessionId: string;
  prompt: string;
  contextFiles: string[];
  model: string;
}

interface UseAgentStreamCallbacks {
  onOptimisticMessage: (msg: Message) => void;
  onProposal: (proposal: Proposal) => void;
  onCommandRequest: (cmd: CommandRequest) => void;
  onRefreshSession: (sessionId: string) => Promise<void>;
  onError: (message: string) => void;
  onToast: (message: string, kind: "success" | "error" | "info") => void;
}

export function useAgentStream(callbacks: UseAgentStreamCallbacks) {
  const [streaming, setStreaming] = useState(false);
  const [statusText, setStatusText] = useState("");
  const [streamBuffer, setStreamBuffer] = useState("");
  const [toolActivities, setToolActivities] = useState<ToolActivity[]>([]);

  const abortRef = useRef<AbortController | null>(null);
  const callbacksRef = useRef(callbacks);

  useEffect(() => {
    callbacksRef.current = callbacks;
  });

  const stopStream = useCallback(() => {
    abortRef.current?.abort();
  }, []);

  const sendPrompt = useCallback(
    async ({ sessionId, prompt, contextFiles, model }: SendPromptParams) => {
      if (abortRef.current) return;

      const controller = new AbortController();
      abortRef.current = controller;

      setStreaming(true);
      setStatusText("Connecting...");
      setStreamBuffer("");
      setToolActivities([]);

      callbacksRef.current.onOptimisticMessage({
        id: `tmp-${Date.now()}`,
        role: "user",
        content: prompt,
        created_at: new Date().toISOString(),
      });

      const processChunk = (chunk: string) => {
        let eventName = "message";
        let dataLine = "";
        for (const line of chunk.split("\n")) {
          if (line.startsWith("event:")) eventName = line.slice(6).trim();
          if (line.startsWith("data:")) dataLine += line.slice(5).trim();
        }
        if (!dataLine) return;

        let payload: Record<string, unknown>;
        try {
          payload = JSON.parse(dataLine) as Record<string, unknown>;
        } catch {
          return;
        }

        if (eventName === "status") {
          setStatusText(String(payload.message || ""));
        } else if (eventName === "tool_call") {
          setToolActivities((prev) => [
            ...prev,
            {
              name: String(payload.name || "tool"),
              args: (payload.args as Record<string, unknown>) || {},
            },
          ]);
        } else if (eventName === "text") {
          setStreamBuffer((prev) => prev + String(payload.delta || ""));
        } else if (eventName === "proposal") {
          callbacksRef.current.onProposal({
            id: String(payload.proposal_id),
            file_path: String(payload.file_path),
            diff_text: String(payload.diff_text || ""),
            reason: String(payload.reason || ""),
            status: (payload.status as Proposal["status"]) || "pending",
            created_at: new Date().toISOString(),
          });
        } else if (eventName === "command_request") {
          const cmd: CommandRequest = {
            id: String(payload.command_id),
            session_id: sessionId,
            command_key: String(payload.command_key),
            reason: String(payload.reason || ""),
            status: (payload.status as CommandRequest["status"]) || "pending",
            created_at: String(payload.created_at || new Date().toISOString()),
          };
          callbacksRef.current.onCommandRequest(cmd);
          setStatusText(`Command requested: ${cmd.command_key} (check Commands tab)`);
        } else if (eventName === "error") {
          callbacksRef.current.onError(String(payload.message || "Agent error"));
        }
      };

      try {
        const res = await fetch("/api/chat/stream", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            session_id: sessionId,
            prompt,
            context_files: contextFiles,
            model,
          }),
          signal: controller.signal,
        });
        if (!res.ok || !res.body) {
          throw new Error(`Stream failed (HTTP ${res.status})`);
        }

        const reader = res.body.getReader();
        const decoder = new TextDecoder();
        let buffer = "";

        while (true) {
          const { value, done } = await reader.read();
          if (done) break;
          buffer += decoder.decode(value, { stream: true });
          const chunks = buffer.split("\n\n");
          buffer = chunks.pop() || "";
          for (const chunk of chunks) {
            processChunk(chunk);
          }
        }
        if (buffer.trim()) {
          processChunk(buffer);
        }

        await callbacksRef.current.onRefreshSession(sessionId);
      } catch (e) {
        if (e instanceof DOMException && e.name === "AbortError") {
          callbacksRef.current.onToast("Generation stopped", "info");
        } else {
          callbacksRef.current.onError(e instanceof Error ? e.message : "Chat stream error");
        }
        await callbacksRef.current.onRefreshSession(sessionId).catch(() => undefined);
      } finally {
        abortRef.current = null;
        setStreaming(false);
        setStreamBuffer("");
        setStatusText("");
      }
    },
    []
  );

  return {
    streaming,
    statusText,
    streamBuffer,
    toolActivities,
    sendPrompt,
    stopStream,
  };
}
