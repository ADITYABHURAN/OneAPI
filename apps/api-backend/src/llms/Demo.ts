import { Messages } from "../types";
import { BaseLlm, LlmResponse } from "./Base";

// Answers without calling a provider, so the gateway can be tried with no API keys.
export class Demo extends BaseLlm {
    static async chat(model: string, messages: Messages): Promise<LlmResponse> {
        const words = (text: string) => text.split(/\s+/).filter(Boolean).length;
        const content = `Demo reply to: ${messages.at(-1)!.content}`;

        return {
            content,
            inputTokensConsumed: messages.reduce((sum, message) => sum + words(message.content), 0),
            outputTokensConsumed: words(content)
        }
    }
}
