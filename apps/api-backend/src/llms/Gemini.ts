import { Messages } from "../types";
import { BaseLlm, LlmResponse } from "./Base";
import { GoogleGenAI } from "@google/genai";

let ai: GoogleGenAI;
function getClient() {
    if (!ai) {
        ai = new GoogleGenAI({ apiKey: process.env.GOOGLE_API_KEY });
    }
    return ai;
}

export class Gemini extends BaseLlm {
    static async chat(model: string, messages: Messages): Promise<LlmResponse> {
        const response = await getClient().models.generateContent({
            model: model,
            contents: messages.filter(message => message.role !== "system").map(message => ({
                role: message.role === "assistant" ? "model" : "user",
                parts: [{ text: message.content }]
            })),
            config: {
                systemInstruction: messages.filter(message => message.role === "system").map(message => message.content).join("\n\n") || undefined
            }
        });

        return {
            outputTokensConsumed: response.usageMetadata?.candidatesTokenCount ?? 0,
            inputTokensConsumed: response.usageMetadata?.promptTokenCount ?? 0,
            content: response.text ?? ""
        }
    }
}