"use client";

import { useState, useRef, useEffect } from "react";
import { ArrowUpRight } from "lucide-react";

const API_URL =
  "https://millions-screeching-vultur.mastra.cloud/api/agents/weatherAgent/stream";

// Chat messages for user and agent
type Message = {
  role: "user" | "agent";
  content: string;
  timestamp: string;
};

type Thread = {
  id: string;
  name: string;
  messages: Message[];
  lastUpdated: Date;
};

export const WeatherChat = () => {
  const [threads, setThreads] = useState<Thread[]>([]);
  const [activeThreadId, setActiveThreadId] = useState<string | null>(null);
  const [input, setInput] = useState("");
  const [loading, setLoading] = useState(false);
  const messagesEndRef = useRef<HTMLDivElement>(null);

  // Get active thread
  const activeThread = threads.find((t) => t.id === activeThreadId);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const messages = activeThread?.messages || [];

  // Auto-scroll to bottom
  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages]);

  // Create new thread
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const createNewThread = () => {
    const newThread: Thread = {
      id: Date.now().toString(),
      name: `Chat ${threads.length + 1}`,
      messages: [],
      lastUpdated: new Date(),
    };

    setThreads((prev) => [...prev, newThread]);
    setActiveThreadId(newThread.id);
  };

  // Update thread name based on first user message
  const updateThreadName = (threadId: string, firstMessage: string) => {
    const truncatedMessage =
      firstMessage.length > 30
        ? firstMessage.substring(0, 30) + "..."
        : firstMessage;

    setThreads((prev) =>
      prev.map((thread) =>
        thread.id === threadId ? { ...thread, name: truncatedMessage } : thread
      )
    );
  };

  // Update thread messages and timestamp
  const updateThreadMessages = (threadId: string, newMessages: Message[]) => {
    setThreads((prev) =>
      prev.map((thread) =>
        thread.id === threadId
          ? { ...thread, messages: newMessages, lastUpdated: new Date() }
          : thread
      )
    );
  };

  // Initialize with first thread if none exist
  useEffect(() => {
    if (threads.length === 0) {
      createNewThread();
    }
  }, [createNewThread, threads.length]);

  async function sendMessage() {
    if (!input.trim() || !activeThreadId) return;

    const newUserMessage: Message = {
      role: "user",
      content: input,
      timestamp: new Date().toLocaleTimeString(),
    };

    // Update messages in the active thread
    const currentMessages = activeThread?.messages || [];
    const updatedMessages = [...currentMessages, newUserMessage];
    updateThreadMessages(activeThreadId, updatedMessages);

    // Update thread name if it's the first message
    if (currentMessages.length === 0) {
      updateThreadName(activeThreadId, input);
    }

    setInput("");
    setLoading(true);

    try {
      // Convert messages to API format for conversation history
      const conversationHistory = updatedMessages.map((msg) => ({
        role: msg.role === "agent" ? "assistant" : msg.role,
        content: msg.content,
      }));

      const response = await fetch(API_URL, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          messages: conversationHistory,
          runId: "weatherAgent",
          maxRetries: 2,
          maxSteps: 5,
          temperature: 0.5,
          topP: 1,
          runtimeContext: {},
          threadId: parseInt(activeThreadId),
          resourceId: "weatherAgent",
        }),
      });

      if (!response.body) throw new Error("No response body");

      const reader = response.body.getReader();
      const decoder = new TextDecoder();

      let partialMessage = "";
      let buffer = "";

      const agentMessage: Message = {
        role: "agent",
        content: "",
        timestamp: new Date().toLocaleTimeString(),
      };

      const messagesWithAgent = [...updatedMessages, agentMessage];
      updateThreadMessages(activeThreadId, messagesWithAgent);

      while (true) {
        const { value, done } = await reader.read();
        if (done) break;

        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split("\n");
        buffer = lines.pop() || "";

        for (const line of lines) {
          if (!line.trim()) continue;

          try {
            const colonIndex = line.indexOf(":");
            if (colonIndex === -1) continue;

            const prefix = line.substring(0, colonIndex);
            const data = line.substring(colonIndex + 1);

            switch (prefix) {
              case "0":
                try {
                  const contentChunk = JSON.parse(data);
                  partialMessage += contentChunk;

                  setThreads((prev) =>
                    prev.map((thread) => {
                      if (thread.id === activeThreadId) {
                        const updatedMessages = [...thread.messages];
                        updatedMessages[updatedMessages.length - 1] = {
                          ...updatedMessages[updatedMessages.length - 1],
                          content: partialMessage,
                        };
                        return {
                          ...thread,
                          messages: updatedMessages,
                          lastUpdated: new Date(),
                        };
                      }
                      return thread;
                    })
                  );
                } catch (e) {
                  partialMessage += data;
                  console.log("Error:", e);
                  setThreads((prev) =>
                    prev.map((thread) => {
                      if (thread.id === activeThreadId) {
                        const updatedMessages = [...thread.messages];
                        updatedMessages[updatedMessages.length - 1] = {
                          ...updatedMessages[updatedMessages.length - 1],
                          content: partialMessage,
                        };
                        return {
                          ...thread,
                          messages: updatedMessages,
                          lastUpdated: new Date(),
                        };
                      }
                      return thread;
                    })
                  );
                }
                break;
            }
          } catch (err) {
            console.error("Error processing line:", line, err);
          }
        }
      }
    } catch (err) {
      console.error("Fetch error:", err);
      const errorMessage: Message = {
        role: "agent",
        content: "Error fetching response",
        timestamp: new Date().toLocaleTimeString(),
      };

      const currentMessages = activeThread?.messages || [];
      updateThreadMessages(activeThreadId, [...currentMessages, errorMessage]);
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="flex flex-col max-w-md mx-auto h-screen bg-white">
      <div className="flex-1 overflow-y-auto space-y-2 mt-6">
        {messages.map((msg, idx) => (
          <div
            key={idx}
            className={`flex ${
              msg.role === "user" ? "justify-end" : "justify-start"
            }`}
          >
            <div
              className={`mt-2 rounded-xl px-4 py-2 text-sm ${
                msg.role === "user"
                  ? "bg-gray-200 text-black"
                  : "bg-white text-gray-900"
              }`}
            >
              <p>{msg.content}</p>
            </div>
          </div>
        ))}
        <div ref={messagesEndRef} />
      </div>

      <div className="w-full mb-4">
        <div className="relative">
          <input
            type="text"
            className="w-full border border-black rounded-xl shadow-xl px-4 pt-4 py-12 focus:outline-none text-black"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && sendMessage()}
            disabled={loading}
          />
          <button
            onClick={sendMessage}
            disabled={loading || !input.trim()}
            className="absolute right-2 bottom-1/4 transform translate-y-1/4 w-8 h-8 bg-black text-white rounded-lg flex items-center justify-center hover:bg-gray-800 transition-colors"
          >
            {loading ? (
              <div className="w-3 h-3 border-2 border-black border-t-transparent rounded-full animate-spin"></div>
            ) : (
              <ArrowUpRight size={14} />
            )}
          </button>
        </div>
      </div>
    </div>
  );
};
