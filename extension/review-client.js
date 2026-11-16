// The side panel's review connection (task P3-12b): explanations, "Let's break it down" and questions.
// It opens a websocket to the API only when first needed, signs in with {type:'auth', pass, mode:'review'},
// and matches each answer to its request by requestId. The API keeps nothing; neither does this: what the
// panel shows lives in the panel's memory and goes when the panel closes. Tested in Node with a fake
// socket by proxy/extension-review.test.js.

// open(): a new WebSocket-like object. getPass(): the test pass. onQuestionsLeft(n) is told how many
// questions are left whenever the API says.
export function createReviewClient({ open, getPass, onQuestionsLeft = () => {} }) {
  let socket = null;
  let ready = null; // a promise for the connection being ready
  let nextId = 1;
  const pending = new Map(); // requestId -> { resolve, reject }

  function failAll(error) {
    for (const { reject } of pending.values()) reject(error);
    pending.clear();
  }

  function connect() {
    if (ready) return ready;
    ready = new Promise((resolve, reject) => {
      const ws = open();
      socket = ws;
      ws.addEventListener('open', async () => {
        try {
          ws.send(JSON.stringify({ type: 'auth', pass: await getPass(), mode: 'review' }));
        } catch (error) {
          reject(error);
        }
      });
      ws.addEventListener('message', ({ data }) => {
        let message;
        try { message = JSON.parse(data); } catch { return; }
        if (message.type === 'ready' && message.mode === 'review') {
          onQuestionsLeft(message.questionsLeft);
          resolve();
          return;
        }
        const request = pending.get(message.requestId);
        if (!request) return;
        pending.delete(message.requestId);
        if (message.type === 'review-error') {
          request.reject(Object.assign(new Error(message.reason), { code: message.code }));
          return;
        }
        if (message.type === 'answer') onQuestionsLeft(message.questionsLeft);
        request.resolve(message);
      });
      ws.addEventListener('close', ({ code, reason }) => {
        const error = Object.assign(new Error(reason || 'the connection to Bluff closed'), { code });
        reject(error);
        failAll(error);
        if (socket === ws) { socket = null; ready = null; } // the next request connects again
      });
    });
    return ready;
  }

  async function request(message) {
    await connect();
    const requestId = nextId;
    nextId += 1;
    return new Promise((resolve, reject) => {
      pending.set(requestId, { resolve, reject });
      socket.send(JSON.stringify({ ...message, requestId }));
    });
  }

  return {
    // { items: [{ id, text }], overall }
    explain: (flags, overall) => request({ type: 'explain', flags, overall }),
    // { text, questionsLeft }
    ask: (question, flags, history) => request({ type: 'ask', question, flags, history }),
    close() { socket?.close(); },
  };
}
