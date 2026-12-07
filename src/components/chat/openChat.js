export const OPEN_CHAT_EVENT = 'tecno:open-chat'

// Abre el chat desde cualquier botón de la landing. Si se pasa `prompt`, se
// envía como primer mensaje (ej. "¿A cómo está el iPhone 17?").
export function openChat(prompt) {
  window.dispatchEvent(new CustomEvent(OPEN_CHAT_EVENT, { detail: { prompt } }))
}
