import Anthropic from "@anthropic-ai/sdk";
import { PermanentExtractionError } from "./errors";
import { DEAL_TOOL_NAME, type dealTool } from "./schema";

/** An image to show the model, with its number in the email's [IMGn] markers. */
export interface ImageRef {
  n: number;
  url: string;
}

export interface Usage {
  input: number;
  output: number;
  images: number;
}

/** The record_deals tool as the email's category defines it. */
export interface ToolRequest {
  tool: ReturnType<typeof dealTool>;
  category: string;
}

/** Sends (system, user) to a model and returns the input of its record_deals tool call. */
export type ToolInputFn = (system: string, user: string, images: ImageRef[], request: ToolRequest) => Promise<unknown>;

// Fast and cheap, built for extraction. Override with EXTRACT_MODEL.
export const DEFAULT_MODEL = "claude-haiku-5-5";

/** Some models reject a forced tool_choice with a 400; those can still be used with "auto". */
function forcedToolRejected(err: unknown): boolean {
  return err instanceof Anthropic.APIError && err.status === 400 && /tool_choice|forced tool/i.test(err.message);
}

export function createClaudeToolInput(opts: { apiKey?: string; model?: string; onUsage?: (u: Usage, category: string) => void } = {}): ToolInputFn {
  const client = new Anthropic({ apiKey: opts.apiKey });
  const model = opts.model ?? process.env.EXTRACT_MODEL ?? DEFAULT_MODEL;

  /** One request; falls back to tool_choice "auto" for models that reject a forced tool. */
  const send = async (system: string, content: Anthropic.MessageParam["content"], tool: ToolRequest["tool"]) => {
    const base = { model, max_tokens: 8192, system, tools: [tool], messages: [{ role: "user" as const, content }] };
    try {
      return await client.messages.create({ ...base, tool_choice: { type: "tool", name: DEAL_TOOL_NAME } });
    } catch (err) {
      if (!forcedToolRejected(err)) throw err;
      return await client.messages.create({ ...base, tool_choice: { type: "auto" } });
    }
  };

  return async (system, user, images, { tool, category }) => {
    let res;
    if (images.length === 0) {
      res = await send(system, user, tool);
    } else {
      // Each image is labelled so the model can tie it to the [IMGn] marker in the text.
      const content: Anthropic.ContentBlockParam[] = images.flatMap(({ n, url }) => [
        { type: "text" as const, text: `[IMG${n}]` },
        { type: "image" as const, source: { type: "url" as const, url } },
      ]);
      content.push({ type: "text", text: user });
      try {
        res = await send(system, content, tool);
      } catch (err) {
        // An image the API can't fetch (blocked CDN, expired link) shouldn't lose the whole email.
        if (!(err instanceof Anthropic.APIError && err.status === 400 && /image|url/i.test(err.message))) throw err;
        console.warn(`[extract] images could not be loaded (${err.message.slice(0, 120)}); using the email text only.`);
        res = await send(system, user, tool);
      }
    }

    opts.onUsage?.({ input: res.usage?.input_tokens ?? 0, output: res.usage?.output_tokens ?? 0, images: images.length }, category);
    if (res.stop_reason === "max_tokens") throw new PermanentExtractionError("The model's answer was cut off (too many deals in one email).");
    const block = res.content.find((b) => b.type === "tool_use" && b.name === DEAL_TOOL_NAME);
    if (!block || block.type !== "tool_use") throw new Error("The model did not return a deals list.");
    return block.input;
  };
}
