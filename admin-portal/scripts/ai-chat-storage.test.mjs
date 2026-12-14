import assert from "node:assert/strict";
import { test } from "node:test";
import {
  AI_CHAT_WELCOME_MESSAGE,
  loadAiChatHistory,
  saveAiChatHistory,
} from "../src/features/ai-chat/ai-chat-storage.ts";

function createMemoryStorage() {
  const store = new Map();
  return {
    getItem: (key) => store.get(key) ?? null,
    setItem: (key, value) => {
      store.set(key, value);
    },
    removeItem: (key) => {
      store.delete(key);
    },
  };
}

test("persists valid conversation per userId, excludes error turns, and clears on reset", () => {
  const storage = createMemoryStorage();

  assert.deepEqual(loadAiChatHistory("staff-1", storage), [AI_CHAT_WELCOME_MESSAGE]);

  saveAiChatHistory(
    "staff-1",
    [
      AI_CHAT_WELCOME_MESSAGE,
      { id: "u-1", role: "user", text: "Xin chào" },
      { id: "err-1", role: "assistant", text: "Lỗi mạng", isError: true },
      { id: "a-1", role: "assistant", text: "Chào bạn!" },
    ],
    storage,
  );

  const loaded = loadAiChatHistory("staff-1", storage);
  assert.equal(loaded.length, 3);
  assert.equal(loaded[1].text, "Xin chào");
  assert.equal(loaded[2].text, "Chào bạn!");

  // Different staff user stays isolated.
  assert.deepEqual(loadAiChatHistory("staff-2", storage), [AI_CHAT_WELCOME_MESSAGE]);

  // Reset removes stored history cleanly.
  saveAiChatHistory("staff-1", [AI_CHAT_WELCOME_MESSAGE], storage);
  assert.deepEqual(loadAiChatHistory("staff-1", storage), [AI_CHAT_WELCOME_MESSAGE]);
});

test("keeps sensitive action, identity and report payloads out of saved threads",()=>{
  const storage=createMemoryStorage();
  saveAiChatHistory("user",[{id:"msg",role:"assistant",text:"Kiểm tra 123456789012",cards:[{title:"PRIVATE"}],pendingActions:[{actionToken:"SECRET"}],reports:[{rows:[["PRIVATE"]]}]}],storage);
  const raw=storage.getItem("pera-admin-ai-chat:v1:user");
  assert.doesNotMatch(raw,/PRIVATE|SECRET|123456789012/);
  assert.deepEqual(Object.keys(loadAiChatHistory("user",storage)[0]).sort(),["id","role","text"]);
});

test("falls back cleanly to welcome message on malformed stored JSON", () => {
  const storage = createMemoryStorage();
  storage.setItem("pera-admin-ai-chat:v1:staff-1", "{bad-json");
  assert.deepEqual(loadAiChatHistory("staff-1", storage), [AI_CHAT_WELCOME_MESSAGE]);
});
