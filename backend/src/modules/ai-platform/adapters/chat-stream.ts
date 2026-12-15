import { readSseDataPayloads } from './adapter-http.util';

type GeminiPart = { text?: string; thought?: boolean };
type ToolDelta = {
  index?: number;
  id?: string;
  function?: { name?: string; arguments?: string };
};

// Reassemble a single candidate before using the regular provider normalizers.
// Partial arguments are never dispatched to a business tool.
export async function collectChatStream(
  response: Response,
  format: 'gemini' | 'openai',
  emit: (text: string) => void,
) {
  const parts: GeminiPart[] = [];
  const calls = new Map<
    number,
    {
      id?: string;
      type: 'function';
      function: { name: string; arguments: string };
    }
  >();
  let content = '';
  let usage: unknown;
  let finish: string | undefined;
  for await (const data of readSseDataPayloads(response)) {
    const chunk = JSON.parse(data) as {
      error?: unknown;
      candidates?: Array<{
        content?: { parts?: GeminiPart[] };
        finishReason?: string;
      }>;
      usageMetadata?: unknown;
      choices?: Array<{
        finish_reason?: string;
        delta?: { content?: string; tool_calls?: ToolDelta[] };
      }>;
      usage?: unknown;
    };
    if (chunk.error) throw new Error('Lỗi luồng phản hồi AI');
    if (format === 'gemini') {
      const candidate = chunk.candidates?.[0];
      for (const part of candidate?.content?.parts ?? []) {
        parts.push(part);
        if (part.text && !part.thought) emit(part.text);
      }
      usage = chunk.usageMetadata ?? usage;
      finish = candidate?.finishReason ?? finish;
    } else {
      const choice = chunk.choices?.[0];
      const delta = choice?.delta;
      if (typeof delta?.content === 'string') {
        content += delta.content;
        emit(delta.content);
      }
      for (const fragment of delta?.tool_calls ?? []) {
        const index = fragment.index ?? 0;
        const call = calls.get(index) ?? {
          id: fragment.id,
          type: 'function' as const,
          function: { name: '', arguments: '' },
        };
        call.id ??= fragment.id;
        call.function.name += fragment.function?.name ?? '';
        call.function.arguments += fragment.function?.arguments ?? '';
        calls.set(index, call);
      }
      usage = chunk.usage ?? usage;
      finish = choice?.finish_reason ?? finish;
    }
  }
  if (!finish) throw new Error('Luồng phản hồi AI bị gián đoạn.');
  if (format === 'gemini')
    return {
      candidates: [{ content: { parts }, finishReason: finish }],
      usageMetadata: usage,
    };
  for (const call of calls.values()) JSON.parse(call.function.arguments);
  return {
    choices: [
      {
        message: { content, tool_calls: [...calls.values()] },
        finish_reason: finish,
      },
    ],
    usage,
  };
}
