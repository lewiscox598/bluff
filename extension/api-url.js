// The Bluff API's address, shared by the offscreen document (listening) and the side panel (explanations
// and questions, task P3-12b). The hosted API (plan task 7); a development copy can use the API on this Mac
// instead, switched on in the options page. That address lives only in dev/local-api.js, which the
// published build leaves out.
export const API_URL = 'wss://bluff-api-3e5ed6.azurewebsites.net';

export async function apiUrl(useLocalApi) {
  if (!useLocalApi) return API_URL;
  try {
    return (await import('./dev/local-api.js')).LOCAL_API_URL;
  } catch {
    return API_URL;
  }
}
