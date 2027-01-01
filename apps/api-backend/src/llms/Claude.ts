import Anthropic from "@anthropic-ai/sdk";
import { Messages } from "../types";
import { BaseLlm, LlmResponse } from "./Base";

let client: Anthropic;
function getClient() {
    if (!client) {
        client = new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY });
    }
    return client;
}

export class Claude extends BaseLlm {
    static async chat(model: string, messages: Messages): Promise<LlmResponse> {
        
        const response = await getClient().messages.create({
            max_tokens: 2048,
            // Claude takes the system prompt as its own field, not as a message
            system: messages.filter(message => message.role === "system").map(message => message.content).join("\n\n") || undefined,
            messages: messages.flatMap(({ role, content }) => role === "system" ? [] : [{ role, content }]),
            model: model
        });

        return {
            outputTokensConsumed: response.usage.output_tokens,
            inputTokensConsumed: response.usage.input_tokens,
            content: response.content.map(block => block.type === "text" ? block.text : "").join("")
        }
  
    }
}