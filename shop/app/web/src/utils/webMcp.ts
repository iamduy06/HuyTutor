export interface WebMcpToolAnnotations {
  readOnlyHint?: boolean;
  idempotentHint?: boolean;
  destructiveHint?: boolean;
  openWorldHint?: boolean;
}

export interface WebMcpToolResult {
  content: Array<{ type: 'text'; text: string }>;
  structuredContent?: unknown;
  isError?: boolean;
}

export interface WebMcpToolDefinition {
  name: string;
  title?: string;
  description: string;
  inputSchema: Record<string, unknown>;
  outputSchema?: Record<string, unknown>;
  annotations?: WebMcpToolAnnotations;
  execute: (
    args: Record<string, unknown>,
    client?: unknown
  ) => Promise<WebMcpToolResult> | WebMcpToolResult;
}

export interface WebMcpRegistrationOptions {
  signal?: AbortSignal;
}

export interface WebMcpToolManagerEntry {
  name: string;
  naturalLanguageProperties: {
    title?: string;
    description: string;
    inputSchema: Record<string, unknown>;
    outputSchema?: Record<string, unknown>;
    annotations?: WebMcpToolAnnotations;
  };
  execute: (
    args: Record<string, unknown>,
    client?: unknown
  ) => Promise<WebMcpToolResult> | WebMcpToolResult;
}

export interface WebMcpToolManager {
  registerTool: (
    tool: WebMcpToolManagerEntry,
    options?: WebMcpRegistrationOptions
  ) => Promise<void> | void;
}

export interface WebMcpModelContext {
  registerTool: (
    tool: WebMcpToolDefinition,
    options?: WebMcpRegistrationOptions
  ) => Promise<void> | void;
}

declare global {
  interface Window {
    toolManager?: WebMcpToolManager;
  }

  interface Document {
    modelContext?: WebMcpModelContext;
  }

  interface Navigator {
    modelContext?: WebMcpModelContext;
  }
}

declare module 'react' {
  interface FormHTMLAttributes<T> {
    toolname?: string;
    tooldescription?: string;
  }

  interface InputHTMLAttributes<T> {
    toolparamdescription?: string;
  }
}

export async function registerWebMcpTools(
  tools: readonly WebMcpToolDefinition[],
  signal: AbortSignal
): Promise<void> {
  if (typeof window === 'undefined' || signal.aborted || tools.length === 0) {
    return;
  }

  try {
    const toolManager = window.toolManager;
    if (toolManager && typeof toolManager.registerTool === 'function') {
      await Promise.allSettled(
        tools.map((tool) =>
          Promise.resolve(
            toolManager.registerTool(
              {
                name: tool.name,
                naturalLanguageProperties: {
                  title: tool.title,
                  description: tool.description,
                  inputSchema: tool.inputSchema,
                  outputSchema: tool.outputSchema,
                  annotations: tool.annotations,
                },
                execute: tool.execute,
              },
              { signal }
            )
          )
        )
      );
      return;
    }

    const modelContext =
      (typeof document !== 'undefined' ? document.modelContext : undefined) ??
      (typeof navigator !== 'undefined' ? navigator.modelContext : undefined);

    if (modelContext && typeof modelContext.registerTool === 'function') {
      await Promise.allSettled(
        tools.map((tool) =>
          Promise.resolve(
            modelContext.registerTool(
              {
                name: tool.name,
                title: tool.title,
                description: tool.description,
                inputSchema: tool.inputSchema,
                outputSchema: tool.outputSchema,
                annotations: tool.annotations,
                execute: tool.execute,
              },
              { signal }
            )
          )
        )
      );
    }
  } catch {
    // WebMCP is optional and progressively enhanced across browsers.
  }
}
